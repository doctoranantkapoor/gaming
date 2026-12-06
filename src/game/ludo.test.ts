import { describe, expect, it } from 'vitest';
import { DEFAULT_AVATAR } from './avatar';
import {
  HOME,
  HOME_PATHS,
  SAFE,
  START_INDEX,
  TRACK_CELLS,
  absIndex,
  botPick,
  cellCenter,
  colorsFor,
  moveToken,
  newLudoGame,
  rollDice,
  standings,
  type LudoGame,
  type LudoSeat,
} from './ludo';

const seat = (i: number, color: number): LudoSeat => ({ pid: `p${i}`, userId: null, name: `P${i}`, avatar: DEFAULT_AVATAR, color, bot: false });
const game = (n = 2, mode: 'classic' | 'quick' = 'classic') => newLudoGame('g', mode, colorsFor(n).map((c, i) => seat(i, c)));

describe('ludo board', () => {
  it('has 52 unique track squares that step one square at a time', () => {
    expect(TRACK_CELLS).toHaveLength(52);
    expect(new Set(TRACK_CELLS.map((c) => c.join(','))).size).toBe(52);
    for (let i = 0; i < 52; i++) {
      const [ax, ay] = TRACK_CELLS[i];
      const [bx, by] = TRACK_CELLS[(i + 1) % 52];
      expect(Math.abs(ax - bx) + Math.abs(ay - by)).toBeLessThanOrEqual(2);
      expect(Math.max(Math.abs(ax - bx), Math.abs(ay - by))).toBe(1);
    }
  });
  it('each colour turns into its home path next to its last track square', () => {
    for (let c = 0; c < 4; c++) {
      const [lx, ly] = TRACK_CELLS[absIndex(c, 50)];
      const [hx, hy] = HOME_PATHS[c][0];
      expect(Math.abs(lx - hx) + Math.abs(ly - hy)).toBe(1);
    }
  });
  it('start squares are safe and match each colour', () => {
    for (let c = 0; c < 4; c++) {
      expect(absIndex(c, 0)).toBe(START_INDEX[c]);
      expect(SAFE.has(absIndex(c, 0))).toBe(true);
    }
    expect(cellCenter(0, HOME, 0)).toEqual(cellCenter(0, HOME, 3));
  });
});

describe('ludo rules', () => {
  it('needs a 6 to leave the yard', () => {
    let g = rollDice(game(), 3);
    expect(g.phase).toBe('roll');
    expect(g.turn).toBe(1);
    g = rollDice(g, 6);
    expect(g.phase).toBe('move');
    expect(g.movable).toEqual([0, 1, 2, 3]);
    g = moveToken(g, 2);
    expect(g.tokens[1][2]).toBe(0);
    expect(g.turn).toBe(1); // a 6 gives another turn
    expect(g.phase).toBe('roll');
  });

  it('three 6s in a row ends the turn', () => {
    let g = game();
    g = moveToken(rollDice(g, 6), 0);
    g = moveToken(rollDice(g, 6), 0);
    g = rollDice(g, 6);
    expect(g.turn).toBe(1);
    expect(g.tokens[0][0]).toBe(6);
  });

  it('captures on normal squares and gives another turn', () => {
    let g: LudoGame = game(2);
    // Red token at its square 10; yellow token placed on the same track square.
    g.tokens[0][0] = 7;
    const sq = absIndex(0, 10);
    g.tokens[1][0] = (sq - START_INDEX[2] + 52) % 52;
    expect(absIndex(2, g.tokens[1][0])).toBe(sq);
    g = moveToken(rollDice(g, 3), 0);
    expect(g.tokens[0][0]).toBe(10);
    expect(g.tokens[1][0]).toBe(-1);
    expect(g.captures[0]).toBe(1);
    expect(g.turn).toBe(0);
    expect(g.note).toMatch(/captured/);
  });

  it('cannot capture on a safe square', () => {
    let g: LudoGame = game(2);
    g.tokens[0][0] = 5; // red moves 3 to its square 8 (a star)
    const sq = absIndex(0, 8);
    expect(SAFE.has(sq)).toBe(true);
    g.tokens[1][0] = (sq - START_INDEX[2] + 52) % 52;
    g = moveToken(rollDice(g, 3), 0);
    expect(g.tokens[1][0]).not.toBe(-1);
    expect(g.turn).toBe(1);
  });

  it('needs the exact roll to get home, and all tokens home wins', () => {
    let g = game(2, 'quick');
    g.tokens[0] = [HOME, 53];
    g = rollDice(g, 5);
    expect(g.phase).toBe('roll'); // 53 + 5 > 56: no move
    expect(g.turn).toBe(1);
    g = rollDice(g, 1);
    g = moveToken(g, g.movable[0]);
    g = rollDice(g, 3);
    expect(g.movable).toEqual([1]);
    g = moveToken(g, 1);
    expect(g.phase).toBe('over');
    expect(g.winner).toBe(0);
    expect(standings(g)[0]).toBe(0);
  });

  it('quick mode starts with 2 tokens out', () => {
    const g = game(4, 'quick');
    expect(g.tokens).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
    expect(g.seats.map((s) => s.color)).toEqual([0, 1, 2, 3]);
  });
});

describe('ludo computer player', () => {
  it('prefers a capture', () => {
    let g: LudoGame = game(2);
    g.tokens[0] = [20, 2, -1, -1];
    const target = absIndex(0, 4);
    g.tokens[1][0] = (target - START_INDEX[2] + 52) % 52;
    g = rollDice(g, 2);
    expect(botPick(g, () => 0)).toBe(1);
  });
  it('brings a token out on a 6 when nothing better', () => {
    let g: LudoGame = game(2);
    g.tokens[0] = [30, -1, -1, -1];
    g = rollDice(g, 6);
    expect(botPick(g, () => 0)).toBe(1);
  });
  it('a full bot game finishes', () => {
    let g = game(4);
    let rolls = 0;
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    while (g.phase !== 'over' && rolls < 5000) {
      g = rollDice(g, 1 + Math.floor(rand() * 6));
      rolls++;
      if (g.phase === 'move') g = moveToken(g, botPick(g, rand));
    }
    expect(g.phase).toBe('over');
    expect(g.winner).not.toBeNull();
    expect(g.tokens[g.winner!].every((p) => p === HOME)).toBe(true);
  });
});
