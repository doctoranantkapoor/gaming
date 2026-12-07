/**
 * Mancala (Kalah, 6 pits × 4 seeds): pick up a pit and sow one seed per pit to the right,
 * into your own store too. Last seed in your store → go again. Last seed in your own empty pit →
 * capture it plus the seeds across. When one side is empty, the rest go to the other player.
 *
 * Pits 0–5 are player 0's (bottom, left → right), 6 is their store, 7–12 player 1's (top,
 * right → left), 13 is their store.
 */
import type { SportDef } from '../sports/core';
import { circle, label, rrect } from '../sports/core';
import { pickBest, runBoard, type Level } from './board';

export type MState = { p: number[]; turn: 0 | 1; again: boolean; captured: number; path: number[] };

export const store = (side: 0 | 1) => (side === 0 ? 6 : 13);
export const pitsOf = (side: 0 | 1) => (side === 0 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12]);

export function mancalaInit(): MState {
  const p = Array(14).fill(4);
  p[6] = 0;
  p[13] = 0;
  return { p, turn: 0, again: false, captured: 0, path: [] };
}

export const mLegal = (s: MState) => pitsOf(s.turn).filter((i) => s.p[i] > 0);
export const mOver = (s: MState) => pitsOf(0).every((i) => s.p[i] === 0) || pitsOf(1).every((i) => s.p[i] === 0);

export function mancalaApply(s: MState, pit: number): MState {
  const p = s.p.slice();
  const me = s.turn;
  let seeds = p[pit];
  p[pit] = 0;
  let i = pit;
  const path: number[] = [];
  while (seeds > 0) {
    i = (i + 1) % 14;
    if (i === store((1 - me) as 0 | 1)) continue;
    p[i]++;
    seeds--;
    path.push(i);
  }
  let captured = 0;
  if (i !== store(me) && pitsOf(me).includes(i) && p[i] === 1 && p[12 - i] > 0) {
    captured = p[12 - i] + 1;
    p[store(me)] += captured;
    p[i] = 0;
    p[12 - i] = 0;
  }
  const again = i === store(me);
  const out: MState = { p, turn: again ? me : ((1 - me) as 0 | 1), again, captured, path };
  if (mOver(out)) {
    for (const side of [0, 1] as const)
      for (const k of pitsOf(side)) {
        p[store(side)] += p[k];
        p[k] = 0;
      }
  }
  return out;
}

function search(s: MState, me: 0 | 1, depth: number, alpha: number, beta: number): number {
  if (mOver(s) || depth === 0) return s.p[store(me)] - s.p[store((1 - me) as 0 | 1)];
  const maxi = s.turn === me;
  let best = maxi ? -Infinity : Infinity;
  for (const m of mLegal(s)) {
    const v = search(mancalaApply(s, m), me, depth - 1, alpha, beta);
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

export function mancalaBot(s: MState, level: Level): number {
  const depth = level === 'hard' ? 8 : 1;
  return pickBest(
    mLegal(s).map((m) => ({ m, v: search(mancalaApply(s, m), s.turn, depth - 1, -Infinity, Infinity) + (level === 'easy' ? Math.random() * 3 : 0) })),
    level === 'easy' ? 1 : 0,
  );
}

/** Where each pit is drawn. */
function spot(i: number, W: number, H: number): { x: number; y: number; r: number } {
  const pw = (W - 110) / 6;
  if (i === 6) return { x: W - 30, y: H / 2, r: 0 };
  if (i === 13) return { x: 30, y: H / 2, r: 0 };
  if (i < 6) return { x: 55 + pw * (i + 0.5), y: H / 2 + 52, r: pw * 0.42 };
  return { x: 55 + pw * (12 - i + 0.5), y: H / 2 - 52, r: pw * 0.42 };
}

function seeds(g: CanvasRenderingContext2D, n: number, x: number, y: number, rad: number, tall = false) {
  const COLS = ['#f472b6', '#60a5fa', '#facc15', '#4ade80', '#fb923c', '#c084fc'];
  for (let k = 0; k < Math.min(n, 24); k++) {
    const a = k * 2.399;
    const d = Math.sqrt(k / Math.max(n, 1)) * rad * 0.75;
    circle(g, x + Math.cos(a) * d * (tall ? 0.6 : 1), y + Math.sin(a) * d * (tall ? 1.8 : 1), 3.6, COLS[k % COLS.length]);
  }
}

export const mancala: SportDef = {
  id: 'mancala',
  name: 'Mancala',
  icon: '🫘',
  colors: ['#b45309', '#422006'],
  tagline: 'Sow seeds, fill your store',
  how: [
    'Tap one of your pits (bottom row). Its seeds are dropped one by one to the right, round the board.',
    'A seed dropped in your store (right) is yours. Land your last seed there to go again!',
    'Last seed in one of your empty pits? Take it and every seed across from it.',
    'When one row is empty, the game ends. Most seeds in the store wins.',
  ],
  friend: true,
  aspect: 0.75,
  run: (ctx) =>
    runBoard<MState, number, null>(ctx, {
      init: mancalaInit,
      turn: (s) => s.turn,
      apply: mancalaApply,
      result: (s) => {
        if (!mOver(s)) return null;
        const a = s.p[6];
        const z = s.p[13];
        return { winner: a > z ? 0 : z > a ? 1 : null, scores: [a, z], line: `${a} – ${z} seeds` };
      },
      bot: mancalaBot,
      ui: () => null,
      tap: (s, u, x, y) => {
        for (const i of pitsOf(s.turn)) {
          const sp = spot(i, 360, 270);
          if (Math.hypot(x - sp.x, y - sp.y) < sp.r + 8 && s.p[i] > 0) return { u, move: i };
        }
        return { u };
      },
      say: (_b, a) => (a.again && !mOver(a) ? 'Last seed in the store — go again!' : a.captured ? `Captured ${a.captured} seeds!` : null),
      sound: (_b, a) => (a.captured ? 'coin' : a.again ? 'coin' : 'pop'),
      score: (s) => ({ scores: [String(s.p[6]), String(s.p[13])] }),
      hint: 'Tap one of your pits',
      botDelay: 0.8,
      draw: (g, s, _u, v) => {
        g.fillStyle = '#1c1008';
        g.fillRect(0, 0, v.W, v.H);
        const wood = g.createLinearGradient(0, 0, 0, v.H);
        wood.addColorStop(0, '#a16207');
        wood.addColorStop(1, '#78350f');
        rrect(g, 6, 22, v.W - 12, v.H - 44, 40);
        g.fillStyle = wood;
        g.fill();
        for (let i = 0; i < 14; i++) {
          const sp = spot(i, v.W, v.H);
          const isStore = i === 6 || i === 13;
          g.fillStyle = '#3b1d06';
          if (isStore) {
            rrect(g, sp.x - 20, sp.y - 90, 40, 180, 20);
            g.fill();
            seeds(g, s.p[i], sp.x, sp.y, 30, true);
            label(g, String(s.p[i]), sp.x, sp.y + (i === 6 ? 108 : -108), 16);
          } else {
            const glow = v.mine && pitsOf(s.turn).includes(i) && s.p[i] > 0;
            if (glow) circle(g, sp.x, sp.y, sp.r + 4, `rgba(253,224,71,${0.35 + 0.25 * Math.sin(v.clock * 5)})`);
            circle(g, sp.x, sp.y, sp.r, '#3b1d06');
            const fresh = v.anim < 1 && s.path.includes(i);
            if (fresh) circle(g, sp.x, sp.y, sp.r, '#fde04733');
            seeds(g, s.p[i], sp.x, sp.y, sp.r);
            label(g, String(s.p[i]), sp.x, sp.y + (i < 6 ? sp.r + 14 : -sp.r - 14), 13, '#fde68a');
          }
        }
      },
    }),
};
