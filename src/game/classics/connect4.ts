/**
 * Four in a Row: drop discs into a 7 × 6 frame; four in a line (any direction) wins.
 * The computer looks ahead with alpha-beta search (deeper on Hard).
 */
import type { SportDef } from '../sports/core';
import { circle, label, rrect } from '../sports/core';
import { runBoard, type Level } from './board';

export const COLS = 7;
export const ROWS = 6;
export type C4 = { b: (0 | 1 | null)[]; turn: 0 | 1; moves: number; win: number[] | null };

const idx = (c: number, r: number) => r * COLS + c;

export function dropRow(b: C4['b'], c: number): number {
  for (let r = ROWS - 1; r >= 0; r--) if (b[idx(c, r)] == null) return r;
  return -1;
}

const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/** The four (or more) cells in a row through (c, r), if any. */
export function fourAt(b: C4['b'], c: number, r: number): number[] | null {
  const me = b[idx(c, r)];
  if (me == null) return null;
  for (const [dx, dy] of DIRS) {
    const cells = [idx(c, r)];
    for (const s of [1, -1]) {
      let x = c + dx * s;
      let y = r + dy * s;
      while (x >= 0 && x < COLS && y >= 0 && y < ROWS && b[idx(x, y)] === me) {
        cells.push(idx(x, y));
        x += dx * s;
        y += dy * s;
      }
    }
    if (cells.length >= 4) return cells;
  }
  return null;
}

export function c4Apply(s: C4, c: number): C4 {
  const r = dropRow(s.b, c);
  if (r < 0) return s;
  const b = s.b.slice();
  b[idx(c, r)] = s.turn;
  return { b, turn: (1 - s.turn) as 0 | 1, moves: s.moves + 1, win: fourAt(b, c, r) };
}

/** Score every window of four for `me` (positive is good). */
function evaluate(b: C4['b'], me: 0 | 1): number {
  let v = 0;
  for (let r = 0; r < ROWS; r++) if (b[idx(3, r)] === me) v += 3;
  else if (b[idx(3, r)] === 1 - me) v -= 3;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      for (const [dx, dy] of DIRS) {
        const ec = c + dx * 3;
        const er = r + dy * 3;
        if (ec < 0 || ec >= COLS || er < 0 || er >= ROWS) continue;
        let mine = 0;
        let theirs = 0;
        for (let k = 0; k < 4; k++) {
          const x = b[idx(c + dx * k, r + dy * k)];
          if (x === me) mine++;
          else if (x != null) theirs++;
        }
        if (mine && theirs) continue;
        if (mine === 3) v += 6;
        else if (mine === 2) v += 2;
        if (theirs === 3) v -= 8;
        else if (theirs === 2) v -= 2;
      }
  return v;
}

const ORDER = [3, 2, 4, 1, 5, 0, 6];

function search(b: C4['b'], me: 0 | 1, depth: number, alpha: number, beta: number): number {
  if (depth === 0) return evaluate(b, me);
  let any = false;
  for (const c of ORDER) {
    const r = dropRow(b, c);
    if (r < 0) continue;
    any = true;
    b[idx(c, r)] = me;
    const v = fourAt(b, c, r) ? 10000 + depth : -search(b, (1 - me) as 0 | 1, depth - 1, -beta, -alpha);
    b[idx(c, r)] = null;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return any ? alpha : 0;
}

export function c4Bot(s: C4, level: Level): number {
  const b = s.b.slice();
  const me = s.turn;
  const legal = ORDER.filter((c) => dropRow(b, c) >= 0);
  const depth = level === 'hard' ? 7 : 2;
  const scored = legal.map((c) => {
    const r = dropRow(b, c);
    b[idx(c, r)] = me;
    const v = fourAt(b, c, r) ? 100000 : -search(b, (1 - me) as 0 | 1, depth - 1, -Infinity, Infinity);
    b[idx(c, r)] = null;
    return { c, v: v + (level === 'easy' ? Math.random() * 14 : Math.random() * 0.5) };
  });
  scored.sort((a, z) => z.v - a.v);
  // Easy sometimes misses the best move (but still takes a win).
  if (level === 'easy' && scored[0].v < 50000 && Math.random() < 0.3 && scored.length > 1) return scored[1].c;
  return scored[0].c;
}

/** Board layout in logical units. */
function layout(W: number) {
  const cell = (W - 24) / COLS;
  return { cell, x0: 12, y0: 46 };
}

export const connect4: SportDef = {
  id: 'connect4',
  name: 'Four in a Row',
  icon: '🔴',
  colors: ['#facc15', '#1d4ed8'],
  tagline: 'Drop discs, line up four',
  how: ['Tap a column to drop your disc. It falls to the lowest empty space.', 'Line up four of your colour — across, up and down, or slanted.', 'Block the other player before they get four!'],
  friend: true,
  aspect: 1.02,
  run: (ctx) =>
    runBoard<C4, number, null>(ctx, {
      init: () => ({ b: Array(COLS * ROWS).fill(null), turn: 0, moves: 0, win: null }),
      turn: (s) => s.turn,
      apply: c4Apply,
      result: (s) =>
        s.win
          ? { winner: (1 - s.turn) as 0 | 1, scores: s.turn === 1 ? [1, 0] : [0, 1], line: `Four in a row in ${Math.ceil(s.moves / 2)} moves` }
          : s.moves >= COLS * ROWS
            ? { winner: null, scores: [0, 0], line: 'The board is full' }
            : null,
      bot: c4Bot,
      ui: () => null,
      tap: (s, u, x) => {
        const L = layout(360);
        const c = Math.floor((x - L.x0) / L.cell);
        return c >= 0 && c < COLS && dropRow(s.b, c) >= 0 ? { u, move: c } : { u };
      },
      sound: () => 'pop',
      score: () => ({ scores: ['🔴', '🟡'] }),
      hint: 'Tap a column to drop your disc',
      draw: (g, s, _u, v) => {
        const L = layout(v.W);
        g.fillStyle = '#0b1530';
        g.fillRect(0, 0, v.W, v.H);
        const COL = ['#ef4444', '#facc15'];
        // Next-disc preview.
        if (v.mine) {
          const side = s.turn;
          const pulse = 0.6 + 0.4 * Math.sin(v.clock * 5);
          g.globalAlpha = pulse;
          for (let c = 0; c < COLS; c++) if (dropRow(s.b, c) >= 0) circle(g, L.x0 + (c + 0.5) * L.cell, 22, 5, COL[side]);
          g.globalAlpha = 1;
        } else label(g, '…', v.W / 2, 22, 16, '#94a3b8');
        // Discs (drawn under the frame).
        const lastR = v.last != null ? s.b.findIndex((_x, i) => i % COLS === v.last && s.b[i] != null) : -1;
        for (let i = 0; i < s.b.length; i++) {
          const who = s.b[i];
          if (who == null) continue;
          const c = i % COLS;
          const r = Math.floor(i / COLS);
          let y = L.y0 + (r + 0.5) * L.cell;
          if (i === lastR) y = 22 + (y - 22) * Math.min(1, v.anim * v.anim * 1.1);
          circle(g, L.x0 + (c + 0.5) * L.cell, y, L.cell * 0.4, COL[who]);
          circle(g, L.x0 + (c + 0.5) * L.cell, y, L.cell * 0.26, who === 0 ? '#dc2626' : '#eab308');
        }
        // Frame with holes.
        g.save();
        rrect(g, L.x0 - 6, L.y0 - 6, L.cell * COLS + 12, L.cell * ROWS + 12, 14);
        for (let r = 0; r < ROWS; r++)
          for (let c = 0; c < COLS; c++) {
            g.moveTo(L.x0 + (c + 0.5) * L.cell + L.cell * 0.42, L.y0 + (r + 0.5) * L.cell);
            g.arc(L.x0 + (c + 0.5) * L.cell, L.y0 + (r + 0.5) * L.cell, L.cell * 0.42, 0, Math.PI * 2, true);
          }
        g.fillStyle = '#2563eb';
        g.fill('nonzero');
        g.restore();
        if (s.win) {
          g.strokeStyle = '#fff';
          g.lineWidth = 4;
          for (const i of s.win) {
            g.beginPath();
            g.arc(L.x0 + ((i % COLS) + 0.5) * L.cell, L.y0 + (Math.floor(i / COLS) + 0.5) * L.cell, L.cell * 0.36, 0, Math.PI * 2);
            g.stroke();
          }
        }
      },
    }),
};
