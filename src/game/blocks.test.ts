import { describe, expect, it } from 'vitest';
import { SHAPES, SIZE, cellsOf, clearPoints, dailySeed, fits, newBlockGame, placePiece, sizeOf, type BlockGame } from './blocks';

describe('block puzzle', () => {
  it('shapes are all different and start at 0,0', () => {
    const keys = SHAPES.map((s) => JSON.stringify(s.cells));
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of SHAPES) {
      expect(Math.min(...s.cells.map((c) => c[0]))).toBe(0);
      expect(Math.min(...s.cells.map((c) => c[1]))).toBe(0);
    }
  });

  it('the same seed deals the same pieces (fair daily challenge)', () => {
    const d = dailySeed(new Date(2026, 11, 6));
    expect(d).toBe(20261206);
    expect(newBlockGame(d).tray).toEqual(newBlockGame(d).tray);
    expect(newBlockGame(d).tray).not.toEqual(newBlockGame(d + 1).tray);
  });

  it('places pieces, clears a full row and scores a combo', () => {
    let g: BlockGame = newBlockGame(1);
    // Fill row 7 except the last cell, then drop a single block there.
    g = { ...g, grid: g.grid.map((_, i) => (i >= 7 * SIZE && i < 8 * SIZE - 1 ? 2 : -1)), tray: [{ shape: 0, color: 1 }, null, null], combo: 1 };
    const r = placePiece(g, 0, 7, 7)!;
    expect(r.rows).toEqual([7]);
    expect(r.allClear).toBe(true);
    expect(r.gained).toBe(1 + clearPoints(1, 1) + 300);
    expect(r.game.grid.every((c) => c < 0)).toBe(true);
    expect(r.game.combo).toBe(2);
    expect(r.game.tray.filter(Boolean)).toHaveLength(3); // new pieces dealt
  });

  it('will not place over other blocks or off the board', () => {
    const g = newBlockGame(5);
    const p = g.tray[0]!;
    const { w } = sizeOf(cellsOf(p));
    expect(placePiece(g, 0, SIZE - w + 1, 0)).toBeNull();
    const r = placePiece(g, 0, 0, 0)!;
    expect(fits(r.game.grid, cellsOf(p), 0, 0)).toBe(false);
    expect(placePiece(r.game, 0, 3, 3)).toBeNull(); // slot already used
  });

  it('a game ends when nothing fits', () => {
    let g = newBlockGame(9);
    let moves = 0;
    while (!g.over && moves < 500) {
      let done = false;
      for (let s = 0; s < 3 && !done; s++)
        for (let y = 0; y < SIZE && !done; y++)
          for (let x = 0; x < SIZE && !done; x++) {
            const r = placePiece(g, s, x, y);
            if (r) {
              g = r.game;
              done = true;
            }
          }
      moves++;
    }
    expect(g.over).toBe(true);
    expect(g.score).toBeGreaterThan(0);
  });
});
