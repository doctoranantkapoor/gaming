/**
 * Tic-Tac-Toe: best of 5 games. The starter swaps every game. Hard plays (almost) perfectly.
 */
import type { SportDef } from '../sports/core';
import { label, rrect } from '../sports/core';
import { grid, pickBest, runBoard, type Level } from './board';

export type Cell = 0 | 1 | null;
export interface TState {
  b: Cell[];
  turn: 0 | 1;
  game: number;
  wins: [number, number];
  marks: [string[], string[]];
  /** The finished game's winning line (shown before the next game). */
  line: number[] | null;
  over: boolean;
}

export const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];
export const GAMES = 5;

export function winLine(b: Cell[]): number[] | null {
  for (const l of LINES) if (b[l[0]] != null && b[l[0]] === b[l[1]] && b[l[1]] === b[l[2]]) return l;
  return null;
}

/** Perfect play value for the side to move: +1 win, 0 draw, −1 loss (sooner is better). */
function negamax(b: Cell[], me: 0 | 1, depth = 0): number {
  const w = winLine(b);
  if (w) return -(10 - depth);
  if (b.every((c) => c != null)) return 0;
  let best = -99;
  for (let i = 0; i < 9; i++) {
    if (b[i] != null) continue;
    b[i] = me;
    best = Math.max(best, -negamax(b, (1 - me) as 0 | 1, depth + 1));
    b[i] = null;
    if (best === 10 - depth - 1) break;
  }
  return best;
}

export function tttBot(b: Cell[], me: 0 | 1, level: Level): number {
  const free = b.map((c, i) => (c == null ? i : -1)).filter((i) => i >= 0);
  if (level === 'easy' && Math.random() < 0.45) return free[Math.floor(Math.random() * free.length)];
  if (level === 'hard' && Math.random() < 0.08 && free.length > 4) return free[Math.floor(Math.random() * free.length)];
  const scored = free.map((m) => {
    const c = b.slice();
    c[m] = me;
    return { m, v: -negamax(c, (1 - me) as 0 | 1, 1) };
  });
  return pickBest(scored);
}

function place(s: TState, m: number): TState {
  const b = s.b.slice();
  b[m] = s.turn;
  const line = winLine(b);
  const full = b.every((c) => c != null);
  if (!line && !full) return { ...s, b, turn: (1 - s.turn) as 0 | 1 };
  const wins: [number, number] = [...s.wins];
  const marks: [string[], string[]] = [[...s.marks[0]], [...s.marks[1]]];
  if (line) {
    wins[s.turn]++;
    marks[s.turn].push('✅');
    marks[1 - s.turn].push('❌');
  } else {
    marks[0].push('➖');
    marks[1].push('➖');
  }
  const left = GAMES - s.game;
  const over = wins[0] > wins[1] + left || wins[1] > wins[0] + left || s.game >= GAMES;
  return { ...s, b, wins, marks, line, over };
}

export const tictactoe: SportDef = {
  id: 'tictactoe',
  name: 'Tic-Tac-Toe',
  icon: '❌',
  colors: ['#ec4899', '#312e81'],
  tagline: 'Three in a row, best of 5',
  how: ['Tap a square to place your mark.', 'Get three in a row — across, down or corner to corner.', 'Best of 5 games. The first player swaps every game.'],
  friend: true,
  aspect: 1,
  run: (ctx) =>
    runBoard<TState, number, null>(ctx, {
      init: () => ({ b: Array(9).fill(null), turn: 0, game: 1, wins: [0, 0], marks: [[], []], line: null, over: false }),
      turn: (s) => s.turn,
      apply: place,
      result: (s) =>
        s.over
          ? {
              winner: s.wins[0] > s.wins[1] ? 0 : s.wins[1] > s.wins[0] ? 1 : null,
              scores: s.wins,
              line: `${s.wins[0]} – ${s.wins[1]} in games`,
            }
          : null,
      settle: (s) =>
        s.line || s.b.every((c) => c != null)
          ? { wait: 1.3, s: { ...s, b: Array(9).fill(null), line: null, game: s.game + 1, turn: (s.game % 2) as 0 | 1 } }
          : null,
      bot: (s, level) => tttBot(s.b, s.turn, level),
      ui: () => null,
      tap: (s, u, x, y) => {
        const gr = grid(360, 360, 3, 3, 30);
        const at = gr.at(x, y);
        if (!at) return { u };
        const i = at.r * 3 + at.c;
        return s.b[i] == null && !s.line ? { u, move: i } : { u };
      },
      say: (_b, a) => (a.line ? (a.b[a.line[0]] === 0 ? '❌ wins this game' : '⭕ wins this game') : a.b.every((c) => c != null) ? 'This game is a draw' : null),
      sound: (_b, a) => (a.line ? 'coin' : 'pop'),
      score: (s) => ({ scores: [String(s.wins[0]), String(s.wins[1])], marks: s.marks }),
      hint: 'Tap a square to place your mark',
      draw: (g, s, _u, v) => {
        const gr = grid(v.W, v.H, 3, 3, 30);
        g.fillStyle = '#1e1b4b';
        g.fillRect(0, 0, v.W, v.H);
        const grad = g.createRadialGradient(v.W / 2, v.H / 2, 20, v.W / 2, v.H / 2, v.W * 0.7);
        grad.addColorStop(0, '#4c1d95');
        grad.addColorStop(1, '#1e1b4b');
        g.fillStyle = grad;
        g.fillRect(0, 0, v.W, v.H);
        label(g, `Game ${Math.min(s.game, GAMES)} of ${GAMES}`, v.W / 2, 16, 13, '#c4b5fd');
        g.strokeStyle = '#f0abfc';
        g.lineWidth = 6;
        g.lineCap = 'round';
        for (let i = 1; i < 3; i++) {
          g.beginPath();
          g.moveTo(gr.x0 + i * gr.cell, gr.y0 + 8);
          g.lineTo(gr.x0 + i * gr.cell, gr.y0 + 3 * gr.cell - 8);
          g.moveTo(gr.x0 + 8, gr.y0 + i * gr.cell);
          g.lineTo(gr.x0 + 3 * gr.cell - 8, gr.y0 + i * gr.cell);
          g.stroke();
        }
        s.b.forEach((c, i) => {
          if (c == null) return;
          const x = gr.cx(i % 3);
          const y = gr.cy(Math.floor(i / 3));
          const k = v.last === i ? v.anim : 1;
          const r = gr.cell * 0.3 * (0.6 + 0.4 * k);
          g.lineWidth = 12;
          if (c === 0) {
            g.strokeStyle = '#38bdf8';
            g.beginPath();
            g.moveTo(x - r, y - r);
            g.lineTo(x + r, y + r);
            g.moveTo(x + r, y - r);
            g.lineTo(x - r, y + r);
            g.stroke();
          } else {
            g.strokeStyle = '#fb7185';
            g.beginPath();
            g.arc(x, y, r, 0, Math.PI * 2);
            g.stroke();
          }
        });
        if (s.line) {
          const [a, , c] = s.line;
          g.strokeStyle = '#fde047';
          g.lineWidth = 8;
          g.beginPath();
          g.moveTo(gr.cx(a % 3), gr.cy(Math.floor(a / 3)));
          g.lineTo(gr.cx(c % 3), gr.cy(Math.floor(c / 3)));
          g.stroke();
        }
        if (v.mine) {
          const pulse = 0.25 + 0.15 * Math.sin(v.clock * 4);
          s.b.forEach((c, i) => {
            if (c != null || s.line) return;
            rrect(g, gr.x0 + (i % 3) * gr.cell + 14, gr.y0 + Math.floor(i / 3) * gr.cell + 14, gr.cell - 28, gr.cell - 28, 12);
            g.fillStyle = `rgba(255,255,255,${pulse * 0.25})`;
            g.fill();
          });
        }
      },
    }),
};
