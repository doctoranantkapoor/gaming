/**
 * Block Puzzle: drop pieces on an 8×8 grid. Fill a whole row or column to clear it.
 * Clear lines move after move for a combo. The game ends when none of your 3 pieces fit.
 * Daily mode uses the same seed for everyone, so the pieces are the same for all players that day.
 */

export const SIZE = 8;
export const TRAY = 3;
export type Cells = [number, number][];

export const BLOCK_COLORS = ['#ff5d73', '#ffa53b', '#ffd23f', '#3ddc97', '#4cc9f0', '#7b6cff', '#f15bb5'];

function rotations(cells: Cells, n: number): Cells[] {
  const out: Cells[] = [];
  let c = cells;
  for (let i = 0; i < n; i++) {
    out.push(normalize(c));
    c = c.map(([x, y]) => [-y, x]);
  }
  return out;
}

function normalize(cells: Cells): Cells {
  const mx = Math.min(...cells.map((c) => c[0]));
  const my = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]) => [x - mx, y - my] as [number, number]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

const line = (n: number): Cells => Array.from({ length: n }, (_, i) => [i, 0]);
const rect = (w: number, h: number): Cells => Array.from({ length: w * h }, (_, i) => [i % w, Math.floor(i / w)]);

/** Every piece, with how often it comes up. */
export const SHAPES: { cells: Cells; weight: number }[] = [
  { cells: [[0, 0]], weight: 2 },
  ...rotations(line(2), 2).map((cells) => ({ cells, weight: 3 })),
  ...rotations(line(3), 2).map((cells) => ({ cells, weight: 3 })),
  ...rotations(line(4), 2).map((cells) => ({ cells, weight: 2 })),
  ...rotations(line(5), 2).map((cells) => ({ cells, weight: 1 })),
  { cells: rect(2, 2), weight: 4 },
  { cells: rect(3, 3), weight: 1 },
  ...rotations(rect(3, 2), 2).map((cells) => ({ cells, weight: 1 })),
  ...rotations([[0, 0], [1, 0], [0, 1]], 4).map((cells) => ({ cells, weight: 2 })), // small corner
  ...rotations([[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]], 4).map((cells) => ({ cells, weight: 1 })), // big corner
  ...rotations([[0, 0], [0, 1], [0, 2], [1, 2]], 4).map((cells) => ({ cells, weight: 1 })), // L
  ...rotations([[1, 0], [1, 1], [1, 2], [0, 2]], 4).map((cells) => ({ cells, weight: 1 })), // J
  ...rotations([[0, 0], [1, 0], [2, 0], [1, 1]], 4).map((cells) => ({ cells, weight: 1 })), // T
  ...rotations([[1, 0], [2, 0], [0, 1], [1, 1]], 2).map((cells) => ({ cells, weight: 1 })), // S
  ...rotations([[0, 0], [1, 0], [1, 1], [2, 1]], 2).map((cells) => ({ cells, weight: 1 })), // Z
];
const TOTAL_WEIGHT = SHAPES.reduce((n, s) => n + s.weight, 0);

export interface Piece {
  shape: number;
  color: number;
}

export interface BlockGame {
  seed: number;
  /** Random-number state, saved so a game can carry on after a refresh. */
  rng: number;
  /** SIZE*SIZE cells: -1 empty, otherwise a colour index. */
  grid: number[];
  tray: (Piece | null)[];
  score: number;
  /** Moves in a row that cleared a line. */
  combo: number;
  lines: number;
  moves: number;
  over: boolean;
}

export interface PlaceResult {
  game: BlockGame;
  rows: number[];
  cols: number[];
  gained: number;
  /** The board is completely empty after this move. */
  allClear: boolean;
}

/* ---------------- random numbers ---------------- */

function next(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) | 0;
  let r = Math.imul(t ^ (t >>> 15), 1 | t);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  return [((r ^ (r >>> 14)) >>> 0) / 4294967296, t];
}

/** Today's seed, the same for everyone (based on the date). */
export function dailySeed(d: Date): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

export function dailyId(d: Date): string {
  return `puzzle-${dailySeed(d)}`;
}

/** Day number since the puzzle started, for "Daily #12". */
export function dailyNumber(d: Date): number {
  return Math.max(1, Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 11, 6)) / 86400000) + 1);
}

/* ---------------- rules ---------------- */

export function cellsOf(p: Piece): Cells {
  return SHAPES[p.shape].cells;
}

export function sizeOf(cells: Cells): { w: number; h: number } {
  return { w: Math.max(...cells.map((c) => c[0])) + 1, h: Math.max(...cells.map((c) => c[1])) + 1 };
}

export function fits(grid: number[], cells: Cells, x: number, y: number): boolean {
  return cells.every(([dx, dy]) => {
    const cx = x + dx;
    const cy = y + dy;
    return cx >= 0 && cy >= 0 && cx < SIZE && cy < SIZE && grid[cy * SIZE + cx] < 0;
  });
}

export function fitsAnywhere(grid: number[], cells: Cells): boolean {
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (fits(grid, cells, x, y)) return true;
  return false;
}

function drawTray(g: BlockGame) {
  // Up to 3 tries to deal a set where at least one piece fits (deterministic for the same seed and board).
  for (let attempt = 0; attempt < 3; attempt++) {
    const tray: Piece[] = [];
    for (let i = 0; i < TRAY; i++) {
      let r: number;
      [r, g.rng] = next(g.rng);
      let pick = r * TOTAL_WEIGHT;
      let shape = 0;
      while (pick >= SHAPES[shape].weight) {
        pick -= SHAPES[shape].weight;
        shape++;
      }
      [r, g.rng] = next(g.rng);
      tray.push({ shape, color: Math.floor(r * BLOCK_COLORS.length) });
    }
    g.tray = tray;
    if (tray.some((p) => fitsAnywhere(g.grid, cellsOf(p)))) return;
  }
}

export function newBlockGame(seed: number): BlockGame {
  const g: BlockGame = { seed, rng: seed, grid: Array(SIZE * SIZE).fill(-1), tray: [], score: 0, combo: 0, lines: 0, moves: 0, over: false };
  drawTray(g);
  return g;
}

/** Rows and columns that would be full if this piece went here (for the preview glow). */
export function wouldClear(grid: number[], cells: Cells, x: number, y: number): { rows: number[]; cols: number[] } {
  const g = [...grid];
  cells.forEach(([dx, dy]) => (g[(y + dy) * SIZE + x + dx] = 0));
  return fullLines(g);
}

function fullLines(g: number[]): { rows: number[]; cols: number[] } {
  const rows: number[] = [];
  const cols: number[] = [];
  for (let i = 0; i < SIZE; i++) {
    let r = true;
    let c = true;
    for (let j = 0; j < SIZE; j++) {
      if (g[i * SIZE + j] < 0) r = false;
      if (g[j * SIZE + i] < 0) c = false;
    }
    if (r) rows.push(i);
    if (c) cols.push(i);
  }
  return { rows, cols };
}

/** Points for clearing n lines at once with this combo going. */
export function clearPoints(n: number, combo: number): number {
  if (!n) return 0;
  return 10 * n * n * Math.min(combo + 1, 8);
}

export const ALL_CLEAR_BONUS = 300;

export function placePiece(g0: BlockGame, slot: number, x: number, y: number): PlaceResult | null {
  const piece = g0.tray[slot];
  if (g0.over || !piece) return null;
  const cells = cellsOf(piece);
  if (!fits(g0.grid, cells, x, y)) return null;
  const g: BlockGame = { ...g0, grid: [...g0.grid], tray: [...g0.tray] };
  cells.forEach(([dx, dy]) => (g.grid[(y + dy) * SIZE + x + dx] = piece.color));
  g.tray[slot] = null;
  const { rows, cols } = fullLines(g.grid);
  const n = rows.length + cols.length;
  rows.forEach((r) => {
    for (let i = 0; i < SIZE; i++) g.grid[r * SIZE + i] = -1;
  });
  cols.forEach((c) => {
    for (let i = 0; i < SIZE; i++) g.grid[i * SIZE + c] = -1;
  });
  const combo = n ? g0.combo + 1 : 0;
  const allClear = n > 0 && g.grid.every((c) => c < 0);
  const gained = cells.length + clearPoints(n, g0.combo) + (allClear ? ALL_CLEAR_BONUS : 0);
  g.score += gained;
  g.combo = combo;
  g.lines += n;
  g.moves++;
  if (g.tray.every((p) => !p)) drawTray(g);
  g.over = !g.tray.some((p) => p && fitsAnywhere(g.grid, cellsOf(p)));
  return { game: g, rows, cols, gained, allClear };
}
