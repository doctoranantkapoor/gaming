import { describe, expect, it } from 'vitest';
import { arrowScore } from './archery';
import { judge } from './basketball';
import { botRoll, frameState, frameTotals, simulate } from './bowling';
import { dartScore } from './darts';
import { HOLES, botPutt, simulatePutt } from './golf';
import { shootoutOver } from './penalty';
import { ttOver } from './tabletennis';
import { SPORTS } from '.';
import { SPORT_LIST } from './list';

const MM = 140 / 170;

describe('sports rules', () => {
  it('every sport in the list can be played', () => {
    for (const s of SPORT_LIST) {
      expect(SPORTS[s.id]?.name).toBe(s.name);
      expect(SPORTS[s.id].how.length).toBeGreaterThan(2);
    }
  });

  it('bowling: strikes and spares score bonus balls', () => {
    expect(frameTotals([10, 10, 10, 10, 10, 10, 10]).at(-1)).toBe(150); // perfect 5-frame game
    expect(frameTotals([5, 5, 3, 0])).toEqual([13, 16]);
    expect(frameTotals([10, 3, 4])).toEqual([17, 24]);
    expect(frameTotals([10])).toEqual([null]);
    expect(frameTotals([0, 0, 0, 0, 0, 0, 0, 0, 9, 0]).at(-1)).toBe(9);
    // Whose ball is next.
    expect(frameState([])).toMatchObject({ frame: 0, ball: 0, done: false });
    expect(frameState([3])).toMatchObject({ frame: 0, ball: 1 });
    expect(frameState([10])).toMatchObject({ frame: 1, ball: 0 });
    expect(frameState([0, 0, 0, 0, 0, 0, 0, 0, 3, 4])).toMatchObject({ done: true });
    expect(frameState([0, 0, 0, 0, 0, 0, 0, 0, 10])).toMatchObject({ frame: 4, ball: 1, fresh: true, done: false });
    expect(frameState([0, 0, 0, 0, 0, 0, 0, 0, 10, 10, 10])).toMatchObject({ done: true });
  });

  it('bowling: a ball in the gutter hits nothing; the computer usually knocks lots down', () => {
    const all = Array(10).fill(true);
    const gutter = simulate(all, 250, 60, -450, 0);
    expect(gutter.ball.gutter).toBe(true);
    expect(gutter.pins.filter((p) => p.down)).toHaveLength(0);
    let total = 0;
    for (let i = 0; i < 12; i++) {
      const r = botRoll(all, 'hard');
      total += simulate(all, r.x, r.vx, r.vy, r.spin).pins.filter((p) => p.down).length;
    }
    expect(total / 12).toBeGreaterThan(6);
  });

  it('darts: doubles, trebles and the bull', () => {
    expect(dartScore(0, 0)).toEqual({ pts: 50, text: 'BULL' });
    expect(dartScore(0, -10 * MM).pts).toBe(25);
    expect(dartScore(0, -103 * MM)).toEqual({ pts: 60, text: 'T20' });
    expect(dartScore(0, -166 * MM)).toEqual({ pts: 40, text: 'D20' });
    expect(dartScore(0, -60 * MM)).toEqual({ pts: 20, text: '20' });
    expect(dartScore(0, 60 * MM).pts).toBe(3); // straight down is 3
    expect(dartScore(60 * MM, 0).pts).toBe(6); // straight right is 6
    expect(dartScore(0, -200 * MM).pts).toBe(0);
  });

  it('archery: gold is 10, the edge is 1, off the target is 0', () => {
    expect(arrowScore(0)).toBe(10);
    expect(arrowScore(10.9)).toBe(10);
    expect(arrowScore(12)).toBe(9);
    expect(arrowScore(105)).toBe(1);
    expect(arrowScore(130)).toBe(0);
  });

  it('penalties: stops early when someone can’t catch up, then sudden death', () => {
    expect(shootoutOver([[true, true, true], [false, false, false]])).toBe(true);
    expect(shootoutOver([[true, true], [false, false]])).toBe(false);
    expect(shootoutOver([[true, true, true, true, true], [true, true, true, true, true]])).toBe(false);
    expect(shootoutOver([[true, true, true, true, true, true], [true, true, true, true, true]])).toBe(false);
    expect(shootoutOver([[true, true, true, true, true, true], [true, true, true, true, true, false]])).toBe(true);
  });

  it('basketball: perfect shots go in, short and wide ones miss', () => {
    expect(judge(0, 0)).toBe('swish');
    expect(judge(-40, 0)).toBe('short');
    expect(judge(0, 50)).toBe('wide');
    expect(judge(15, 18, 0)).toBe('rim-in');
    expect(judge(15, 18, 0.99)).toBe('rim-out');
  });

  it('table tennis: first to 7, but 2 points clear', () => {
    expect(ttOver(7, 5)).toBe(true);
    expect(ttOver(7, 6)).toBe(false);
    expect(ttOver(9, 7)).toBe(true);
    expect(ttOver(3, 0)).toBe(false);
  });

  it('mini golf: a good putt drops on the first hole, and the computer gets close', () => {
    const h = HOLES[0];
    const angle = Math.atan2(h.cup.y - h.start.y, h.cup.x - h.start.x);
    const sunk = Array.from({ length: 23 }, (_, i) => 200 + i * 20).some((p) => simulatePutt(h, h.start, angle, p).sunk);
    expect(sunk).toBe(true);
    let splashes = 0;
    for (let i = 0; i < 12; i++) {
      const pond = HOLES[5];
      const p = botPutt(pond, pond.start, 'hard');
      if (simulatePutt(pond, pond.start, p.angle, p.power).splash) splashes++;
    }
    expect(splashes).toBeLessThanOrEqual(4);
    for (const hole of HOLES) {
      const p = botPutt(hole, hole.start, 'hard');
      const b = simulatePutt(hole, hole.start, p.angle, p.power);
      if (b.splash) continue;
      const before = Math.hypot(hole.start.x - hole.cup.x, hole.start.y - hole.cup.y);
      expect(b.sunk || Math.hypot(b.x - hole.cup.x, b.y - hole.cup.y) < before * 0.8).toBe(true);
    }
  });
});
