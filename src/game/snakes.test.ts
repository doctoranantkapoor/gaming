import { afterEach, describe, expect, it } from 'vitest';
import { LocalBackend, MemoryKV } from '../backend/local';
import { DEFAULT_AVATAR } from './avatar';
import { colorsFor, type LudoSeat } from './ludo';
import { GOAL, SNAKES_BOARDS, SNAKES_RULES, moveMs, newSnakesGame, rollSnakes, snakesStandings, squareCell, type SnakesGame } from './snakes';
import { LudoTable } from '../net/ludoTable';
import { OfflineChannel } from '../net/offline';

const seats = (n: number): LudoSeat[] => colorsFor(n).map((color, i) => ({ pid: `p${i}`, userId: null, name: `P${i}`, color, bot: false, avatar: DEFAULT_AVATAR }));
const at = (g: SnakesGame, seat: number, sq: number): SnakesGame => ({ ...g, tokens: g.tokens.map((t, i) => (i === seat ? [sq] : t)) });

describe('Snakes & Ladders rules', () => {
  it('everyone starts off the board and moves by the dice', () => {
    let g = newSnakesGame('g', 'classic', seats(2));
    expect(g.tokens).toEqual([[0], [0]]);
    g = rollSnakes(g, 2);
    expect(g.tokens[0]).toEqual([2]);
    expect(g.turn).toBe(1);
    expect(g.last).toMatchObject({ seat: 0, from: 0, to: 2, end: 2, via: null });
  });

  it('a ladder takes you up and a snake takes you down', () => {
    let g = newSnakesGame('g', 'classic', seats(2));
    g = rollSnakes(g, 4); // 4 → ladder to 25
    expect(g.tokens[0]).toEqual([25]);
    expect(g.last?.via).toBe('ladder');
    expect(g.climbs[0]).toBe(1);
    expect(g.note).toContain('climbed a ladder to 25');
    g = rollSnakes(at(g, 1, 24), 3); // 27 → snake to 5
    expect(g.tokens[1]).toEqual([5]);
    expect(g.last?.via).toBe('snake');
    expect(g.bites[1]).toBe(1);
  });

  it('a 6 gives another roll, but three 6s end the turn', () => {
    let g = newSnakesGame('g', 'classic', seats(2));
    g = rollSnakes(g, 6);
    expect(g.turn).toBe(0);
    expect(g.note).toContain('roll again');
    g = rollSnakes(g, 6);
    expect(g.turn).toBe(0);
    const before = g.tokens[0][0];
    g = rollSnakes(g, 6);
    expect(g.turn).toBe(1);
    expect(g.tokens[0][0]).toBe(before);
  });

  it('classic needs the exact number to finish; quick does not', () => {
    let g = at(newSnakesGame('g', 'classic', seats(2)), 0, 97);
    g = rollSnakes(g, 5);
    expect(g.tokens[0]).toEqual([97]);
    expect(g.note).toContain('needs exactly 3');
    g = rollSnakes(at(g, 0, 97), 1); // seat 1's turn now, so roll for them first
    g = rollSnakes(g, 3);
    expect(g.phase).toBe('over');
    expect(g.winner).toBe(0);

    let q = at(newSnakesGame('g', 'quick', seats(2)), 0, 97);
    q = rollSnakes(q, 5);
    expect(q.tokens[0]).toEqual([GOAL]);
    expect(q.winner).toBe(0);
    expect(rollSnakes(q, 3)).toBe(q); // nothing happens once it's over
  });

  it('standings put the winner first, then whoever is furthest up', () => {
    const g: SnakesGame = { ...newSnakesGame('g', 'classic', seats(3)), tokens: [[40], [100], [62]], winner: 1, phase: 'over' };
    expect(snakesStandings(g)).toEqual([1, 2, 0]);
  });

  it('the board snakes back and forth from the bottom left', () => {
    expect(squareCell(1)).toEqual({ col: 0, row: 9 });
    expect(squareCell(10)).toEqual({ col: 9, row: 9 });
    expect(squareCell(11)).toEqual({ col: 9, row: 8 });
    expect(squareCell(100)).toEqual({ col: 0, row: 0 });
  });

  it('boards make sense: ladders go up, snakes go down, nothing starts on another or on 100', () => {
    for (const b of Object.values(SNAKES_BOARDS)) {
      const starts = [...Object.keys(b.ladders), ...Object.keys(b.snakes)].map(Number);
      expect(new Set(starts).size).toBe(starts.length);
      for (const [f, t] of Object.entries(b.ladders)) {
        expect(t).toBeGreaterThan(Number(f));
        expect(starts).not.toContain(t);
      }
      for (const [h, t] of Object.entries(b.snakes)) {
        expect(t).toBeLessThan(Number(h));
        expect(starts).not.toContain(t);
      }
      expect(starts).not.toContain(GOAL);
    }
  });

  it('a whole game always finishes', () => {
    for (let n = 0; n < 50; n++) {
      let g = newSnakesGame('g', n % 2 ? 'quick' : 'classic', seats(4));
      for (let i = 0; i < 5000 && g.phase !== 'over'; i++) g = rollSnakes(g, 1 + Math.floor(Math.random() * 6));
      expect(g.phase).toBe('over');
      expect(g.tokens[g.winner!][0]).toBe(GOAL);
    }
  });

  it('computer players wait for the move to finish showing before rolling', () => {
    const g = rollSnakes(newSnakesGame('g', 'classic', seats(2)), 4);
    expect(moveMs(g.last)).toBeGreaterThan(4 * 170);
    expect(SNAKES_RULES.rollDelay!(g)).toBeGreaterThan(moveMs(g.last));
  });
});

const tables: LudoTable<SnakesGame>[] = [];
afterEach(() => tables.splice(0).forEach((t) => t.destroy()));

describe('Snakes & Ladders table', () => {
  it('plays a whole game against the computer', async () => {
    const be = new LocalBackend(new MemoryKV(), new MemoryKV(), `snl-${Math.random()}`);
    const me = await be.createProfile({ name: 'Solo', avatar: DEFAULT_AVATAR, interests: [] });
    const t = new LudoTable<SnakesGame>({ code: 'CPUSNL', me, rules: SNAKES_RULES, channel: new OfflineChannel(), solo: true, seats: 2, mode: 'quick' });
    tables.push(t);
    await t.start();
    const g0 = t.getSnapshot().game!;
    expect(g0.tokens).toEqual([[0], [0]]);
    expect(g0.climbs).toEqual([0, 0]);
    // Roll on my turns; the computer rolls on its own.
    const end = Date.now() + 15000;
    t.roll();
    await new Promise((r) => setTimeout(r, 30));
    const g1 = t.getSnapshot().game!;
    expect(g1.rollN).toBeGreaterThanOrEqual(1);
    expect(g1.tokens[0][0]).toBeGreaterThan(0);
    while (Date.now() < end && t.getSnapshot().game!.turn === 1) await new Promise((r) => setTimeout(r, 50));
    expect(t.getSnapshot().game!.turn === 0 || t.getSnapshot().game!.phase === 'over').toBe(true);
  }, 20000);
});
