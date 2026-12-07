/**
 * Checkers (English draughts): pieces move one step diagonally forward on dark squares.
 * Jump over an enemy piece to take it — taking is a must, and you keep jumping while you can.
 * Reach the far row to become a King (moves backwards too). Take or block every piece to win.
 *
 * Board: 64 squares, row 0 at the top. 1 / 2 = player 0's man / king (bottom, moving up),
 * −1 / −2 = player 1's man / king.
 */
import type { SportDef } from '../sports/core';
import { circle, label } from '../sports/core';
import { grid, pickBest, runBoard, type Level } from './board';

export type CMove = { path: number[]; caps: number[] };
export type CState = { b: number[]; turn: 0 | 1; quiet: number; moves: number };

const sideOf = (p: number): 0 | 1 | null => (p > 0 ? 0 : p < 0 ? 1 : null);
const rc = (i: number) => [Math.floor(i / 8), i % 8] as const;
const on = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
export const DRAW_PLIES = 80;

export function checkersInit(): CState {
  const b = Array(64).fill(0);
  for (let i = 0; i < 64; i++) {
    const [r, c] = rc(i);
    if ((r + c) % 2 === 1) {
      if (r < 3) b[i] = -1;
      else if (r > 4) b[i] = 1;
    }
  }
  return { b, turn: 0, quiet: 0, moves: 0 };
}

function dirs(p: number): [number, number][] {
  if (Math.abs(p) === 2)
    return [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ];
  return p > 0
    ? [
        [-1, -1],
        [-1, 1],
      ]
    : [
        [1, -1],
        [1, 1],
      ];
}

function jumps(b: number[], from: number, p: number, path: number[], caps: number[], out: CMove[]) {
  const [r, c] = rc(from);
  let more = false;
  for (const [dr, dc] of dirs(p)) {
    const mr = r + dr;
    const mc = c + dc;
    const lr = r + 2 * dr;
    const lc = c + 2 * dc;
    if (!on(lr, lc)) continue;
    const mid = mr * 8 + mc;
    const land = lr * 8 + lc;
    if (b[land] !== 0 || sideOf(b[mid]) == null || sideOf(b[mid]) === sideOf(p) || caps.includes(mid)) continue;
    more = true;
    const crowned = Math.abs(p) === 1 && (lr === 0 || lr === 7) && (p > 0 ? lr === 0 : lr === 7);
    const nb = b.slice();
    nb[from] = 0;
    nb[land] = p;
    if (crowned) out.push({ path: [...path, land], caps: [...caps, mid] });
    else jumps(nb, land, p, [...path, land], [...caps, mid], out);
  }
  if (!more && caps.length) out.push({ path, caps });
}

export function checkersMoves(b: number[], side: 0 | 1): CMove[] {
  const caps: CMove[] = [];
  const steps: CMove[] = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (sideOf(p) !== side) continue;
    jumps(b, i, p, [i], [], caps);
    if (caps.length) continue;
    const [r, c] = rc(i);
    for (const [dr, dc] of dirs(p)) {
      const nr = r + dr;
      const nc = c + dc;
      if (on(nr, nc) && b[nr * 8 + nc] === 0) steps.push({ path: [i, nr * 8 + nc], caps: [] });
    }
  }
  return caps.length ? caps : steps;
}

export function checkersApply(s: CState, m: CMove): CState {
  const b = s.b.slice();
  const from = m.path[0];
  const to = m.path[m.path.length - 1];
  let p = b[from];
  b[from] = 0;
  for (const c of m.caps) b[c] = 0;
  const row = Math.floor(to / 8);
  let crowned = false;
  if (p === 1 && row === 0) (p = 2), (crowned = true);
  if (p === -1 && row === 7) (p = -2), (crowned = true);
  b[to] = p;
  return { b, turn: (1 - s.turn) as 0 | 1, quiet: m.caps.length || crowned ? 0 : s.quiet + 1, moves: s.moves + 1 };
}

export const pieces = (b: number[], side: 0 | 1) => b.filter((p) => sideOf(p) === side).length;

function evaluate(b: number[], me: 0 | 1): number {
  let v = 0;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p) continue;
    const [r, c] = rc(i);
    let x = Math.abs(p) === 2 ? 165 : 100;
    if (Math.abs(p) === 1) x += (p > 0 ? 7 - r : r) * 3;
    if ((p === 1 && r === 7) || (p === -1 && r === 0)) x += 6;
    if (c === 0 || c === 7) x += 3;
    v += sideOf(p) === me ? x : -x;
  }
  return v;
}

function search(s: CState, me: 0 | 1, depth: number, alpha: number, beta: number): number {
  const moves = checkersMoves(s.b, s.turn);
  if (!moves.length) return s.turn === me ? -100000 - depth : 100000 + depth;
  if (s.quiet >= DRAW_PLIES) return 0;
  // Keep looking while there are captures, so we don't stop in the middle of a trade.
  if (depth <= 0 && !moves[0].caps.length) return evaluate(s.b, me);
  if (depth < -6) return evaluate(s.b, me);
  const maxi = s.turn === me;
  let best = maxi ? -Infinity : Infinity;
  for (const m of moves) {
    const v = search(checkersApply(s, m), me, depth - 1, alpha, beta);
    if (maxi) {
      best = Math.max(best, v);
      alpha = Math.max(alpha, v);
    } else {
      best = Math.min(best, v);
      beta = Math.min(beta, v);
    }
    if (alpha >= beta) break;
  }
  return best;
}

export function checkersBot(s: CState, level: Level): CMove {
  const moves = checkersMoves(s.b, s.turn);
  const depth = level === 'hard' ? 6 : 2;
  return pickBest(
    moves.map((m) => ({ m, v: search(checkersApply(s, m), s.turn, depth - 1, -Infinity, Infinity) + (level === 'easy' ? Math.random() * 40 : Math.random()) })),
  );
}

export type CUI = { path: number[] };

export function checkersResult(s: CState) {
  const moves = checkersMoves(s.b, s.turn);
  const a = 12 - pieces(s.b, 1);
  const z = 12 - pieces(s.b, 0);
  if (!moves.length) {
    const winner = (1 - s.turn) as 0 | 1;
    return { winner, scores: [a, z] as [number, number], line: pieces(s.b, s.turn) ? 'No moves left — blocked!' : 'Every piece taken' };
  }
  if (s.quiet >= DRAW_PLIES) return { winner: null, scores: [a, z] as [number, number], line: '40 moves with no capture' };
  return null;
}

export const checkers: SportDef = {
  id: 'checkers',
  name: 'Checkers',
  icon: '🔘',
  colors: ['#dc2626', '#1f2937'],
  tagline: 'Jump, capture, crown a King',
  how: [
    'Tap one of your pieces, then tap where it goes. Pieces move one step diagonally forward.',
    'Jump over an enemy piece to take it. If you can take, you must!',
    'Keep jumping in one turn while you can.',
    'Reach the far side to become a King 👑 — Kings move backwards too.',
    'Take or block all the other pieces to win.',
  ],
  friend: true,
  aspect: 1,
  run: (ctx) =>
    runBoard<CState, CMove, CUI>(ctx, {
      init: checkersInit,
      turn: (s) => s.turn,
      apply: checkersApply,
      result: checkersResult,
      bot: checkersBot,
      ui: () => ({ path: [] }),
      tap: (s, u, x, y) => {
        const at = grid(360, 360, 8, 8, 8).at(x, y);
        if (!at) return { u: { path: [] } };
        const i = at.r * 8 + at.c;
        const moves = checkersMoves(s.b, s.turn);
        // Pick (or switch to) one of your pieces.
        if (sideOf(s.b[i]) === s.turn && moves.some((m) => m.path[0] === i)) return { u: { path: [i] } };
        if (!u.path.length) return { u };
        const fits = moves.filter((m) => u.path.every((p, k) => m.path[k] === p));
        // Next landing square of a multi-jump, or the final square.
        const step = fits.filter((m) => m.path[u.path.length] === i);
        const full = step.find((m) => m.path.length === u.path.length + 1);
        if (full) return { u: { path: [] }, move: full };
        if (step.length) return { u: { path: [...u.path, i] } };
        const end = fits.find((m) => m.path[m.path.length - 1] === i);
        if (end) return { u: { path: [] }, move: end };
        return { u };
      },
      say: (b, a, m) => {
        const to = m.path[m.path.length - 1];
        if (Math.abs(a.b[to]) === 2 && Math.abs(b.b[m.path[0]]) === 1) return 'Crowned a King! 👑';
        if (m.caps.length > 1) return `Multi-jump! ${m.caps.length} pieces taken`;
        return null;
      },
      sound: (_b, _a, m) => (m.caps.length ? 'capture' : 'tick'),
      score: (s) => ({ scores: [String(pieces(s.b, 0)), String(pieces(s.b, 1))], marks: [['🔴'], ['⚪']] }),
      hint: 'Tap a piece, then where it goes',
      draw: (g, s, u, v) => {
        const gr = grid(v.W, v.H, 8, 8, 8);
        g.fillStyle = '#1c1917';
        g.fillRect(0, 0, v.W, v.H);
        for (let i = 0; i < 64; i++) {
          const [r, c] = rc(i);
          g.fillStyle = (r + c) % 2 ? '#7c4a2a' : '#f1dfc0';
          g.fillRect(gr.x0 + c * gr.cell, gr.y0 + r * gr.cell, gr.cell + 0.5, gr.cell + 0.5);
        }
        const moves = v.mine ? checkersMoves(s.b, s.turn) : [];
        if (v.last) {
          g.fillStyle = '#fde04755';
          for (const p of [v.last.path[0], v.last.path[v.last.path.length - 1]]) g.fillRect(gr.x0 + (p % 8) * gr.cell, gr.y0 + Math.floor(p / 8) * gr.cell, gr.cell, gr.cell);
        }
        // Pieces that can move glow; the picked piece's targets show dots.
        const movable = new Set(moves.map((m) => m.path[0]));
        const targets = new Set<number>();
        if (u.path.length) for (const m of moves) if (u.path.every((p, k) => m.path[k] === p) && m.path.length > u.path.length) targets.add(m.path[u.path.length]);
        for (let i = 0; i < 64; i++) {
          const p = s.b[i];
          if (!p) continue;
          let x = gr.cx(i % 8);
          let y = gr.cy(Math.floor(i / 8));
          if (v.last && i === v.last.path[v.last.path.length - 1] && v.anim < 1) {
            const f = v.last.path[0];
            x = gr.cx(f % 8) + (x - gr.cx(f % 8)) * v.anim;
            y = gr.cy(Math.floor(f / 8)) + (y - gr.cy(Math.floor(f / 8))) * v.anim;
          }
          const R = gr.cell * 0.38;
          const picked = u.path[0] === i;
          if (picked || (movable.has(i) && !u.path.length)) circle(g, x, y, R + 4, picked ? '#facc15' : `rgba(250,204,21,${0.3 + 0.2 * Math.sin(v.clock * 5)})`);
          circle(g, x + 1.5, y + 2.5, R, '#0008');
          circle(g, x, y, R, p > 0 ? '#dc2626' : '#f5f5f4');
          circle(g, x, y, R * 0.7, p > 0 ? '#b91c1c' : '#d6d3d1');
          if (Math.abs(p) === 2) label(g, '👑', x, y + 1, R * 1.05);
        }
        if (v.anim < 1 && v.last)
          for (const c of v.last.caps) {
            g.globalAlpha = 1 - v.anim;
            circle(g, gr.cx(c % 8), gr.cy(Math.floor(c / 8)), gr.cell * 0.38, '#fde047');
            g.globalAlpha = 1;
          }
        for (const t of targets) circle(g, gr.cx(t % 8), gr.cy(Math.floor(t / 8)), gr.cell * 0.16, '#22c55e');
      },
    }),
};
