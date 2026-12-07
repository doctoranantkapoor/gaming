/**
 * Memory Match: 24 face-down cards (12 pairs). Turn two over — a pair is yours and you go
 * again; no pair and they flip back. Most pairs wins. The computer remembers what it has seen
 * (Hard remembers almost everything, Easy forgets a lot).
 */
import type { SportDef } from '../sports/core';
import { emoji, rrect } from '../sports/core';
import { runBoard, type Level } from './board';

export const FACES = ['🍎', '🍌', '🍇', '🍓', '🍒', '🥝', '🍍', '🥥', '🍑', '🍉', '🍋', '🥕'];
export const COLS = 4;
export const ROWS = 6;
export type MemState = { cards: number[]; owner: (0 | 1 | null)[]; turn: 0 | 1; seen: number[]; peek: [number, number] | null; match: boolean };

export function shuffled(): number[] {
  const d = FACES.flatMap((_f, i) => [i, i]);
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

export const memInit = (cards = shuffled()): MemState => ({ cards, owner: Array(cards.length).fill(null), turn: 0, seen: [], peek: null, match: false });

export function memApply(s: MemState, [a, b]: [number, number]): MemState {
  const match = s.cards[a] === s.cards[b];
  const owner = s.owner.slice();
  if (match) owner[a] = owner[b] = s.turn;
  const seen = [...s.seen.filter((x) => x !== a && x !== b), a, b];
  return { ...s, owner, seen, turn: match ? s.turn : ((1 - s.turn) as 0 | 1), peek: [a, b], match };
}

export function memBot(s: MemState, level: Level): [number, number] {
  const keep = level === 'hard' ? 0.92 : 0.4;
  const open = s.owner.map((o, i) => (o == null ? i : -1)).filter((i) => i >= 0);
  // What the computer remembers (recent cards are easier to remember).
  const mem = new Map<number, number>();
  s.seen.forEach((i, k) => {
    if (s.owner[i] != null) return;
    const recent = k >= s.seen.length - 2;
    if (Math.random() < (recent ? Math.max(keep, 0.75) : keep)) mem.set(i, s.cards[i]);
  });
  // A known pair?
  const byFace = new Map<number, number[]>();
  for (const [i, f] of mem) byFace.set(f, [...(byFace.get(f) ?? []), i]);
  for (const ids of byFace.values()) if (ids.length >= 2) return [ids[0], ids[1]];
  // Turn an unknown card; if its partner is remembered, take it.
  const unknown = open.filter((i) => !mem.has(i));
  const pool = unknown.length ? unknown : open;
  const a = pool[Math.floor(Math.random() * pool.length)];
  for (const [i, f] of mem) if (i !== a && f === s.cards[a]) return [a, i];
  const rest = open.filter((i) => i !== a && !mem.has(i));
  const pool2 = rest.length ? rest : open.filter((i) => i !== a);
  return [a, pool2[Math.floor(Math.random() * pool2.length)]];
}

function layout(W: number, H: number) {
  const cw = (W - 20) / COLS;
  const ch = (H - 20) / ROWS;
  return { cw, ch, x: (i: number) => 10 + (i % COLS) * cw, y: (i: number) => 10 + Math.floor(i / COLS) * ch };
}

export const memory: SportDef = {
  id: 'memory',
  name: 'Memory Match',
  icon: '🃏',
  colors: ['#f59e0b', '#be185d'],
  tagline: 'Flip two, find the pairs',
  how: ['Tap two cards to turn them over.', 'Same picture? The pair is yours — go again!', 'Different? They flip back. Remember where they were.', 'Most pairs wins.'],
  friend: true,
  aspect: 1.32,
  run: (ctx) =>
    runBoard<MemState, [number, number], { first: number }>(ctx, {
      init: () => memInit(),
      turn: (s) => s.turn,
      apply: memApply,
      result: (s) => {
        if (s.owner.some((o) => o == null)) return null;
        const a = s.owner.filter((o) => o === 0).length / 2;
        const z = s.owner.filter((o) => o === 1).length / 2;
        return { winner: a > z ? 0 : z > a ? 1 : null, scores: [a, z], line: `${a} – ${z} pairs` };
      },
      settle: (s) => (s.peek && !s.match ? { wait: 1.1, s: { ...s, peek: null } } : null),
      bot: memBot,
      botDelay: 0.7,
      ui: () => ({ first: -1 }),
      tap: (s, u, x, y) => {
        const L = layout(360, Math.round(360 * 1.32));
        const c = Math.floor((x - 10) / L.cw);
        const r = Math.floor((y - 10) / L.ch);
        if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return { u };
        const i = r * COLS + c;
        if (s.owner[i] != null || i === u.first) return { u };
        if (u.first < 0) return { u: { first: i } };
        return { u: { first: -1 }, move: [u.first, i] };
      },
      say: (_b, a) => (a.match ? 'A pair! Go again' : null),
      sound: (_b, a) => (a.match ? 'coin' : 'pop'),
      score: (s) => ({ scores: [String(s.owner.filter((o) => o === 0).length / 2), String(s.owner.filter((o) => o === 1).length / 2)] }),
      hint: 'Tap two cards to find a pair',
      draw: (g, s, u, v) => {
        const L = layout(v.W, v.H);
        g.fillStyle = '#3b0764';
        g.fillRect(0, 0, v.W, v.H);
        for (let i = 0; i < s.cards.length; i++) {
          const faceUp = s.owner[i] != null || i === u.first || !!s.peek?.includes(i);
          // A little pop on the cards just turned.
          const k = s.peek?.includes(i) && v.anim < 1 ? 1 + 0.08 * Math.sin(v.anim * Math.PI) : 1;
          g.save();
          g.translate(L.x(i) + L.cw / 2, L.y(i) + L.ch / 2);
          g.scale(k, k);
          rrect(g, -L.cw / 2 + 4, -L.ch / 2 + 4, L.cw - 8, L.ch - 8, 10);
          if (faceUp) {
            g.fillStyle = s.owner[i] === 0 ? '#bae6fd' : s.owner[i] === 1 ? '#fecdd3' : '#fef9c3';
            g.fill();
            emoji(g, FACES[s.cards[i]], 0, 0, Math.min(L.cw, L.ch) * 0.5);
          } else {
            const grad = g.createLinearGradient(-L.cw / 2, -L.ch / 2, L.cw / 2, L.ch / 2);
            grad.addColorStop(0, '#f59e0b');
            grad.addColorStop(1, '#db2777');
            g.fillStyle = grad;
            g.fill();
            g.strokeStyle = '#ffffff55';
            g.lineWidth = 2;
            rrect(g, -L.cw / 2 + 10, -L.ch / 2 + 10, L.cw - 20, L.ch - 20, 6);
            g.stroke();
            emoji(g, '⭐', 0, 0, 18);
          }
          g.restore();
        }
      },
    }),
};
