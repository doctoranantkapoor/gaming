import { describe, expect, it } from 'vitest';
import { BUILTIN_GAMES, WorldBuilder, blankWorld } from './builtins';
import { buildLevel, HEIGHT, knockback, NO_INPUT, padUnder, punchHits, spawnBody, stepBody, validateGame, type Input, type Tuning } from './engine';
import { reachabilityWarnings } from './solver';
import { WORLD_D, WORLD_H, WORLD_W, type GameDef } from './types';

const DT = 1 / 60;
const T1: Tuning = { speed: 1, jump: 1, gravity: 1 };
const input = (p: Partial<Input>): Input => ({ ...NO_INPUT, ...p });

function lv(b: WorldBuilder) {
  return buildLevel({ w: b.w, h: b.h, d: b.d, blocks: b.toString() });
}

function asGame(b: WorldBuilder, extra: Partial<GameDef> = {}): GameDef {
  return { ...BUILTIN_GAMES[0], w: b.w, h: b.h, d: b.d, blocks: b.toString(), ...extra };
}

/** 9x8x9 room with a floor and a start point in the middle. */
function room() {
  const b = new WorldBuilder(9, 8, 9);
  b.fill(0, 0, 0, 8, 0, 8, '#');
  b.set(4, 1, 4, 'S');
  return b;
}

function settle(body: ReturnType<typeof spawnBody>, level: ReturnType<typeof lv>, frames = 60) {
  for (let i = 0; i < frames; i++) stepBody(body, NO_INPUT, level, T1, DT);
}

describe('built-in games', () => {
  it.each(BUILTIN_GAMES.map((g) => [g.title, g] as const))('%s is valid and full size', (_t, g) => {
    expect(g.blocks.length).toBe(WORLD_W * WORLD_H * WORLD_D);
    expect(validateGame(g)).toEqual([]);
  });

  it.each(BUILTIN_GAMES.map((g) => [g.title, g] as const))('%s can be beaten', (_t, g) => {
    expect(reachabilityWarnings(g)).toEqual([]);
  });

  it('the blank editor world is a valid race', () => {
    const blocks = blankWorld();
    expect(validateGame({ w: WORLD_W, h: WORLD_H, d: WORLD_D, blocks, mode: 'race', title: 'x' })).toEqual([]);
  });
});

describe('validateGame', () => {
  it('lists what a quiz is missing', () => {
    const b = room();
    const base = { w: b.w, h: b.h, d: b.d, blocks: b.toString(), title: 'Q', mode: 'quiz' as const };
    expect(validateGame({ ...base, questions: [] })).toContain('Add at least one question.');
    const qs = [{ q: '1+1?', answers: ['2', '3'], correct: 0 }];
    expect(validateGame({ ...base, questions: qs })).toEqual(['Place answer pad A in the world.', 'Place answer pad B in the world.']);
    b.set(1, 0, 1, 'A').set(7, 0, 7, 'B');
    expect(validateGame({ ...base, blocks: b.toString(), questions: qs })).toEqual([]);
    expect(validateGame({ ...base, blocks: b.toString(), questions: [{ q: '', answers: ['2', ''], correct: 0 }] })).toEqual([
      'Question 1 has no text.',
      'Question 1 needs 2–4 filled-in answers.',
    ]);
  });
});

describe('3D physics', () => {
  it('lands on the floor and stays there', () => {
    const level = lv(room());
    const b = spawnBody(level, 0);
    settle(b, level, 120);
    expect(b.onGround).toBe(true);
    expect(b.y).toBeCloseTo(1, 5);
  });

  it('is stopped by the world edge and by walls', () => {
    const w = room().fill(6, 1, 0, 6, 3, 8, '#');
    const level = lv(w);
    const b = spawnBody(level, 0);
    for (let i = 0; i < 200; i++) stepBody(b, input({ mx: 1 }), level, T1, DT);
    expect(b.x).toBeCloseTo(6 - 0.3, 5);
    for (let i = 0; i < 300; i++) stepBody(b, input({ mx: -1, mz: -1 }), level, T1, DT);
    expect(b.x).toBeCloseTo(0.3, 5);
    expect(b.z).toBeCloseTo(0.3, 5);
  });

  it('moves diagonally no faster than straight', () => {
    const level = lv(room());
    const a = spawnBody(level, 0);
    const b = spawnBody(level, 0);
    settle(a, level);
    settle(b, level);
    for (let i = 0; i < 20; i++) {
      stepBody(a, input({ mx: 1 }), level, T1, DT);
      stepBody(b, input({ mx: 1, mz: 1 }), level, T1, DT);
    }
    expect(Math.hypot(b.vx, b.vz)).toBeLessThanOrEqual(Math.hypot(a.vx, a.vz) + 1e-9);
  });

  it('jumps about 1.6 blocks: onto a 1-block step but not a 2-block wall', () => {
    const level = lv(room());
    const b = spawnBody(level, 0);
    settle(b, level);
    let top = b.y;
    for (let i = 0; i < 60; i++) {
      stepBody(b, input({ jump: true }), level, T1, DT);
      top = Math.max(top, b.y);
    }
    expect(top - 1).toBeGreaterThan(1.45);
    expect(top - 1).toBeLessThan(1.7);

    const climb = (h: number) => {
      const w = room().fill(6, 1, 0, 8, h, 8, '#');
      const l2 = lv(w);
      const p = spawnBody(l2, 0);
      settle(p, l2);
      for (let i = 0; i < 120; i++) stepBody(p, input({ mx: 1, jump: i % 30 < 20 }), l2, T1, DT);
      return p.x > 6;
    };
    expect(climb(1)).toBe(true);
    expect(climb(2)).toBe(false);
  });

  it('jump pads launch you high', () => {
    const w = new WorldBuilder(5, 14, 5).fill(0, 0, 0, 4, 0, 4, '#').set(2, 0, 2, 'J').set(2, 1, 2, 'S');
    const level = lv(w);
    const b = spawnBody(level, 0);
    let top = 0;
    let padded = false;
    for (let i = 0; i < 90; i++) {
      if (stepBody(b, NO_INPUT, level, T1, DT).some((e) => e.type === 'pad')) padded = true;
      top = Math.max(top, b.y);
    }
    expect(padded).toBe(true);
    expect(top - 1).toBeGreaterThan(5.5);
  });

  it('reports coins, checkpoints, kill blocks and flags', () => {
    const w = new WorldBuilder(10, 4, 3).fill(0, 0, 0, 9, 0, 2, '#').set(1, 1, 1, 'S').set(3, 1, 1, 'o').set(5, 1, 1, 'K').set(7, 1, 1, 'F').set(9, 1, 1, '^');
    const level = lv(w);
    const b = spawnBody(level, 0);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++)
      for (const e of stepBody(b, input({ mx: 1 }), level, T1, DT)) seen.add(e.type === 'coin' ? `coin:${e.idx}` : e.type);
    const coinIdx = (1 * 3 + 1) * 10 + 3;
    expect([...seen]).toEqual(expect.arrayContaining([`coin:${coinIdx}`, 'checkpoint', 'flag', 'kill']));
  });

  it('reports falling out of the world', () => {
    const w = new WorldBuilder(3, 4, 3).set(1, 2, 1, 'S');
    const level = lv(w);
    const b = spawnBody(level, 0);
    let fell = false;
    for (let i = 0; i < 200 && !fell; i++) fell = stepBody(b, NO_INPUT, level, T1, DT).some((e) => e.type === 'fell');
    expect(fell).toBe(true);
  });

  it('wind never moves you while you stand still on the ground', () => {
    const level = lv(room());
    const b = spawnBody(level, 0);
    settle(b, level);
    const x = b.x, z = b.z;
    for (let i = 0; i < 120; i++) stepBody(b, NO_INPUT, level, { ...T1, windX: 9, windZ: 9 }, DT);
    expect(b.x).toBeCloseTo(x, 5);
    expect(b.z).toBeCloseTo(z, 5);
  });

  it('wind nudges your jumps', () => {
    const level = lv(room());
    const b = spawnBody(level, 0);
    settle(b, level);
    const x = b.x;
    stepBody(b, { ...NO_INPUT, jump: true }, level, { ...T1, windX: 6 }, DT);
    for (let i = 0; i < 20; i++) stepBody(b, { ...NO_INPUT, jump: true }, level, { ...T1, windX: 6 }, DT);
    expect(b.x).toBeGreaterThan(x + 0.05);
  });
});

describe('battle and quiz helpers', () => {
  it('punches hit what is in front, not behind', () => {
    const a = { x: 5, y: 1, z: 5, yaw: 0 }; // facing +z
    expect(punchHits(a, { x: 5, y: 1, z: 5.9 })).toBe(true);
    expect(punchHits(a, { x: 5, y: 1, z: 4.1 })).toBe(false);
    expect(punchHits({ ...a, yaw: Math.PI / 2 }, { x: 5.9, y: 1, z: 5 })).toBe(true);
    expect(punchHits(a, { x: 5, y: 1 + HEIGHT * 2, z: 5.9 })).toBe(false);
  });

  it('knockback launches the target and stuns it briefly', () => {
    const level = lv(room());
    const b = spawnBody(level, 0);
    settle(b, level);
    knockback(b, 1, 0);
    expect(b.vx).toBeGreaterThan(5);
    expect(b.vy).toBeGreaterThan(5);
    const x = b.x;
    stepBody(b, input({ mx: -1 }), level, T1, DT);
    expect(b.x).toBeGreaterThan(x); // input ignored while stunned
  });

  it('knows which answer pad you stand on', () => {
    const w = room().fill(4, 0, 4, 4, 0, 4, 'C');
    const level = lv(w);
    const b = spawnBody(level, 0);
    settle(b, level);
    expect(padUnder(level, b)).toBe('C');
  });
});

describe('reachability warnings', () => {
  it('warns about a flag on a ledge too high to jump to', () => {
    const w = room().fill(0, 1, 7, 8, 2, 8, '#').set(4, 3, 8, 'F');
    expect(reachabilityWarnings(asGame(w))).toContain('The finish flag looks impossible to reach from the start.');
  });

  it('is fine once there is a step up', () => {
    const w = room().fill(0, 1, 7, 8, 2, 8, '#').set(4, 3, 8, 'F').fill(4, 1, 6, 4, 1, 6, '#');
    expect(reachabilityWarnings(asGame(w))).toEqual([]);
  });

  it('warns about coins sealed inside walls', () => {
    const w = room().fill(6, 1, 6, 8, 3, 8, '#').set(7, 1, 7, 'o');
    expect(reachabilityWarnings(asGame(w, { mode: 'coins' }))[0]).toMatch(/1 coin looks impossible to reach/);
  });

  it('warns about a gap too wide to jump', () => {
    const far = new WorldBuilder(20, 6, 3).fill(0, 0, 0, 4, 0, 2, '#').fill(12, 0, 0, 19, 0, 2, '#').set(1, 1, 1, 'S').set(16, 1, 1, 'F');
    expect(reachabilityWarnings(asGame(far))).toHaveLength(1);
    const near = new WorldBuilder(20, 6, 3).fill(0, 0, 0, 4, 0, 2, '#').fill(8, 0, 0, 19, 0, 2, '#').set(1, 1, 1, 'S').set(16, 1, 1, 'F');
    expect(reachabilityWarnings(asGame(near))).toEqual([]);
  });
});

describe('daily wheel', () => {
  it('odds add up to 100% and the top prize is 500', async () => {
    const { WHEEL, rollWheel } = await import('./shop');
    expect(WHEEL.reduce((a, w) => a + w.odds, 0)).toBeCloseTo(100, 6);
    expect(Math.max(...WHEEL.map((w) => w.gems))).toBe(500);
    expect(rollWheel(0.9999)).toBe(500);
    expect(rollWheel(0)).toBe(1);
  });
});
