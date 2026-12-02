import { B, PAD_LETTERS, isSolidChar, type GameDef } from './types';

/**
 * Pure 3D game physics on a block grid. Units are blocks and seconds; y is up.
 * Nothing here touches the DOM, three.js or the network, so it is easy to test
 * and runs identically on every player's device.
 */

export const RADIUS = 0.3; // half the player's width
export const HEIGHT = 1.5; // player height in blocks
const EPS = 1e-6;

export interface Level {
  w: number;
  h: number;
  d: number;
  blocks: string;
  coins: number[];
  flags: number[];
  checkpoints: number[];
  spawns: { x: number; y: number; z: number }[];
  pads: Record<string, number[]>; // quiz answer pads by letter
  hills: number[]; // King of the Hill zone blocks
  /** Height of the highest solid block (rising lava stops just below it). */
  top: number;
}

export function buildLevel(def: Pick<GameDef, 'w' | 'h' | 'd' | 'blocks'>): Level {
  const { w, h, d, blocks } = def;
  const level: Level = { w, h, d, blocks, coins: [], flags: [], checkpoints: [], spawns: [], pads: { A: [], B: [], C: [], D: [] }, hills: [], top: 0 };
  for (let i = 0; i < w * h * d; i++) {
    const c = blocks[i];
    if (c === B.EMPTY) continue;
    if (c === B.COIN) level.coins.push(i);
    else if (c === B.FLAG) level.flags.push(i);
    else if (c === B.CHECKPOINT) level.checkpoints.push(i);
    else if (c === B.SPAWN) level.spawns.push({ x: i % w, z: Math.floor(i / w) % d, y: Math.floor(i / (w * d)) });
    else if (c in level.pads) level.pads[c].push(i);
    else if (c === B.HILL) level.hills.push(i);
    if (isSolidChar(c)) level.top = Math.max(level.top, Math.floor(i / (w * d)));
  }
  return level;
}

export function blockAt(level: Level, x: number, y: number, z: number): string {
  if (x < 0 || x >= level.w || y < 0 || y >= level.h || z < 0 || z >= level.d) return B.EMPTY;
  return level.blocks[(y * level.d + z) * level.w + x];
}

/** The world edges are invisible walls; above and below the world is open. */
export function isSolid(level: Level, x: number, y: number, z: number): boolean {
  if (x < 0 || x >= level.w || z < 0 || z >= level.d) return true;
  if (y < 0 || y >= level.h) return false;
  return isSolidChar(level.blocks[(y * level.d + z) * level.w + x]);
}

export interface Body {
  x: number; // centre of the feet
  y: number; // bottom of the feet
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number; // facing angle; 0 = +z
  onGround: boolean;
  coyote: number;
  jumpBuffer: number;
  jumpHeld: boolean;
  jumping: boolean;
  attackHeld: boolean;
  attackCooldown: number;
  attackTime: number;
  stun: number;
}

export interface Input {
  /** Desired move direction in world space (camera-relative input already applied). Length <= 1. */
  mx: number;
  mz: number;
  jump: boolean;
  attack: boolean;
}

export const NO_INPUT: Input = { mx: 0, mz: 0, jump: false, attack: false };

export interface Tuning {
  speed: number;
  jump: number;
  gravity: number;
  /** Wind push in blocks/s², from the game's weather. */
  windX?: number;
  windZ?: number;
}

export type StepEvent =
  | { type: 'coin'; idx: number }
  | { type: 'checkpoint'; idx: number }
  | { type: 'kill' }
  | { type: 'flag' }
  | { type: 'pad' }
  | { type: 'jump' }
  | { type: 'land'; speed: number }
  | { type: 'attack' }
  | { type: 'fell' };

export const BASE = {
  run: 6.5,
  gravity: 34,
  jumpHeight: 1.6,
  padHeight: 6.5,
  maxFall: 40,
  attackCooldown: 0.42,
  attackShow: 0.18,
  stun: 0.35,
};

export function spawnAt(level: Level, cell: { x: number; y: number; z: number }): Body {
  const yaw = Math.atan2(level.w / 2 - (cell.x + 0.5), level.d / 2 - (cell.z + 0.5));
  return {
    x: cell.x + 0.5,
    y: cell.y,
    z: cell.z + 0.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    onGround: false,
    coyote: 0,
    jumpBuffer: 0,
    jumpHeld: false,
    jumping: false,
    attackHeld: false,
    attackCooldown: 0,
    attackTime: 0,
    stun: 0,
  };
}

export function spawnBody(level: Level, spawnIndex: number): Body {
  const s = level.spawns.length ? level.spawns[spawnIndex % level.spawns.length] : { x: 1, y: level.h - 1, z: 1 };
  return spawnAt(level, s);
}

function approach(v: number, target: number, delta: number): number {
  return v < target ? Math.min(v + delta, target) : Math.max(v - delta, target);
}

function collideX(b: Body, level: Level, dx: number) {
  if (dx === 0) return;
  b.x += dx;
  const y0 = Math.floor(b.y + EPS);
  const y1 = Math.floor(b.y + HEIGHT - EPS);
  const z0 = Math.floor(b.z - RADIUS + EPS);
  const z1 = Math.floor(b.z + RADIUS - EPS);
  const tx = dx > 0 ? Math.floor(b.x + RADIUS - EPS) : Math.floor(b.x - RADIUS + EPS);
  for (let y = y0; y <= y1; y++)
    for (let z = z0; z <= z1; z++)
      if (isSolid(level, tx, y, z)) {
        b.x = dx > 0 ? tx - RADIUS : tx + 1 + RADIUS;
        b.vx = 0;
        return;
      }
}

function collideZ(b: Body, level: Level, dz: number) {
  if (dz === 0) return;
  b.z += dz;
  const y0 = Math.floor(b.y + EPS);
  const y1 = Math.floor(b.y + HEIGHT - EPS);
  const x0 = Math.floor(b.x - RADIUS + EPS);
  const x1 = Math.floor(b.x + RADIUS - EPS);
  const tz = dz > 0 ? Math.floor(b.z + RADIUS - EPS) : Math.floor(b.z - RADIUS + EPS);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++)
      if (isSolid(level, x, y, tz)) {
        b.z = dz > 0 ? tz - RADIUS : tz + 1 + RADIUS;
        b.vz = 0;
        return;
      }
}

/** Returns true if the body landed on a block. */
function collideY(b: Body, level: Level, dy: number): boolean {
  if (dy === 0) return false;
  b.y += dy;
  const x0 = Math.floor(b.x - RADIUS + EPS);
  const x1 = Math.floor(b.x + RADIUS - EPS);
  const z0 = Math.floor(b.z - RADIUS + EPS);
  const z1 = Math.floor(b.z + RADIUS - EPS);
  const ty = dy > 0 ? Math.floor(b.y + HEIGHT - EPS) : Math.floor(b.y + EPS);
  for (let x = x0; x <= x1; x++)
    for (let z = z0; z <= z1; z++)
      if (isSolid(level, x, ty, z)) {
        if (dy > 0) {
          b.y = ty - HEIGHT;
          b.vy = 0;
          return false;
        }
        b.y = ty + 1;
        b.vy = 0;
        return true;
      }
  return false;
}

/** Block characters directly under the player's feet. */
function underFeet(level: Level, b: Body): string[] {
  const ty = Math.floor(b.y - 0.05);
  const out: string[] = [];
  for (let x = Math.floor(b.x - RADIUS + EPS); x <= Math.floor(b.x + RADIUS - EPS); x++)
    for (let z = Math.floor(b.z - RADIUS + EPS); z <= Math.floor(b.z + RADIUS - EPS); z++) out.push(blockAt(level, x, ty, z));
  return out;
}

export function boxesOverlap(
  ax0: number, ay0: number, az0: number, ax1: number, ay1: number, az1: number,
  bx0: number, by0: number, bz0: number, bx1: number, by1: number, bz1: number,
) {
  return ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0 && az0 < bz1 && az1 > bz0;
}

/** Advance one body by dt seconds. Returns what happened this step. */
export function stepBody(b: Body, rawInput: Input, level: Level, t: Tuning, dt: number): StepEvent[] {
  const events: StepEvent[] = [];
  const stunned = b.stun > 0;
  const input = stunned ? NO_INPUT : rawInput;
  b.stun = Math.max(0, b.stun - dt);

  // Punching (Battle mode uses it; harmless elsewhere).
  b.attackCooldown = Math.max(0, b.attackCooldown - dt);
  b.attackTime = Math.max(0, b.attackTime - dt);
  if (input.attack && !b.attackHeld && b.attackCooldown <= 0) {
    b.attackCooldown = BASE.attackCooldown;
    b.attackTime = BASE.attackShow;
    events.push({ type: 'attack' });
  }
  b.attackHeld = input.attack;

  // Walking.
  let mx = input.mx;
  let mz = input.mz;
  const m = Math.hypot(mx, mz);
  if (m > 1) {
    mx /= m;
    mz /= m;
  }
  const sp = BASE.run * t.speed;
  // Wind never moves you while you stand on the ground; it only nudges your jumps.
  const drift = b.onGround ? 0 : 0.3;
  const wx = (t.windX ?? 0) * drift;
  const wz = (t.windZ ?? 0) * drift;
  if (!stunned) {
    const accel = (b.onGround ? 70 : 32) * dt;
    b.vx = approach(b.vx, mx * sp + wx, accel);
    b.vz = approach(b.vz, mz * sp + wz, accel);
  }
  if (m > 0.15) b.yaw = Math.atan2(mx, mz);

  // Jumping with a little forgiveness (coyote time + jump buffering).
  const g = BASE.gravity * t.gravity;
  if (input.jump && !b.jumpHeld) b.jumpBuffer = 0.12;
  b.jumpHeld = input.jump;
  if (b.onGround) b.coyote = 0.1;
  if (b.jumpBuffer > 0 && b.coyote > 0) {
    b.vy = Math.sqrt(2 * g * BASE.jumpHeight * t.jump);
    b.jumpBuffer = 0;
    b.coyote = 0;
    b.onGround = false;
    b.jumping = true;
    events.push({ type: 'jump' });
  }
  b.jumpBuffer = Math.max(0, b.jumpBuffer - dt);
  b.coyote = Math.max(0, b.coyote - dt);
  if (b.vy <= 0) b.jumping = false;
  const cut = b.jumping && !input.jump && b.vy > 0 ? g * 1.6 : 0; // short hop when jump is released early
  b.vy = Math.max(b.vy - (g + cut) * dt, -BASE.maxFall);

  const fallSpeed = -b.vy;
  collideX(b, level, b.vx * dt);
  collideZ(b, level, b.vz * dt);
  const wasGround = b.onGround;
  b.onGround = collideY(b, level, b.vy * dt);
  if (b.onGround) {
    b.coyote = 0.1;
    if (!wasGround && fallSpeed > 6) events.push({ type: 'land', speed: fallSpeed });
  }

  // Jump pads bounce you when you land on them.
  if (b.onGround && underFeet(level, b).includes(B.PAD)) {
    b.vy = Math.sqrt(2 * BASE.gravity * t.gravity * BASE.padHeight);
    b.onGround = false;
    b.coyote = 0;
    b.jumping = false;
    events.push({ type: 'pad' });
  }

  // Touching things.
  const x0 = b.x - RADIUS, x1 = b.x + RADIUS, y0 = b.y, y1 = b.y + HEIGHT, z0 = b.z - RADIUS, z1 = b.z + RADIUS;
  const m2 = 0.04; // kill blocks reach out a little so touching the side counts
  let killed = false;
  let flag = false;
  for (let y = Math.floor(y0 - m2); y <= Math.floor(y1 + m2); y++)
    for (let z = Math.floor(z0 - m2); z <= Math.floor(z1 + m2); z++)
      for (let x = Math.floor(x0 - m2); x <= Math.floor(x1 + m2); x++) {
        const c = blockAt(level, x, y, z);
        if (c === B.EMPTY) continue;
        if (c === B.KILL) {
          if (boxesOverlap(x0 - m2, y0 - m2, z0 - m2, x1 + m2, y1 + m2, z1 + m2, x, y, z, x + 1, y + 1, z + 1)) killed = true;
        } else if (c === B.COIN) {
          if (boxesOverlap(x0, y0, z0, x1, y1, z1, x + 0.2, y + 0.15, z + 0.2, x + 0.8, y + 0.85, z + 0.8))
            events.push({ type: 'coin', idx: (y * level.d + z) * level.w + x });
        } else if (c === B.FLAG) {
          if (boxesOverlap(x0, y0, z0, x1, y1, z1, x + 0.2, y, z + 0.2, x + 0.8, y + 1, z + 0.8)) flag = true;
        } else if (c === B.CHECKPOINT) {
          if (boxesOverlap(x0, y0, z0, x1, y1, z1, x, y, z, x + 1, y + 1, z + 1))
            events.push({ type: 'checkpoint', idx: (y * level.d + z) * level.w + x });
        }
      }
  if (killed) events.push({ type: 'kill' });
  if (flag) events.push({ type: 'flag' });
  if (b.y < -8) events.push({ type: 'fell' });
  return events;
}

/** Tag: are two players touching? (positions are feet-centres) */
export function touching(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean {
  return Math.abs(a.x - b.x) < RADIUS * 2.2 && Math.abs(a.z - b.z) < RADIUS * 2.2 && Math.abs(a.y - b.y) < HEIGHT * 0.9;
}

/** Battle: does a punch from `attacker` land on `target`? */
export function punchHits(attacker: { x: number; y: number; z: number; yaw: number }, target: { x: number; y: number; z: number }): boolean {
  const cx = attacker.x + Math.sin(attacker.yaw) * 0.85;
  const cz = attacker.z + Math.cos(attacker.yaw) * 0.85;
  const cy = attacker.y + 0.8;
  return boxesOverlap(
    cx - 0.55, cy - 0.65, cz - 0.55, cx + 0.55, cy + 0.65, cz + 0.55,
    target.x - RADIUS, target.y, target.z - RADIUS, target.x + RADIUS, target.y + HEIGHT, target.z + RADIUS,
  );
}

/** Push a player away after a punch. (dx, dz) points from the attacker to the target. */
export function knockback(b: Body, dx: number, dz: number, power = 1): void {
  const len = Math.hypot(dx, dz) || 1;
  b.vx = (dx / len) * 9 * power;
  b.vz = (dz / len) * 9 * power;
  b.vy = 7 * power;
  b.onGround = false;
  b.jumping = false;
  b.stun = BASE.stun;
}

/** Which quiz answer pad (A–D) the player is standing on, if any. */
export function padUnder(level: Level, b: Body): string | null {
  if (!b.onGround) return null;
  const centre = blockAt(level, Math.floor(b.x), Math.floor(b.y - 0.05), Math.floor(b.z));
  if ((PAD_LETTERS as readonly string[]).includes(centre)) return centre;
  return underFeet(level, b).find((c) => (PAD_LETTERS as readonly string[]).includes(c)) ?? null;
}

/** Is the player standing on a King of the Hill zone? */
export function onHill(level: Level, b: Body): boolean {
  return b.onGround && underFeet(level, b).includes(B.HILL);
}

/**
 * The place to stand nearest to `near` with feet at or above `minY`.
 * Used to respawn players above rising lava instead of back under it.
 */
export function safeSpot(level: Level, minY: number, near: { x: number; z: number }): { x: number; y: number; z: number } | null {
  let best: { x: number; y: number; z: number } | null = null;
  let bestScore = Infinity;
  for (let y = Math.max(1, Math.ceil(minY)); y < level.h - 1; y++)
    for (let z = 0; z < level.d; z++)
      for (let x = 0; x < level.w; x++) {
        if (isSolid(level, x, y, z) || isSolid(level, x, y + 1, z)) continue;
        const below = blockAt(level, x, y - 1, z);
        if (!isSolidChar(below) || below === B.KILL || below === B.PAD) continue;
        if (blockAt(level, x, y, z) === B.KILL || blockAt(level, x, y + 1, z) === B.KILL) continue;
        // Close by, but not right at the lava's edge.
        const score = Math.hypot(x + 0.5 - near.x, z + 0.5 - near.z) + (y - minY < 1.5 ? 6 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = { x, y, z };
        }
      }
  return best;
}

/** Rising lava: its surface height at a point in the round (fraction 0..1 of the round). */
export function lavaHeight(level: Level, fraction: number): number {
  const f = Math.max(0, Math.min(1, (fraction - 0.08) / 0.85));
  return -1 + f * (level.top + 1.4);
}

/** Things a game needs before it can be played. Empty array = OK. */
export function validateGame(
  def: Pick<GameDef, 'w' | 'h' | 'd' | 'blocks' | 'mode' | 'title'> & Partial<Pick<GameDef, 'questions'>>,
): string[] {
  const problems: string[] = [];
  if (def.blocks.length !== def.w * def.h * def.d) problems.push('World data is the wrong size.');
  const level = buildLevel(def);
  if (!def.title.trim()) problems.push('Give your game a name.');
  if (level.spawns.length === 0) problems.push('Add at least one start point.');
  if (def.mode === 'race' && level.flags.length === 0) problems.push('Obby Race needs a finish flag.');
  if (def.mode === 'coins' && level.coins.length === 0) problems.push('Coin Rush needs some coins.');
  if (def.mode === 'hill' && level.hills.length === 0) problems.push('King of the Hill needs a hill zone (👑 block).');
  if (def.mode === 'quiz') {
    const qs = def.questions ?? [];
    if (qs.length === 0) problems.push('Add at least one question.');
    let most = 0;
    qs.forEach((q, i) => {
      const filled = q.answers.filter((a) => a.trim()).length;
      if (!q.q.trim()) problems.push(`Question ${i + 1} has no text.`);
      if (filled < 2 || filled !== q.answers.length) problems.push(`Question ${i + 1} needs 2–4 filled-in answers.`);
      if (q.correct < 0 || q.correct >= q.answers.length) problems.push(`Question ${i + 1} needs a correct answer.`);
      most = Math.max(most, q.answers.length);
    });
    for (let i = 0; i < most; i++) {
      const letter = PAD_LETTERS[i];
      if (level.pads[letter].length === 0) problems.push(`Place answer pad ${letter} in the world.`);
    }
  }
  return problems;
}
