import { BASE, HEIGHT, blockAt, buildLevel, isSolid, type Level } from './engine';
import { B, PAD_LETTERS, isSolidChar, type GameDef } from './types';

/**
 * Checks whether players can actually reach the flag, coins and answer pads.
 * It builds a graph of "cells a player can stand in" and connects two cells if
 * a jump between them is possible with the game's physics (jump height, run
 * speed, jump pads). Slightly cautious: it may warn about a very tricky jump.
 */

export function standable(level: Level, x: number, y: number, z: number): boolean {
  if (y < 1 || x < 0 || z < 0 || x >= level.w || z >= level.d || y >= level.h) return false;
  if (isSolid(level, x, y, z) || isSolid(level, x, y + 1, z)) return false;
  const below = blockAt(level, x, y - 1, z);
  return isSolidChar(below) && below !== B.KILL;
}

export interface Reach {
  sameLevel: number; // max horizontal distance between cell centres, same height
  upOne: number; // one block higher
  downBase: number;
  padUp: number; // how many blocks a jump pad lifts you
  padDist: number;
}

export function reachFor(def: Pick<GameDef, 'speed' | 'jump' | 'gravity'>): Reach {
  const g = BASE.gravity * def.gravity;
  const v = Math.sqrt(2 * g * BASE.jumpHeight * def.jump);
  const run = BASE.run * def.speed;
  const air = (2 * v) / g; // time in the air for a jump that lands at the same height
  const jumpH = BASE.jumpHeight * def.jump;
  // time to come back down to +1 block after the apex
  const upAir = jumpH > 1.05 ? v / g + Math.sqrt((2 * (jumpH - 1)) / g) : 0;
  const padV = Math.sqrt(2 * BASE.gravity * def.gravity * BASE.padHeight);
  // Cell centres are further apart than the real jump: you can take off from
  // the very edge of one block and land on the near edge of the next.
  const edge = 1.2;
  return {
    sameLevel: Math.min(5.5, run * air * 0.85 + edge),
    upOne: upAir ? Math.min(5, run * upAir * 0.8 + edge) : 0,
    downBase: Math.min(5.5, run * air * 0.85 + edge),
    padUp: Math.floor(BASE.padHeight - 0.4),
    padDist: Math.min(5, run * ((2 * padV) / (BASE.gravity * def.gravity)) * 0.3 + edge),
  };
}

export function pathClear(level: Level, x: number, z: number, tx: number, tz: number, heights: number[]): boolean {
  const steps = Math.ceil(Math.hypot(tx - x, tz - z) * 4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = Math.floor(x + 0.5 + (tx - x) * t);
    const pz = Math.floor(z + 0.5 + (tz - z) * t);
    for (const h of heights) if (isSolid(level, px, h, pz)) return false;
  }
  return true;
}

export interface ReachResult {
  /** Cells a player's body can touch. */
  touched: Set<number>;
  /** Blocks a player can stand on. */
  stoodOn: Set<number>;
}

export function explore(def: GameDef): ReachResult {
  const level = buildLevel(def);
  const reach = reachFor(def);
  const { w, h, d } = level;
  const idx = (x: number, y: number, z: number) => (y * d + z) * w + x;
  const seen = new Set<number>();
  const queue: [number, number, number][] = [];

  const push = (x: number, y: number, z: number) => {
    const i = idx(x, y, z);
    if (!seen.has(i)) {
      seen.add(i);
      queue.push([x, y, z]);
    }
  };
  // Start points: fall straight down to the first place you can stand.
  for (const s of level.spawns) {
    for (let y = s.y; y >= 1; y--) {
      if (standable(level, s.x, y, s.z)) {
        push(s.x, y, s.z);
        break;
      }
      if (isSolid(level, s.x, y - 1, s.z)) break;
    }
  }

  const R = 5;
  for (let head = 0; head < queue.length; head++) {
    const [x, y, z] = queue[head];
    const onPad = blockAt(level, x, y - 1, z) === B.PAD;
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const dist = Math.hypot(dx, dz);
        if (dist > R) continue;
        const tx = x + dx;
        const tz = z + dz;
        if (tx < 0 || tz < 0 || tx >= w || tz >= d) continue;
        for (let ty = 1; ty < h; ty++) {
          if (ty === y && dx === 0 && dz === 0) continue;
          const dy = ty - y;
          let ok: boolean;
          if (onPad && dy >= 0) ok = dy <= reach.padUp && dist <= Math.max(reach.padDist, 1.5);
          else if (dy === 0) ok = dist <= reach.sameLevel || dist <= 1.5;
          else if (dy === 1) ok = dist <= reach.upOne;
          else if (dy < 0) ok = dist <= reach.downBase + Math.min(2, -dy * 0.35) || dist <= 1.5;
          else ok = false;
          if (!ok || seen.has(idx(tx, ty, tz)) || !standable(level, tx, ty, tz)) continue;
          const top = Math.max(y, ty);
          let clear: boolean;
          if (onPad && dy > 1) {
            // Pads launch you straight up first, then you steer across at the top.
            clear = true;
            for (let k = y + 2; k <= ty + 1 && clear; k++) if (isSolid(level, x, k, z)) clear = false;
            clear = clear && pathClear(level, x, z, tx, tz, [ty, ty + 1]);
          } else {
            clear = pathClear(level, x, z, tx, tz, dist <= 1.5 ? [top, top + 1] : [top + 1]);
          }
          if (clear) push(tx, ty, tz);
        }
      }
    }
  }

  const touched = new Set<number>();
  const stoodOn = new Set<number>();
  const reachUp = Math.ceil(HEIGHT + BASE.jumpHeight * def.jump) - 1;
  for (const i of seen) {
    const x = i % w;
    const z = Math.floor(i / w) % d;
    const y = Math.floor(i / (w * d));
    stoodOn.add(idx(x, y - 1, z));
    for (let k = y; k <= Math.min(h - 1, y + reachUp); k++) touched.add(idx(x, k, z));
    for (const [nx, nz] of [
      [x + 1, z],
      [x - 1, z],
      [x, z + 1],
      [x, z - 1],
    ]) {
      if (nx < 0 || nz < 0 || nx >= w || nz >= d) continue;
      for (let k = y; k <= Math.min(h - 1, y + 1); k++) touched.add(idx(nx, k, nz));
    }
  }
  return { touched, stoodOn };
}

/** Human-readable warnings about parts of the world nobody can get to. */
export function reachabilityWarnings(def: GameDef): string[] {
  const level = buildLevel(def);
  const { touched, stoodOn } = explore(def);
  const at = (i: number) => {
    const x = i % level.w;
    const z = Math.floor(i / level.w) % level.d;
    const y = Math.floor(i / (level.w * level.d));
    return `x ${x}, height ${y}, z ${z}`;
  };
  const warnings: string[] = [];
  if (def.mode === 'race' && level.flags.length && !level.flags.some((f) => touched.has(f))) {
    warnings.push('The finish flag looks impossible to reach from the start.');
  }
  const lost = level.coins.filter((c) => !touched.has(c));
  if (lost.length) warnings.push(`${lost.length} coin${lost.length > 1 ? 's look' : ' looks'} impossible to reach (first at ${at(lost[0])}).`);
  if (def.mode === 'hill' && level.hills.length && !level.hills.some((h) => stoodOn.has(h))) warnings.push('The hill zone looks impossible to stand on.');
  if (def.mode === 'quiz') {
    const most = Math.max(0, ...def.questions.map((q) => q.answers.length));
    for (const letter of PAD_LETTERS.slice(0, most)) {
      const pads = level.pads[letter];
      if (pads.length && !pads.some((p) => stoodOn.has(p))) warnings.push(`Answer pad ${letter} looks impossible to stand on.`);
    }
  }
  return warnings;
}
