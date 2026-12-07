/**
 * Sudoku: fill the 9 × 9 grid so every row, column and 3 × 3 box has 1–9 once.
 * Every puzzle is made fresh and has exactly one answer. 3 mistakes and it's over.
 * Easy leaves 38 numbers, Hard 27.
 */
import type { SportDef } from '../sports/core';
import { label, onPointer, rrect, setupCanvas, startLoop, timers } from '../sports/core';

const ALL = 0x3fe; // bits 1..9

const boxOf = (i: number) => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3);

/** Count solutions (stops at `limit`). Fills `g` with the first solution if `fill`. */
export function solve(grid: number[], limit = 2, fill = false): number {
  const g = grid.slice();
  const rows = new Array(9).fill(0);
  const cols = new Array(9).fill(0);
  const boxes = new Array(9).fill(0);
  for (let i = 0; i < 81; i++)
    if (g[i]) {
      const bit = 1 << g[i];
      if (rows[Math.floor(i / 9)] & bit || cols[i % 9] & bit || boxes[boxOf(i)] & bit) return 0;
      rows[Math.floor(i / 9)] |= bit;
      cols[i % 9] |= bit;
      boxes[boxOf(i)] |= bit;
    }
  let found = 0;
  const rec = (): boolean => {
    // Most-constrained empty cell first.
    let best = -1;
    let bestFree = 0;
    let bestCount = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const free = ALL & ~(rows[Math.floor(i / 9)] | cols[i % 9] | boxes[boxOf(i)]);
      let n = 0;
      for (let v = free; v; v &= v - 1) n++;
      if (n < bestCount) {
        best = i;
        bestFree = free;
        bestCount = n;
        if (n <= 1) break;
      }
    }
    if (best < 0) {
      found++;
      if (fill && found === 1) for (let i = 0; i < 81; i++) grid[i] = g[i];
      return found >= limit;
    }
    const r = Math.floor(best / 9);
    const c = best % 9;
    const b = boxOf(best);
    for (let v = 1; v <= 9; v++) {
      const bit = 1 << v;
      if (!(bestFree & bit)) continue;
      g[best] = v;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      if (rec()) return true;
      rows[r] &= ~bit;
      cols[c] &= ~bit;
      boxes[b] &= ~bit;
    }
    g[best] = 0;
    return false;
  };
  rec();
  return found;
}

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A full random solution grid. */
export function fullGrid(): number[] {
  const g = new Array(81).fill(0);
  // Fill the three diagonal boxes at random (they don't touch), then solve the rest.
  for (const b of [0, 4, 8]) {
    const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const r0 = Math.floor(b / 3) * 3;
    const c0 = (b % 3) * 3;
    for (let k = 0; k < 9; k++) g[(r0 + Math.floor(k / 3)) * 9 + c0 + (k % 3)] = nums[k];
  }
  solve(g, 1, true);
  return g;
}

/** A puzzle with exactly one answer and about `givens` numbers showing. */
export function makePuzzle(givens: number): { puzzle: number[]; answer: number[] } {
  const answer = fullGrid();
  const puzzle = answer.slice();
  let shown = 81;
  for (const i of shuffle([...Array(81).keys()])) {
    if (shown <= givens) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (solve(puzzle, 2) !== 1) puzzle[i] = keep;
    else shown--;
  }
  return { puzzle, answer };
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
export const MAX_MISTAKES = 3;
const HINTS = 3;

export const sudoku: SportDef = {
  id: 'sudoku',
  name: 'Sudoku',
  icon: '🔢',
  colors: ['#6366f1', '#0f172a'],
  tagline: 'Fill the grid, 1 to 9',
  how: [
    'Every row, every column and every 3 × 3 box must have the numbers 1 to 9 — each just once.',
    'Tap a square, then tap a number below.',
    'Turn on ✏️ Notes to jot down small guesses.',
    'Stuck? 💡 Hint fills a square (3 per game). 3 mistakes and the game is over.',
  ],
  friend: false,
  solo: true,
  aspect: 1.28,
  run(ctx) {
    const { canvas, W, H, sfx } = ctx;
    const g = setupCanvas(canvas, W, H);
    const t = timers();
    const { puzzle, answer } = makePuzzle(ctx.level === 'hard' ? 27 : 38);
    const given = puzzle.map((v) => v > 0);
    const cells = puzzle.slice();
    const notes: number[] = new Array(81).fill(0);
    let sel = given.indexOf(false);
    let noteMode = false;
    let mistakes = 0;
    let hints = HINTS;
    let wrong: { i: number; v: number; at: number } | null = null;
    let clock = 0;
    let done = false;
    let pop: { i: number; at: number } | null = null;

    const CELL = (W - 18) / 9;
    const X0 = 9;
    const Y0 = 9;
    const PAD_Y = Y0 + CELL * 9 + 14;
    const KEY = (W - 18) / 9;
    const TOOL_Y = PAD_Y + KEY + 12;
    const tools = [
      { id: 'notes', x: X0, w: (W - 18 - 16) / 3 },
      { id: 'erase', x: X0 + (W - 18 - 16) / 3 + 8, w: (W - 18 - 16) / 3 },
      { id: 'hint', x: X0 + ((W - 18 - 16) / 3 + 8) * 2, w: (W - 18 - 16) / 3 },
    ];

    const filled = () => cells.filter((v, i) => v === answer[i]).length;
    const hud = () =>
      ctx.hud({
        status: done ? (mistakes >= MAX_MISTAKES ? 'Out of chances' : 'Solved!') : `Mistakes ${mistakes}/${MAX_MISTAKES}`,
        sub: done ? undefined : noteMode ? 'Notes on — numbers go in as small notes' : 'Tap a square, then a number',
        scores: [fmt(clock), ''],
        turn: done ? null : 0,
      });

    const finish = (won: boolean) => {
      done = true;
      hud();
      if (won) sfx.cheer(true);
      else sfx.wrong();
      t.after(1.4, () =>
        ctx.end({
          winner: won ? 0 : 1,
          scores: [filled(), 81],
          line: won ? `Solved in ${fmt(clock)} with ${mistakes} ${mistakes === 1 ? 'mistake' : 'mistakes'}` : `${filled()} of 81 squares filled`,
        }),
      );
    };

    const place = (i: number, v: number) => {
      if (done || given[i] || cells[i] === answer[i]) return;
      if (noteMode && !ctx.auto) {
        notes[i] ^= 1 << v;
        sfx.tick();
        return;
      }
      if (v === answer[i]) {
        cells[i] = v;
        notes[i] = 0;
        // Clear this number from notes in the same row, column and box.
        for (let k = 0; k < 81; k++) if (Math.floor(k / 9) === Math.floor(i / 9) || k % 9 === i % 9 || boxOf(k) === boxOf(i)) notes[k] &= ~(1 << v);
        pop = { i, at: clock };
        sfx.pop();
        if (filled() === 81) finish(true);
      } else {
        mistakes++;
        wrong = { i, v, at: clock };
        sfx.wrong();
        if (mistakes >= MAX_MISTAKES) finish(false);
      }
      hud();
    };

    const stopInput = onPointer(canvas, W, {
      down: (p) => {
        if (done) return;
        if (p.y < Y0 + CELL * 9 && p.y > Y0 && p.x > X0 && p.x < X0 + CELL * 9) {
          sel = Math.floor((p.y - Y0) / CELL) * 9 + Math.floor((p.x - X0) / CELL);
          sfx.tick();
          return;
        }
        if (p.y > PAD_Y && p.y < PAD_Y + KEY) {
          const v = Math.floor((p.x - X0) / KEY) + 1;
          if (v >= 1 && v <= 9 && sel >= 0) place(sel, v);
          return;
        }
        if (p.y > TOOL_Y && p.y < TOOL_Y + 40)
          for (const tl of tools)
            if (p.x > tl.x && p.x < tl.x + tl.w) {
              if (tl.id === 'notes') noteMode = !noteMode;
              if (tl.id === 'erase' && sel >= 0 && !given[sel] && cells[sel] !== answer[sel]) notes[sel] = 0;
              if (tl.id === 'hint' && hints > 0 && sel >= 0 && !given[sel] && cells[sel] !== answer[sel]) {
                hints--;
                const nm = noteMode;
                noteMode = false;
                place(sel, answer[sel]);
                noteMode = nm;
              }
              sfx.tick();
              hud();
            }
      },
    });

    // Test mode: fill squares one by one.
    let autoT = 0;
    const stopLoop = startLoop((dt) => {
      if (!done) clock += dt;
      if (ctx.auto && !done && (autoT += dt) > 0.12) {
        autoT = 0;
        const i = cells.findIndex((v, k) => v !== answer[k]);
        if (i >= 0) {
          sel = i;
          place(i, Math.random() < 0.03 ? (answer[i] % 9) + 1 : answer[i]);
        }
      }
      draw();
    });
    let lastSec = -1;

    function draw() {
      if (Math.floor(clock) !== lastSec) {
        lastSec = Math.floor(clock);
        hud();
      }
      g.fillStyle = '#0f172a';
      g.fillRect(0, 0, W, H);
      rrect(g, X0 - 3, Y0 - 3, CELL * 9 + 6, CELL * 9 + 6, 8);
      g.fillStyle = '#f8fafc';
      g.fill();
      const sv = sel >= 0 && cells[sel] === answer[sel] ? cells[sel] : 0;
      for (let i = 0; i < 81; i++) {
        const r = Math.floor(i / 9);
        const c = i % 9;
        const x = X0 + c * CELL;
        const y = Y0 + r * CELL;
        let bg = '';
        if (sel >= 0 && (Math.floor(sel / 9) === r || sel % 9 === c || boxOf(sel) === boxOf(i))) bg = '#e0e7ff';
        if (sv && cells[i] === sv) bg = '#c7d2fe';
        if (i === sel) bg = '#a5b4fc';
        if (bg) {
          g.fillStyle = bg;
          g.fillRect(x, y, CELL, CELL);
        }
        if (cells[i] && (given[i] || cells[i] === answer[i])) {
          const k = pop && pop.i === i && clock - pop.at < 0.25 ? 1 + (0.25 - (clock - pop.at)) * 1.6 : 1;
          g.font = `${given[i] ? 800 : 600} ${Math.round(CELL * 0.62 * k)}px system-ui,sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = given[i] ? '#0f172a' : '#4338ca';
          g.fillText(String(cells[i]), x + CELL / 2, y + CELL / 2 + 1);
        } else if (notes[i]) {
          g.font = `600 ${Math.round(CELL * 0.26)}px system-ui,sans-serif`;
          g.fillStyle = '#64748b';
          for (let v = 1; v <= 9; v++)
            if (notes[i] & (1 << v)) g.fillText(String(v), x + (((v - 1) % 3) + 0.5) * (CELL / 3), y + (Math.floor((v - 1) / 3) + 0.55) * (CELL / 3));
        }
        if (wrong && wrong.i === i && clock - wrong.at < 0.9) {
          g.font = `700 ${Math.round(CELL * 0.62)}px system-ui,sans-serif`;
          g.fillStyle = '#dc2626';
          g.fillText(String(wrong.v), x + CELL / 2 + Math.sin((clock - wrong.at) * 40) * 2, y + CELL / 2 + 1);
        }
      }
      for (let k = 0; k <= 9; k++) {
        g.strokeStyle = k % 3 === 0 ? '#1e293b' : '#cbd5e1';
        g.lineWidth = k % 3 === 0 ? 2.2 : 1;
        g.beginPath();
        g.moveTo(X0 + k * CELL, Y0);
        g.lineTo(X0 + k * CELL, Y0 + 9 * CELL);
        g.moveTo(X0, Y0 + k * CELL);
        g.lineTo(X0 + 9 * CELL, Y0 + k * CELL);
        g.stroke();
      }
      // Number pad: a number that's all placed fades out.
      for (let v = 1; v <= 9; v++) {
        const left = 9 - cells.filter((x, i) => x === v && x === answer[i]).length;
        rrect(g, X0 + (v - 1) * KEY + 2, PAD_Y, KEY - 4, KEY, 9);
        g.fillStyle = left ? (noteMode ? '#334155' : '#4f46e5') : '#1e293b';
        g.fill();
        g.font = `800 ${Math.round(KEY * 0.5)}px system-ui,sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = left ? '#fff' : '#475569';
        g.fillText(String(v), X0 + (v - 0.5) * KEY, PAD_Y + KEY / 2);
      }
      for (const tl of tools) {
        rrect(g, tl.x, TOOL_Y, tl.w, 40, 12);
        g.fillStyle = tl.id === 'notes' && noteMode ? '#f59e0b' : '#1e293b';
        g.fill();
        const txt = tl.id === 'notes' ? `✏️ ${noteMode ? 'Notes on' : 'Notes'}` : tl.id === 'erase' ? '⌫ Erase' : `💡 Hint (${hints})`;
        label(g, txt, tl.x + tl.w / 2, TOOL_Y + 20, 13);
      }
    }

    hud();
    return () => {
      stopLoop();
      stopInput();
      t.clear();
    };
  },
};
