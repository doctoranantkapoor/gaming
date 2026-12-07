import { describe, expect, it } from 'vitest';
import { BASE_Y, COIN_R, POCKETS, advance, botShot, breakShot, canPlace, coinsLeft, newCarrom, settle, shoot, simulate, striker, type CarromGame, type Disc } from './carrom';

const players = [
  { name: 'Asha', bot: false },
  { name: 'Bot', bot: true },
];
/** A board with only the coins we list (the rest are taken off). */
function only(g: CarromGame, keep: Partial<Disc>[]): CarromGame {
  const kinds = new Map<string, number>();
  g.discs.forEach((d) => {
    if (d.kind === 'striker') return;
    const want = keep.filter((k) => k.kind === d.kind);
    const i = kinds.get(d.kind) ?? 0;
    kinds.set(d.kind, i + 1);
    if (i < want.length) Object.assign(d, want[i], { out: false });
    else d.out = true;
  });
  return g;
}

describe('Carrom', () => {
  it('starts with 9 white, 9 black and the Queen in the middle, none overlapping', () => {
    const g = newCarrom('classic', players);
    expect(coinsLeft(g, 'white')).toBe(9);
    expect(coinsLeft(g, 'black')).toBe(9);
    const q = g.discs.find((d) => d.kind === 'queen')!;
    expect([q.x, q.y]).toEqual([50, 50]);
    const cs = g.discs.filter((d) => d.kind !== 'striker');
    for (const a of cs) for (const b of cs) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(2 * COIN_R);
  });

  it('only lets you shoot forwards from a free spot on your baseline', () => {
    const g = newCarrom('classic', players);
    expect(shoot(g, { x: 50, dx: 0, dy: 1, power: 1 })).toBe(g); // backwards
    expect(shoot(g, { x: 50, dx: 0, dy: -1, power: 1 }).phase).toBe('moving');
    expect(canPlace(g, 10)).toBe(false);
  });

  it('a break shot spreads the coins and the turn passes if nothing goes in', () => {
    const g = newCarrom('classic', players);
    const after = simulate(g, breakShot(g));
    const moved = after.discs.filter((d, i) => d.kind !== 'striker' && (d.x !== g.discs[i].x || d.y !== g.discs[i].y));
    expect(moved.length).toBeGreaterThan(10);
    if (!after.discs.some((d) => d.out && d.kind === 'white') && !after.discs.find((d) => d.kind === 'queen')!.out) expect(after.turn).toBe(1);
    expect(after.phase === 'aim' || after.phase === 'over').toBe(true);
    // Striker is back on the next player's baseline.
    expect(striker(after).y).toBe(BASE_Y[after.turn]);
  });

  it('the same shot always ends the same way', () => {
    const g = newCarrom('classic', players);
    const shot = { x: 41, dx: 3, dy: -11, power: 0.83 };
    const a = simulate(g, shot);
    const b = simulate(g, shot);
    expect(a.discs.map((d) => [d.x, d.y, d.out])).toEqual(b.discs.map((d) => [d.x, d.y, d.out]));
  });

  it('pocketing your coin gives another shot; pocketing the striker is a foul', () => {
    // A white coin on the line from the striker to the top-left pocket.
    const sx = 30;
    const [px, py] = POCKETS[0];
    const at = (f: number) => ({ x: sx + (px - sx) * f, y: BASE_Y[0] + (py - BASE_Y[0]) * f });
    const g = only(newCarrom('classic', players), [{ kind: 'white', ...at(0.8) }, { kind: 'white', x: 70, y: 40 }, { kind: 'black', x: 60, y: 30 }, { kind: 'queen', x: 50, y: 50 }]);
    const after = simulate(g, { x: sx, dx: px - sx, dy: py - BASE_Y[0], power: 0.75 });
    if (after.fouls[0]) {
      // The striker followed the coin in: the coin comes back, plus a penalty coin, and the turn passes.
      expect(coinsLeft(after, 'white')).toBe(3);
      expect(after.turn).toBe(1);
      expect(after.note).toContain('foul');
    } else {
      expect(coinsLeft(after, 'white')).toBe(1);
      expect(after.turn).toBe(0);
      expect(after.note).toContain('Shoot again');
    }
  });

  it('the Queen must be covered, and your last coin cannot go in before her', () => {
    let g = only(newCarrom('classic', players), [{ kind: 'white', x: 30, y: 30 }, { kind: 'black', x: 60, y: 30 }, { kind: 'queen', x: 50, y: 50 }]);
    // Pretend the last white coin just went in while the Queen is still on the board.
    g = { ...g, phase: 'aim', cur: { pocketed: [g.discs.find((d) => d.kind === 'white' && !d.out)!.id], strikerIn: false } };
    g.discs.find((d) => d.kind === 'white' && !d.out)!.out = true;
    const a = settle(g);
    expect(coinsLeft(a, 'white')).toBe(1);
    expect(a.note).toContain('Queen must be covered');
    expect(a.turn).toBe(1);

    // Queen goes in, then a white coin covers her: that player wins with the last coin.
    let h = only(newCarrom('classic', players), [{ kind: 'white', x: 30, y: 30 }, { kind: 'black', x: 60, y: 30 }, { kind: 'queen', x: 50, y: 50 }]);
    const queen = h.discs.find((d) => d.kind === 'queen')!;
    queen.out = true;
    h = settle({ ...h, cur: { pocketed: [queen.id], strikerIn: false } });
    expect(h.queen).toEqual({ state: 'pending', by: 0 });
    expect(h.turn).toBe(0);
    const w = h.discs.find((d) => d.kind === 'white' && !d.out)!;
    w.out = true;
    h = settle({ ...h, cur: { pocketed: [w.id], strikerIn: false } });
    expect(h.queen).toEqual({ state: 'covered', by: 0 });
    expect(h.phase).toBe('over');
    expect(h.winner).toBe(0);
    expect(h.score).toBe(1 + 3);
  });

  it('a missed cover sends the Queen back to the middle', () => {
    let h = only(newCarrom('classic', players), [{ kind: 'white', x: 30, y: 30 }, { kind: 'white', x: 35, y: 30 }, { kind: 'black', x: 60, y: 30 }, { kind: 'queen', x: 50, y: 50 }]);
    const queen = h.discs.find((d) => d.kind === 'queen')!;
    queen.out = true;
    h = settle({ ...h, cur: { pocketed: [queen.id], strikerIn: false } });
    h = settle({ ...h, cur: { pocketed: [], strikerIn: false } });
    expect(h.queen).toEqual({ state: 'board' });
    expect(h.discs.find((d) => d.kind === 'queen')).toMatchObject({ out: false, x: 50, y: 50 });
    expect(h.turn).toBe(1);
  });

  it('freestyle scores any coin: white 20, black 10, queen 50 with a cover', () => {
    let g = only(newCarrom('freestyle', players), [{ kind: 'white', x: 30, y: 30 }, { kind: 'black', x: 60, y: 30 }, { kind: 'black', x: 70, y: 30 }, { kind: 'queen', x: 50, y: 50 }]);
    const b = g.discs.find((d) => d.kind === 'black' && !d.out)!;
    const q = g.discs.find((d) => d.kind === 'queen')!;
    b.out = true;
    q.out = true;
    g = settle({ ...g, cur: { pocketed: [q.id, b.id], strikerIn: false } });
    expect(g.points[0]).toBe(10 + 50);
    expect(g.queen).toEqual({ state: 'covered', by: 0 });
    // A foul takes 10 points and puts the coins back.
    const w = g.discs.find((d) => d.kind === 'white' && !d.out)!;
    w.out = true;
    g = settle({ ...g, cur: { pocketed: [w.id], strikerIn: true } });
    expect(g.points[0]).toBe(50);
    expect(coinsLeft(g, 'white')).toBe(1);
    expect(g.turn).toBe(1);
  });

  it('the computer finds a shot that pockets an easy coin', () => {
    const g = only(newCarrom('classic', players), [{ kind: 'black', x: 20, y: 80 }, { kind: 'black', x: 80, y: 50 }, { kind: 'white', x: 70, y: 60 }, { kind: 'queen', x: 50, y: 50 }]);
    g.turn = 1;
    striker(g).y = BASE_Y[1];
    let pocketed = 0;
    for (let i = 0; i < 6; i++) {
      const shot = botShot(g, 'hard', () => 0.5);
      const after = simulate(g, shot);
      if (coinsLeft(after, 'black') < 2 && !after.fouls[1]) pocketed++;
    }
    expect(pocketed).toBeGreaterThan(0);
  });

  it('a whole game between two computer players finishes', () => {
    for (const mode of ['classic', 'freestyle'] as const) {
      let g = newCarrom(mode, players);
      let n = 0;
      let r = 1;
      const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
      for (; n < 400 && g.phase !== 'over'; n++) g = simulate(g, n === 0 ? breakShot(g) : botShot(g, 'hard', rand));
      expect(g.phase).toBe('over');
      expect(n).toBeLessThan(400);
    }
  }, 60000);

  it('moving things stop on their own', () => {
    const g = shoot(newCarrom('classic', players), { x: 50, dx: 0.2, dy: -1, power: 1 });
    for (let t = 0; t < 15000 && g.phase === 'moving'; t += 16) advance(g, 16);
    expect(g.phase).toBe('aim');
  });
});
