/**
 * Dots & Boxes on a 5 × 5 box grid: take turns joining two dots. Close the fourth side of a
 * box to win it and go again. Most boxes wins.
 *
 * Lines 0–29 are across (row r of 6, column c of 5), 30–59 are up-down (row r of 5, column c of 6).
 */
import type { SportDef } from '../sports/core';
import { circle, label, rrect } from '../sports/core';
import { pickBest, runBoard, type Level } from './board';

export const B = 5;
const HN = (B + 1) * B;
export const LINES = HN * 2;
export type DState = { lines: (0 | 1 | null)[]; boxes: (0 | 1 | null)[]; turn: 0 | 1; got: number };

export const hLine = (r: number, c: number) => r * B + c;
export const vLine = (r: number, c: number) => HN + r * (B + 1) + c;
export const sidesOf = (box: number) => {
  const r = Math.floor(box / B);
  const c = box % B;
  return [hLine(r, c), hLine(r + 1, c), vLine(r, c), vLine(r, c + 1)];
};
/** The boxes that a line borders (1 or 2). */
export function boxesOf(line: number): number[] {
  const out: number[] = [];
  if (line < HN) {
    const r = Math.floor(line / B);
    const c = line % B;
    if (r > 0) out.push((r - 1) * B + c);
    if (r < B) out.push(r * B + c);
  } else {
    const k = line - HN;
    const r = Math.floor(k / (B + 1));
    const c = k % (B + 1);
    if (c > 0) out.push(r * B + c - 1);
    if (c < B) out.push(r * B + c);
  }
  return out;
}

const drawn = (lines: DState['lines'], box: number) => sidesOf(box).filter((l) => lines[l] != null).length;

export const dotsInit = (): DState => ({ lines: Array(LINES).fill(null), boxes: Array(B * B).fill(null), turn: 0, got: 0 });

export function dotsApply(s: DState, line: number): DState {
  const lines = s.lines.slice();
  lines[line] = s.turn;
  const boxes = s.boxes.slice();
  let got = 0;
  for (const bx of boxesOf(line))
    if (drawn(lines, bx) === 4) {
      boxes[bx] = s.turn;
      got++;
    }
  return { lines, boxes, turn: got ? s.turn : ((1 - s.turn) as 0 | 1), got };
}

const free = (s: DState) => s.lines.map((l, i) => (l == null ? i : -1)).filter((i) => i >= 0);
const completes = (s: DState, line: number) => boxesOf(line).some((bx) => drawn(s.lines, bx) === 3);
const unsafe = (s: DState, line: number) => boxesOf(line).some((bx) => drawn(s.lines, bx) === 2);

/** How many boxes the other player could grab right after this line. */
function giveaway(s: DState, line: number): number {
  let t = dotsApply(s, line);
  let n = 0;
  for (;;) {
    const take = free(t).find((l) => completes(t, l));
    if (take == null) return n;
    const before = t.boxes.filter((x) => x != null).length;
    t = dotsApply({ ...t, turn: 1 }, take);
    n += t.boxes.filter((x) => x != null).length - before;
  }
}

export function dotsBot(s: DState, level: Level): number {
  const ls = free(s);
  const take = ls.filter((l) => completes(s, l));
  if (take.length && (level === 'hard' || Math.random() < 0.75)) return take[Math.floor(Math.random() * take.length)];
  const safe = ls.filter((l) => !unsafe(s, l) && !completes(s, l));
  if (safe.length && (level === 'hard' || Math.random() < 0.6)) return safe[Math.floor(Math.random() * safe.length)];
  if (level === 'easy') return ls[Math.floor(Math.random() * ls.length)];
  return pickBest(ls.map((m) => ({ m, v: -giveaway(s, m) })));
}

const PAD = 34;
const GAP = (360 - PAD * 2) / B;
function ends(line: number): [number, number, number, number] {
  if (line < HN) {
    const r = Math.floor(line / B);
    const c = line % B;
    return [PAD + c * GAP, PAD + r * GAP, PAD + (c + 1) * GAP, PAD + r * GAP];
  }
  const k = line - HN;
  const r = Math.floor(k / (B + 1));
  const c = k % (B + 1);
  return [PAD + c * GAP, PAD + r * GAP, PAD + c * GAP, PAD + (r + 1) * GAP];
}

/** The free line nearest a tap (or null if the tap is far from every line). */
export function lineAt(s: DState, x: number, y: number): number | null {
  let best: number | null = null;
  let bd = GAP * 0.38;
  for (let i = 0; i < LINES; i++) {
    if (s.lines[i] != null) continue;
    const [ax, ay, bx, by] = ends(i);
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (GAP * GAP)));
    const d = Math.hypot(x - (ax + (bx - ax) * t), y - (ay + (by - ay) * t));
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

const COL = ['#38bdf8', '#fb7185'];

export const dots: SportDef = {
  id: 'dots',
  name: 'Dots & Boxes',
  icon: '🔲',
  colors: ['#0ea5e9', '#4c1d95'],
  tagline: 'Close a box, go again',
  how: [
    'Tap between two dots to draw a line.',
    'Draw the fourth side of a box to win it — then you go again!',
    'Careful: drawing the third side lets the other player take the box.',
    'Most boxes at the end wins.',
  ],
  friend: true,
  aspect: 1,
  run: (ctx) =>
    runBoard<DState, number, null>(ctx, {
      init: dotsInit,
      turn: (s) => s.turn,
      apply: dotsApply,
      result: (s) => {
        if (s.lines.some((l) => l == null)) return null;
        const a = s.boxes.filter((x) => x === 0).length;
        const z = s.boxes.filter((x) => x === 1).length;
        return { winner: a > z ? 0 : z > a ? 1 : null, scores: [a, z], line: `${a} – ${z} boxes` };
      },
      bot: dotsBot,
      botDelay: 0.45,
      ui: () => null,
      tap: (s, u, x, y) => {
        const l = lineAt(s, x, y);
        return l == null ? { u } : { u, move: l };
      },
      say: (_b, a) => (a.got === 2 ? 'Two boxes! Go again' : a.got ? 'Box closed — go again!' : null),
      sound: (_b, a) => (a.got ? 'coin' : 'tick'),
      score: (s) => ({ scores: [String(s.boxes.filter((x) => x === 0).length), String(s.boxes.filter((x) => x === 1).length)] }),
      hint: 'Tap between two dots',
      draw: (g, s, _u, v) => {
        g.fillStyle = '#0f172a';
        g.fillRect(0, 0, v.W, v.H);
        s.boxes.forEach((who, i) => {
          if (who == null) return;
          const r = Math.floor(i / B);
          const c = i % B;
          rrect(g, PAD + c * GAP + 5, PAD + r * GAP + 5, GAP - 10, GAP - 10, 8);
          g.fillStyle = who === 0 ? '#0369a1' : '#be123c';
          g.fill();
          label(g, who === 0 ? '★' : '♥', PAD + (c + 0.5) * GAP, PAD + (r + 0.5) * GAP, 22, '#ffffffcc');
        });
        g.lineCap = 'round';
        for (let i = 0; i < LINES; i++) {
          const [ax, ay, bx, by] = ends(i);
          g.beginPath();
          g.moveTo(ax, ay);
          g.lineTo(bx, by);
          if (s.lines[i] == null) {
            if (!v.mine) continue;
            g.strokeStyle = '#ffffff14';
            g.lineWidth = 6;
          } else {
            g.strokeStyle = i === v.last && v.anim < 1 ? '#fde047' : COL[s.lines[i]!];
            g.lineWidth = 6;
          }
          g.stroke();
        }
        for (let r = 0; r <= B; r++) for (let c = 0; c <= B; c++) circle(g, PAD + c * GAP, PAD + r * GAP, 6, '#e2e8f0');
      },
    }),
};
