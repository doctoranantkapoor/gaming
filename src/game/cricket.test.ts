import { describe, expect, it } from 'vitest';
import { BALLS, HIT_Z, MAX_RUNS, applyBall, ballAt, makeBalls, newInnings, onStumps, rng, shotResult, timingOf, windows, type Delivery } from './cricket';

const ball = (p: Partial<Delivery> = {}): Delivery => ({ kind: 'pace', speed: 135, time: 1.15, line: 0.25, drift: 0, bounceZ: 15, hitY: 0.7, ...p });

describe('cricket', () => {
  it('bowls the same 12 balls for everyone on the same day, different on another day', () => {
    const a = makeBalls(20261207);
    expect(a).toHaveLength(BALLS);
    expect(makeBalls(20261207)).toEqual(a);
    expect(makeBalls(20261208)).not.toEqual(a);
    // First over is pace, second over is spin (with the odd slower ball).
    expect(a.slice(0, 6).every((b) => b.kind !== 'spin')).toBe(true);
    expect(a.slice(6).every((b) => b.kind === 'spin' || b.kind === 'slower')).toBe(true);
    for (const b of a) {
      expect(b.time).toBeGreaterThanOrEqual(0.98);
      expect(b.time).toBeLessThanOrEqual(1.85);
    }
  });

  it('judges timing: perfect, good, early, late, miss', () => {
    const b = ball();
    const w = windows(b);
    expect(timingOf(b, 0)).toBe('perfect');
    expect(timingOf(b, w.good - 1)).toBe('good');
    expect(timingOf(b, -(w.edge - 1))).toBe('early');
    expect(timingOf(b, w.edge - 1)).toBe('late');
    expect(timingOf(b, w.edge + 50)).toBe('miss');
    expect(timingOf(b, null)).toBe('miss');
    // Yorkers are harder to time.
    expect(windows(ball({ kind: 'yorker' })).perfect).toBeLessThan(w.perfect);
  });

  it('perfect timing: 4 along the ground, 6 in the air', () => {
    expect(shotResult(ball(), 'ground', 0, 0.5)).toMatchObject({ runs: 4, out: null, text: 'FOUR!' });
    expect(shotResult(ball(), 'loft', 0, 0.5)).toMatchObject({ runs: 6, out: null, text: 'SIX!' });
    expect(shotResult(ball({ kind: 'bouncer', hitY: 1.5 }), 'loft', 0, 0.5).runs).toBe(6);
  });

  it('missing a straight ball gets you bowled; a wide one is just a dot', () => {
    const straight = ball({ line: 0, hitY: 0.5 });
    expect(onStumps(straight)).toBe(true);
    expect(shotResult(straight, null, null, 0.5)).toMatchObject({ runs: 0, out: 'bowled' });
    expect(shotResult(ball({ line: 0.4 }), null, null, 0.5)).toMatchObject({ runs: 0, out: null, text: 'Left alone' });
    // A bouncer goes over the stumps.
    expect(shotResult(ball({ line: 0, kind: 'bouncer', hitY: 1.5 }), null, null, 0.5).out).toBeNull();
  });

  it('lofting with bad timing is risky; ground shots are safe', () => {
    let caught = 0;
    for (let i = 0; i < 100; i++) {
      if (shotResult(ball({ kind: 'pace' }), 'loft', 150, i / 100).out) caught++;
      expect(shotResult(ball({ kind: 'pace' }), 'ground', 150, i / 100).out).toBeNull();
    }
    expect(caught).toBeGreaterThan(30);
  });

  it('an innings ends after 12 balls, 3 wickets, or when the target is reached', () => {
    let inn = newInnings(1);
    const six = shotResult(ball(), 'loft', 0, 0.5);
    for (let i = 0; i < BALLS; i++) inn = applyBall(inn, six);
    expect(inn).toMatchObject({ runs: MAX_RUNS, i: BALLS, over: true });

    inn = newInnings(2);
    const out = shotResult(ball({ line: 0, hitY: 0.5 }), null, null, 0.5);
    for (let i = 0; i < 3; i++) inn = applyBall(inn, out);
    expect(inn).toMatchObject({ wickets: 3, i: 3, over: true });

    inn = newInnings(3, 10);
    inn = applyBall(inn, six);
    expect(inn.over).toBe(false);
    inn = applyBall(inn, six);
    expect(inn).toMatchObject({ runs: 12, over: true });
  });

  it('the ball leaves the hand high, bounces where it should, and reaches the bat at the right height', () => {
    for (const b of makeBalls(77)) {
      const start = ballAt(b, 0);
      expect(start.y).toBeGreaterThan(2);
      const v = HIT_Z / b.time;
      const atBounce = ballAt(b, b.bounceZ / v);
      expect(atBounce.y).toBeLessThan(0.1);
      const atBat = ballAt(b, b.time);
      expect(atBat.z).toBeCloseTo(HIT_Z, 5);
      expect(atBat.y).toBeCloseTo(b.hitY, 1);
      expect(atBat.x).toBeCloseTo(b.line, 5);
    }
  });

  it('seeded random numbers repeat', () => {
    const a = rng(5), b = rng(5);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
