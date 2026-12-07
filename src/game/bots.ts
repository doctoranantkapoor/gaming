/**
 * Computer players, so every game is fun even when you play alone.
 * Each bot runs the same physics as a real player and decides what to do from the game mode:
 * race to the flag, grab coins, chase or flee in Tag, brawl in Battle, hold the hill,
 * climb away from rising lava and pick quiz answers. Some bots are sharper than others.
 */
import { randomAvatar, type Avatar } from './avatar';
import { blockAt, isSolid, onHill, safeSpot, spawnAt, spawnBody, stepBody, type Body, type Input, type Level, type StepEvent, type Tuning } from './engine';
import type { NavGraph } from './nav';
import { B, PAD_LETTERS, isSolidChar, type GameDef } from './types';

export const BOT_NAMES = ['Zara', 'Kito', 'Rex', 'Milo', 'Nova', 'Pip', 'Luna', 'Taz', 'Juno', 'Bolt', 'Remy', 'Skye', 'Ozzy', 'Fern', 'Aarav', 'Anya', 'Kabir', 'Riya', 'Veer', 'Tara', 'Kai', 'Leo', 'Ivy', 'Max'];

export function isBot(pid: string) {
  return pid.startsWith('bot-');
}

export function makeBotProfiles(n: number): { pid: string; name: string; avatar: Avatar }[] {
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  // The 🤖 tells everyone it's a computer player, never a real person.
  return Array.from({ length: n }, (_, i) => ({ pid: `bot-${i + 1}`, name: `${names[i % names.length]} 🤖`, avatar: randomAvatar('human') }));
}

export interface Target {
  pid: string;
  x: number;
  y: number;
  z: number;
}

/** What a bot can see of the round. */
export interface BotView {
  game: GameDef;
  level: Level;
  nav: NavGraph;
  /** performance.now() */
  now: number;
  itPid: string | null;
  coinsLeft: number[];
  qPhase: string;
  qIndex: number;
  /** Height of the rising lava, if this game has it. */
  lavaY: number | null;
  /** Everyone else still in the game (players and other bots). */
  others: Target[];
}

const IDLE: Input = { mx: 0, mz: 0, jump: false, attack: false };

interface Probe {
  wall: boolean;
  tall: boolean;
  hazard: boolean;
  /** Solid ground right under the next step. */
  floor: boolean;
  /** What's below within 3 blocks. */
  ground: 'safe' | 'bad' | 'none';
}

export class Bot {
  body: Body;
  respawnCell: { x: number; y: number; z: number } | null = null;
  finished = false;
  out = false;
  deadUntil = 0;
  frozenUntil = 0;
  lastHill = 0;
  lastAnswer = 0;
  /** Walking pace: casual bots stroll a bit slower than you can run. */
  private pace: number;
  private attackAt = 0;
  private waypoint: number | null = null;
  private lastNode: number | null = null;
  private routeKey = '';
  private wanderGoal: number | null = null;
  private wanderUntil = 0;
  private quizPick: { index: number; letter: string } | null = null;
  private stuckSince = 0;
  private lastSpot = { x: 0, z: 0, t: 0 };
  private hopAt = 0;
  /** Thinking time: standing still at the start, after respawning, or before a big jump. */
  private pauseUntil = 0;
  /** The gap we last decided how to jump (so we only hesitate / slip once per gap). */
  private leapFor: number | null = null;
  private leapEarly = 0;

  constructor(
    readonly pid: string,
    /** 0.55 (casual) … 0.95 (sharp). */
    readonly skill: number,
    level: Level,
    spawnIndex: number,
  ) {
    this.body = spawnBody(level, spawnIndex);
    this.pace = 0.78 + skill * 0.2;
    this.hopAt = performance.now() + 2000 + Math.random() * 4000;
    // Reaction time at "GO!".
    this.pauseUntil = -1;
  }

  respawn(level: Level, spawnIndex: number, lavaY: number | null = null) {
    this.body = this.respawnCell ? spawnAt(level, this.respawnCell) : spawnBody(level, spawnIndex);
    if (lavaY !== null && this.body.y < lavaY + 0.3) {
      const spot = safeSpot(level, lavaY + 0.6, this.body);
      if (spot) this.body = spawnAt(level, spot);
    }
    this.waypoint = this.lastNode = null;
    this.pauseUntil = performance.now() + 300 + Math.random() * 500;
  }

  /** One physics step: decide, move, and return what happened. */
  step(v: BotView, tuning: Tuning, dt: number): StepEvent[] {
    let input = IDLE;
    if (this.pauseUntil < 0) this.pauseUntil = v.now + 150 + (1 - this.skill) * 900 * Math.random();
    if (v.now >= this.frozenUntil && v.now >= this.pauseUntil && !this.finished) input = this.think(v);
    return stepBody(this.body, this.holdJump(input), v.level, tuning, dt);
  }

  /* ---------------- decisions ---------------- */

  private think(v: BotView): Input {
    const b = this.body;
    const mode = v.game.mode;
    const pvp = mode === 'battle' || !!v.game.rules?.pvp;
    const nearest = this.nearest(v.others);

    // Anyone who can punch, punches whoever is right next to them.
    let attack = false;
    if (pvp && nearest && nearest.d < 1.3 && Math.abs(nearest.t.y - b.y) < 1 && v.now > this.attackAt) {
      attack = true;
      this.attackAt = v.now + 380 + (1 - this.skill) * 650 + Math.random() * 300;
    }

    let move: Input = IDLE;
    switch (mode) {
      case 'battle':
        move = nearest ? this.chase(v, nearest.t, nearest.d) : this.wander(v);
        break;
      case 'tag': {
        if (v.itPid === this.pid) {
          move = nearest ? this.chase(v, nearest.t, nearest.d) : this.wander(v);
        } else {
          const hunter = v.others.find((o) => o.pid === v.itPid);
          const d = hunter ? Math.hypot(hunter.x - b.x, hunter.z - b.z) : Infinity;
          move = hunter && d < 3 + this.skill * 5 ? this.flee(v, hunter) : this.wander(v);
        }
        break;
      }
      case 'coins': {
        let best: number | null = null;
        let bestD = Infinity;
        for (const i of v.coinsLeft) {
          const [x, y, z] = cellXYZ(v.level, i);
          const d = Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z) + Math.abs(y - b.y) * 2;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        move = (best !== null && this.travel(v, `coin:${best}`, coinGoal(v.level, best))) || this.wander(v);
        break;
      }
      case 'race':
        move = this.travel(v, 'flag', flagGoal(v.level, v.nav)) ?? this.wander(v);
        break;
      case 'hill':
        if (onHill(v.level, b)) move = pvp && nearest && nearest.d < 3 ? this.chase(v, nearest.t, nearest.d) : IDLE;
        else move = this.travel(v, 'hill', (x, y, z) => blockAt(v.level, x, y - 1, z) === B.HILL) ?? this.wander(v);
        break;
      case 'quiz': {
        if (v.qPhase === 'ask' && v.qIndex >= 0) {
          const q = v.game.questions[v.qIndex];
          if (q && this.quizPick?.index !== v.qIndex) {
            const options = PAD_LETTERS.slice(0, Math.max(2, Math.min(PAD_LETTERS.length, q.answers.length)));
            const right = Math.random() < 0.45 + this.skill * 0.4;
            const wrong = options.filter((_, i) => i !== q.correct);
            const letter = right || !wrong.length ? options[q.correct] : wrong[Math.floor(Math.random() * wrong.length)];
            this.quizPick = { index: v.qIndex, letter };
          }
          const letter = this.quizPick?.letter;
          move = (letter && this.travel(v, `pad:${letter}`, (x, y, z) => blockAt(v.level, x, y - 1, z) === letter)) || IDLE;
        } else move = this.wander(v, 3);
        break;
      }
      default:
        move = nearest && pvp && nearest.d < 4 ? this.chase(v, nearest.t, nearest.d) : this.wander(v);
    }
    // Rising lava: head for high ground once it gets close.
    if (v.lavaY !== null && b.y < v.lavaY + 3.5) {
      const high = this.travel(v, 'high', highGoal(v.nav));
      if (high) move = high;
    }
    return { ...move, attack: attack || move.attack };
  }

  private nearest(others: Target[]) {
    let best: { t: Target; d: number } | null = null;
    for (const t of others) {
      const d = Math.hypot(t.x - this.body.x, t.z - this.body.z) + Math.abs(t.y - this.body.y) * 1.5;
      if (!best || d < best.d) best = { t, d };
    }
    return best;
  }

  /** Follow the route map toward a goal. Returns null if there's no way there. */
  private travel(v: BotView, key: string, goal: (x: number, y: number, z: number) => boolean): Input | null {
    const b = this.body;
    const field = v.nav.field(key, goal);
    const here = v.nav.nodeAt(b.x, b.y, b.z);
    if (key !== this.routeKey) {
      this.routeKey = key;
      this.waypoint = this.lastNode = null;
    }
    if (b.onGround && here !== null) {
      if (field[here] === Infinity) return null;
      if (field[here] === 0) {
        this.waypoint = null;
        const [x, y, z] = v.nav.xyz(here);
        // Stand in the middle of the goal block.
        return Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z) > 0.25 ? this.steer(v, x + 0.5, y, z + 0.5, false, 0.5) : IDLE;
      }
      if (here !== this.lastNode || this.waypoint === null) {
        this.lastNode = here;
        this.waypoint = v.nav.nextStep(here, field);
      }
    }
    // Launched by a jump pad we were heading for: aim for where the pad route goes next.
    if (this.waypoint !== null && !b.onGround && b.vy > 2) {
      const [wx, wy, wz] = v.nav.xyz(this.waypoint);
      if (blockAt(v.level, wx, wy - 1, wz) === B.PAD && Math.hypot(wx + 0.5 - b.x, wz + 0.5 - b.z) < 0.7 && b.y >= wy - 0.1) {
        this.lastNode = this.waypoint;
        this.waypoint = v.nav.nextStep(this.waypoint, field);
      }
    }
    if (this.waypoint === null) return here === null ? this.wander(v) : null;
    const [x, y, z] = v.nav.xyz(this.waypoint);
    return this.steer(v, x + 0.5, y, z + 0.5, true);
  }

  private chase(v: BotView, t: Target, d: number): Input {
    const b = this.body;
    // On a different level: use the route map to get there.
    if (Math.abs(t.y - b.y) > 1.2 && d > 1.5) {
      const node = v.nav.nodeAt(t.x, t.y, t.z);
      if (node !== null) {
        const [tx, ty, tz] = v.nav.xyz(node);
        const route = this.travel(v, `node:${node}`, (x, y, z) => x === tx && y === ty && z === tz);
        if (route) return route;
      }
    }
    this.routeKey = '';
    if (d < 0.75) {
      // Close enough: just face them.
      const dx = t.x - b.x, dz = t.z - b.z;
      const len = Math.hypot(dx, dz) || 1;
      return { mx: (dx / len) * 0.2, mz: (dz / len) * 0.2, jump: false, attack: false };
    }
    return this.steer(v, t.x, t.y, t.z, false);
  }

  private flee(v: BotView, from: Target): Input {
    const b = this.body;
    let dx = b.x - from.x, dz = b.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // Lean toward the middle of the map so we don't get cornered.
    const cx = v.level.w / 2 - b.x, cz = v.level.d / 2 - b.z;
    const cl = Math.hypot(cx, cz) || 1;
    dx = dx * 0.7 + (cx / cl) * 0.3;
    dz = dz * 0.7 + (cz / cl) * 0.3;
    this.routeKey = '';
    return this.steer(v, b.x + dx * 4, b.y, b.z + dz * 4, false);
  }

  private wander(v: BotView, radius = 7): Input {
    const b = this.body;
    this.routeKey = '';
    if (this.wanderGoal === null || v.now > this.wanderUntil) {
      let pick: number | null = null;
      for (let k = 0; k < 16 && v.nav.size; k++) {
        const n = Math.floor(Math.random() * v.nav.size);
        const [x, y, z] = v.nav.xyz(n);
        const d = Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z);
        if (d <= radius && d > 1 && Math.abs(y - b.y) <= 1) {
          pick = n;
          break;
        }
      }
      this.wanderGoal = pick;
      this.wanderUntil = v.now + 2000 + Math.random() * 3000;
    }
    if (this.wanderGoal === null) return IDLE;
    const [x, y, z] = v.nav.xyz(this.wanderGoal);
    if (Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z) < 0.5) {
      this.wanderUntil = 0;
      return IDLE;
    }
    return this.steer(v, x + 0.5, y, z + 0.5, false, 0.75);
  }

  /* ---------------- movement ---------------- */

  private probe(level: Level, ax: number, az: number, reach: number): Probe {
    const b = this.body;
    const foot = Math.floor(b.y + 0.05);
    const fx = Math.floor(b.x + ax * reach), fz = Math.floor(b.z + az * reach);
    const wall = isSolid(level, fx, foot, fz);
    const tall = isSolid(level, fx, foot + 1, fz) || isSolid(level, fx, foot + 2, fz);
    const hazard = blockAt(level, fx, foot, fz) === B.KILL || blockAt(level, fx, foot + 1, fz) === B.KILL;
    const under = blockAt(level, fx, foot - 1, fz);
    const floor = isSolidChar(under) && under !== B.KILL;
    let ground: Probe['ground'] = 'none';
    if (!wall)
      for (let y = foot - 1; y >= foot - 3; y--) {
        const c = blockAt(level, fx, y, fz);
        if (c === B.KILL) {
          ground = 'bad';
          break;
        }
        if (isSolidChar(c)) {
          ground = 'safe';
          break;
        }
      }
    return { wall, tall, hazard, floor, ground };
  }

  /**
   * Walk toward a point. Jumps up steps, and (when following a route) leaps across gaps
   * from the very edge. Never wanders off a ledge or into danger it hasn't decided to jump.
   */
  private steer(v: BotView, tx: number, ty: number, tz: number, route: boolean, speed = 1): Input {
    const b = this.body;
    const level = v.level;
    const now = v.now;
    let dx = tx - b.x, dz = tz - b.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08) return IDLE;
    dx /= dist;
    dz /= dist;
    let jump = false;

    // Stuck against something for a while: hop and try a slightly different way.
    if (now - this.lastSpot.t > 400) {
      const moved = Math.hypot(b.x - this.lastSpot.x, b.z - this.lastSpot.z);
      if (moved < 0.15) this.stuckSince ||= now;
      else this.stuckSince = 0;
      this.lastSpot = { x: b.x, z: b.z, t: now };
    }
    if (this.stuckSince && now - this.stuckSince > 1000 && b.onGround) {
      this.stuckSince = 0;
      jump = true;
      this.waypoint = this.lastNode = null;
      this.wanderUntil = 0;
      const a = (Math.random() - 0.5) * 2.4;
      [dx, dz] = [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)];
    }

    // Keep clear of kill blocks we'd brush past (bodies are wider than a line): never keep
    // moving toward one that's close, and lean away from it.
    {
      const foot = Math.floor(b.y + 0.05);
      let px = 0, pz = 0;
      for (let cz = Math.floor(b.z) - 1; cz <= Math.floor(b.z) + 1; cz++)
        for (let cx = Math.floor(b.x) - 1; cx <= Math.floor(b.x) + 1; cx++)
          for (const cy of [foot - 1, foot, foot + 1])
            if (blockAt(level, cx, cy, cz) === B.KILL && !(cy === foot - 1 && cx === Math.floor(b.x) && cz === Math.floor(b.z))) {
              const ex = b.x - Math.max(cx, Math.min(b.x, cx + 1)), ez = b.z - Math.max(cz, Math.min(b.z, cz + 1));
              const d = Math.hypot(ex, ez);
              if (d > 0 && d < 0.65) {
                const ux = ex / d, uz = ez / d; // points away from the block
                const toward = -(dx * ux + dz * uz);
                if (toward > 0) {
                  dx += ux * toward;
                  dz += uz * toward;
                }
                px += ux * (0.65 - d) * 2.5;
                pz += uz * (0.65 - d) * 2.5;
              }
            }
      if (px || pz) {
        dx += px;
        dz += pz;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
      }
    }

    if (!b.onGround) return { mx: dx, mz: dz, jump: false, attack: false };

    let ahead = this.probe(level, dx, dz, 0.55);
    if (ahead.wall && !ahead.tall) jump = true; // step up
    const goingDown = route && ty < b.y - 0.5 && ahead.ground !== 'bad' && !ahead.hazard;
    const danger = ahead.hazard || ahead.ground === 'bad' || (!ahead.wall && ahead.ground === 'none' && !goingDown);
    if (danger) {
      if (route && !ahead.hazard && dist > 0.7) {
        // A gap on our route. Like people, bots sometimes stop to size it up first,
        // and casual ones now and then jump a bit too early.
        if (this.leapFor !== this.waypoint) {
          this.leapFor = this.waypoint;
          this.leapEarly = Math.random() < (1 - this.skill) * 0.45 ? 0.2 + Math.random() * 0.35 : 0;
          if (Math.random() < 0.25 + (1 - this.skill) * 0.6) {
            this.pauseUntil = now + 150 + Math.random() * (1 - this.skill) * 1400;
            return IDLE;
          }
        }
        // Best leap: run on until our middle is over the gap (our feet still hold on a moment).
        const edge = this.probe(level, dx, dz, 0.02 + this.leapEarly);
        if (!edge.floor && !edge.wall) jump = true;
        speed = 1;
      } else {
        // Find a safe direction nearby instead.
        let found = false;
        for (const a of [0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
          const rx = dx * Math.cos(a) - dz * Math.sin(a), rz = dx * Math.sin(a) + dz * Math.cos(a);
          const p = this.probe(level, rx, rz, 0.55);
          if (!p.hazard && (p.floor || (p.wall && !p.tall))) {
            dx = rx;
            dz = rz;
            ahead = p;
            found = true;
            break;
          }
        }
        if (!found) return IDLE;
        jump = ahead.wall && !ahead.tall;
      }
    }
    if (route && ty > b.y + 0.6 && dist < 2.4) jump = true;
    // A playful hop now and then, like real players.
    if (now > this.hopAt) {
      this.hopAt = now + 3000 + Math.random() * 7000;
      if (!route && !danger && Math.random() < 0.35) jump = true;
    }
    // Full speed for long route moves (jumps need it); otherwise this bot's own pace.
    const s = route && dist > 1.6 ? 1 : speed * this.pace;
    return { mx: dx * s, mz: dz * s, jump, attack: false };
  }

  /** Hold jump through the rise for a full-height jump, and let go before the next one. */
  private holdJump(input: Input): Input {
    const b = this.body;
    if (b.onGround && !b.jumping) return input.jump && b.jumpHeld ? { ...input, jump: false } : input;
    if (b.jumpHeld && b.vy > 0) return { ...input, jump: true };
    return input;
  }
}

/* ---------------- goals ---------------- */

function cellXYZ(level: Level, i: number): [number, number, number] {
  const { w, d } = level;
  return [i % w, Math.floor(i / (w * d)), Math.floor(i / w) % d];
}

function coinGoal(level: Level, coin: number) {
  const [cx, cy, cz] = cellXYZ(level, coin);
  return (x: number, y: number, z: number) => x === cx && z === cz && cy >= y && cy <= y + 1;
}

function flagGoal(level: Level, nav: NavGraph) {
  const { w, d } = level;
  const flags = new Set(level.flags);
  const has = (x: number, y: number, z: number) => x >= 0 && z >= 0 && x < w && z < d && flags.has((y * d + z) * w + x);
  // Best: stand right in the flag. If that's impossible, right next to it (and lean in).
  const inFlag = (x: number, y: number, z: number) => has(x, y, z) || has(x, y + 1, z);
  for (let n = 0; n < nav.size; n++) if (inFlag(...nav.xyz(n))) return inFlag;
  return (x: number, y: number, z: number) => {
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (inFlag(x + ox, y, z + oz)) return true;
    return false;
  };
}

function highGoal(nav: NavGraph) {
  let top = 0;
  for (let n = 0; n < nav.size; n++) top = Math.max(top, nav.xyz(n)[1]);
  return (_x: number, y: number) => y >= top;
}
