/**
 * Reversi: place a disc so it traps the other colour in a straight line — the trapped discs flip.
 * No move? You pass. Most discs when nobody can move wins. Dark (player 0) moves first.
 */
import type { SportDef } from '../sports/core';
import { circle, label } from '../sports/core';
import { grid, pickBest, runBoard, type Level } from './board';

export const N = 8;
export type RState = { b: (0 | 1 | null)[]; turn: 0 | 1; passed: boolean; flipped: number[] };

const D8 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function flipsFor(b: RState['b'], i: number, me: 0 | 1): number[] {
  if (b[i] != null) return [];
  const c0 = i % N;
  const r0 = Math.floor(i / N);
  const out: number[] = [];
  for (const [dx, dy] of D8) {
    const line: number[] = [];
    let c = c0 + dx;
    let r = r0 + dy;
    while (c >= 0 && c < N && r >= 0 && r < N && b[r * N + c] === 1 - me) {
      line.push(r * N + c);
      c += dx;
      r += dy;
    }
    if (line.length && c >= 0 && c < N && r >= 0 && r < N && b[r * N + c] === me) out.push(...line);
  }
  return out;
}

export function legalMoves(b: RState['b'], me: 0 | 1): number[] {
  const out: number[] = [];
  for (let i = 0; i < N * N; i++) if (b[i] == null && flipsFor(b, i, me).length) out.push(i);
  return out;
}

export function reversiInit(): RState {
  const b: RState['b'] = Array(N * N).fill(null);
  b[27] = 1;
  b[36] = 1;
  b[28] = 0;
  b[35] = 0;
  return { b, turn: 0, passed: false, flipped: [] };
}

export function reversiApply(s: RState, i: number): RState {
  const fl = flipsFor(s.b, i, s.turn);
  const b = s.b.slice();
  b[i] = s.turn;
  for (const f of fl) b[f] = s.turn;
  const other = (1 - s.turn) as 0 | 1;
  if (legalMoves(b, other).length) return { b, turn: other, passed: false, flipped: fl };
  // The other side can't move: same player goes again (if they can).
  return { b, turn: s.turn, passed: legalMoves(b, s.turn).length > 0, flipped: fl };
}

export const count = (b: RState['b'], me: 0 | 1) => b.filter((x) => x === me).length;
export const reversiOver = (s: RState) => !legalMoves(s.b, 0).length && !legalMoves(s.b, 1).length;

/** Corners are gold, squares next to corners are risky. */
const W8 = [
  100, -20, 10, 5, 5, 10, -20, 100, -20, -50, -2, -2, -2, -2, -50, -20, 10, -2, 1, 1, 1, 1, -2, 10, 5, -2, 1, 0, 0, 1, -2, 5, 5, -2, 1, 0, 0, 1, -2, 5, 10, -2, 1, 1, 1, 1, -2, 10, -20, -50, -2,
  -2, -2, -2, -50, -20, 100, -20, 10, 5, 5, 10, -20, 100,
];

function evalFor(b: RState['b'], me: 0 | 1): number {
  let v = 0;
  for (let i = 0; i < 64; i++) if (b[i] === me) v += W8[i];
  else if (b[i] != null) v -= W8[i];
  const mob = legalMoves(b, me).length - legalMoves(b, (1 - me) as 0 | 1).length;
  const empty = b.filter((x) => x == null).length;
  if (empty < 12) v += (count(b, me) - count(b, (1 - me) as 0 | 1)) * 6;
  return v + mob * 5;
}

function search(s: RState, me: 0 | 1, depth: number, alpha: number, beta: number): number {
  if (reversiOver(s)) {
    const d = count(s.b, me) - count(s.b, (1 - me) as 0 | 1);
    return d > 0 ? 10000 + d : d < 0 ? -10000 + d : 0;
  }
  if (depth === 0) return evalFor(s.b, me);
  const moves = legalMoves(s.b, s.turn);
  const maxi = s.turn === me;
  let best = maxi ? -Infinity : Infinity;
  for (const m of moves) {
    const v = search(reversiApply(s, m), me, depth - 1, alpha, beta);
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

export function reversiBot(s: RState, level: Level): number {
  const moves = legalMoves(s.b, s.turn);
  if (level === 'easy') return pickBest(moves.map((m) => ({ m, v: flipsFor(s.b, m, s.turn).length + W8[m] * 0.05 + Math.random() * 4 })), 1);
  const empty = s.b.filter((x) => x == null).length;
  const depth = empty <= 10 ? 7 : 4;
  return pickBest(moves.map((m) => ({ m, v: search(reversiApply(s, m), s.turn, depth - 1, -Infinity, Infinity) })));
}

export const reversi: SportDef = {
  id: 'reversi',
  name: 'Reversi',
  icon: '⚫',
  colors: ['#16a34a', '#052e16'],
  tagline: 'Trap and flip — most discs wins',
  how: [
    'Place a disc so it traps a line of the other colour between two of yours.',
    'Every trapped disc flips to your colour.',
    'No move? Your turn is skipped. Most discs at the end wins.',
    'Corners can never be flipped — grab them!',
  ],
  friend: true,
  aspect: 1,
  run: (ctx) =>
    runBoard<RState, number, null>(ctx, {
      init: reversiInit,
      turn: (s) => s.turn,
      apply: reversiApply,
      result: (s) => {
        if (!reversiOver(s)) return null;
        const a = count(s.b, 0);
        const z = count(s.b, 1);
        return { winner: a > z ? 0 : z > a ? 1 : null, scores: [a, z], line: `${a} – ${z} discs` };
      },
      bot: reversiBot,
      ui: () => null,
      tap: (s, u, x, y) => {
        const at = grid(360, 360, N, N, 10).at(x, y);
        if (!at) return { u };
        const i = at.r * N + at.c;
        return flipsFor(s.b, i, s.turn).length ? { u, move: i } : { u };
      },
      say: (_b, a) => (a.passed ? 'No move — turn skipped!' : null),
      sound: (_b, a) => (a.flipped.length >= 4 ? 'coin' : 'pop'),
      score: (s) => ({ scores: [String(count(s.b, 0)), String(count(s.b, 1))], marks: [['⚫'], ['⚪']] }),
      hint: 'Tap a glowing square',
      draw: (g, s, _u, v) => {
        const gr = grid(v.W, v.H, N, N, 10);
        g.fillStyle = '#052e16';
        g.fillRect(0, 0, v.W, v.H);
        g.fillStyle = '#15803d';
        g.fillRect(gr.x0, gr.y0, gr.cell * N, gr.cell * N);
        g.strokeStyle = '#052e16';
        g.lineWidth = 1.5;
        for (let i = 0; i <= N; i++) {
          g.beginPath();
          g.moveTo(gr.x0 + i * gr.cell, gr.y0);
          g.lineTo(gr.x0 + i * gr.cell, gr.y0 + N * gr.cell);
          g.moveTo(gr.x0, gr.y0 + i * gr.cell);
          g.lineTo(gr.x0 + N * gr.cell, gr.y0 + i * gr.cell);
          g.stroke();
        }
        for (const [c, r] of [
          [2, 2],
          [6, 2],
          [2, 6],
          [6, 6],
        ])
          circle(g, gr.x0 + c * gr.cell, gr.y0 + r * gr.cell, 3, '#052e16');
        const flipped = new Set(v.anim < 1 ? s.flipped : []);
        s.b.forEach((who, i) => {
          if (who == null) return;
          const x = gr.cx(i % N);
          const y = gr.cy(Math.floor(i / N));
          const R = gr.cell * 0.4;
          let sx = 1;
          let col = who;
          if (flipped.has(i)) {
            sx = Math.abs(Math.cos(v.anim * Math.PI));
            if (v.anim < 0.5) col = (1 - who) as 0 | 1;
          }
          if (i === v.last) sx = Math.min(1, 0.3 + v.anim);
          g.save();
          g.translate(x, y);
          g.scale(Math.max(0.08, sx), 1);
          circle(g, 1.5, 2.5, R, '#0007');
          circle(g, 0, 0, R, col === 0 ? '#111827' : '#f8fafc');
          circle(g, -R * 0.25, -R * 0.3, R * 0.35, col === 0 ? '#ffffff22' : '#ffffffaa');
          g.restore();
        });
        if (v.last != null) circle(g, gr.cx(v.last % N), gr.cy(Math.floor(v.last / N)), 3.5, '#ef4444');
        if (v.mine) {
          const a = 0.35 + 0.25 * Math.sin(v.clock * 5);
          for (const m of legalMoves(s.b, s.turn)) {
            g.globalAlpha = a;
            circle(g, gr.cx(m % N), gr.cy(Math.floor(m / N)), gr.cell * 0.15, s.turn === 0 ? '#111827' : '#f8fafc');
            g.globalAlpha = 1;
          }
        }
        if (!legalMoves(s.b, s.turn).length) label(g, 'Game over', v.W / 2, v.H / 2, 24);
      },
    }),
};
