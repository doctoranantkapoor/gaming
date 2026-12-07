/**
 * Shared runner for turn-based board games (chess, checkers, four-in-a-row…): whose turn it is,
 * taps on the board, the computer thinking, pass & play, a short move animation, and the end.
 * Each game only describes its rules, its computer player and how to draw.
 */
import { onPointer, setupCanvas, startLoop, timers, type Hud, type Level, type SportCtx } from '../sports/core';

export interface Outcome {
  winner: 0 | 1 | null;
  scores: [number, number];
  line: string;
}

export interface View<M> {
  W: number;
  H: number;
  /** The last move played (for highlighting). */
  last: M | null;
  /** 0 → 1 just after a move (for a short animation). */
  anim: number;
  /** It's a person's turn on this device. */
  mine: boolean;
  /** Seconds since the start (for pulsing hints). */
  clock: number;
  /** Which side is at the bottom of the screen. */
  bottom: 0 | 1;
}

export interface BoardSpec<S, M, U> {
  init(): S;
  turn(s: S): 0 | 1;
  apply(s: S, m: M): S;
  /** Game over? */
  result(s: S): Outcome | null;
  bot(s: S, level: Level): M;
  /** Fresh tap state for a new turn (e.g. nothing selected). */
  ui(): U;
  /** A tap on the board: maybe changes the selection, maybe makes a move. */
  tap(s: S, u: U, x: number, y: number): { u: U; move?: M };
  draw(g: CanvasRenderingContext2D, s: S, u: U, v: View<M>): void;
  /** Scores and marks for the top bar. */
  score(s: S): Pick<Hud, 'scores' | 'marks'>;
  /** What to tap, e.g. "Tap a column to drop your disc". */
  hint: string;
  /** Short message after a move ("Check!", "Extra turn!"). */
  say?(before: S, after: S, m: M): string | null;
  sound?(before: S, after: S, m: M): 'tick' | 'capture' | 'pop' | 'coin' | 'hit';
  /** Seconds the computer waits before moving. */
  botDelay?: number;
  /** After a move: a state to switch to after a short pause (e.g. turn the cards back, next round). */
  settle?(s: S): { s: S; wait: number } | null;
}

/** A square board of cols × rows cells fitted in the canvas (logical units). */
export function grid(W: number, H: number, cols: number, rows: number, pad = 12, top = 0) {
  const cell = Math.min((W - pad * 2) / cols, (H - top - pad * 2) / rows);
  const x0 = (W - cell * cols) / 2;
  const y0 = top + (H - top - cell * rows) / 2;
  return {
    cell,
    x0,
    y0,
    /** Column/row under a point, or null outside. */
    at(x: number, y: number): { c: number; r: number } | null {
      const c = Math.floor((x - x0) / cell);
      const r = Math.floor((y - y0) / cell);
      return c >= 0 && c < cols && r >= 0 && r < rows ? { c, r } : null;
    },
    cx: (c: number) => x0 + (c + 0.5) * cell,
    cy: (r: number) => y0 + (r + 0.5) * cell,
  };
}

export function runBoard<S, M, U>(ctx: SportCtx, spec: BoardSpec<S, M, U>): () => void {
  const { canvas, W, H, sides, sfx } = ctx;
  const g = setupCanvas(canvas, W, H);
  const t = timers();
  let s = spec.init();
  let u = spec.ui();
  let last: M | null = null;
  let anim = 1;
  let clock = 0;
  let thinking = false;
  let flash = '';
  let done = false;
  let busy = false;

  const isBot = (side: 0 | 1) => sides[side].bot || (ctx.auto && side === 0);
  const name = (side: 0 | 1) => (side === 0 && !ctx.friend ? 'You' : sides[side].name);

  const hud = () => {
    const side = spec.turn(s);
    const sc = spec.score(s);
    let status: string;
    if (done) status = flash;
    else if (thinking) status = `${sides[side].name} is thinking…`;
    else if (side === 0 && !ctx.friend) status = 'Your turn';
    else status = `${sides[side].name}’s turn`;
    ctx.hud({ status, sub: done ? undefined : flash || spec.hint, scores: sc.scores, marks: sc.marks, turn: done ? null : side });
  };

  const play = (m: M) => {
    const before = s;
    s = spec.apply(s, m);
    last = m;
    anim = 0;
    u = spec.ui();
    flash = spec.say?.(before, s, m) ?? '';
    const snd = spec.sound?.(before, s, m) ?? 'tick';
    sfx[snd]();
    const r = spec.result(s);
    if (!r) {
      const st = spec.settle?.(s);
      if (st) {
        busy = true;
        hud();
        t.after(st.wait, () => {
          busy = false;
          s = st.s;
          u = spec.ui();
          flash = '';
          hud();
          next();
        });
        return;
      }
    }
    if (r) {
      done = true;
      flash = r.winner == null ? 'It’s a draw!' : `${name(r.winner)} won!`;
      hud();
      r.winner === 0 || (ctx.friend && r.winner != null) ? sfx.cheer(true) : r.winner === 1 ? sfx.wrong() : sfx.pop();
      t.after(1.3, () => ctx.end({ scores: r.scores, winner: r.winner, line: r.line }));
      return;
    }
    hud();
    next();
  };

  const next = () => {
    const side = spec.turn(s);
    if (!isBot(side)) return;
    thinking = true;
    hud();
    t.after(spec.botDelay ?? 0.55, () => {
      // Let the "thinking…" text show before a slow search.
      busy = true;
      const m = spec.bot(s, sides[side].bot ? ctx.level : 'hard');
      busy = false;
      thinking = false;
      play(m);
    });
  };

  const stopInput = onPointer(canvas, W, {
    down: (p) => {
      if (done || busy || thinking) return;
      const side = spec.turn(s);
      if (isBot(side)) return;
      const r = spec.tap(s, u, p.x, p.y);
      u = r.u;
      if (r.move !== undefined) play(r.move);
    },
  });

  const stopLoop = startLoop((dt) => {
    clock += dt;
    anim = Math.min(1, anim + dt * 4);
    const side = spec.turn(s);
    spec.draw(g, s, u, { W, H, last, anim, mine: !done && !thinking && !busy && !isBot(side), clock, bottom: 0 });
  });

  hud();
  next();
  return () => {
    stopLoop();
    stopInput();
    t.clear();
  };
}

/** Pick one of the best-scoring options at random (so the computer doesn't always play the same). */
export function pickBest<M>(scored: { m: M; v: number }[], slack = 0): M {
  const best = Math.max(...scored.map((x) => x.v));
  const top = scored.filter((x) => x.v >= best - slack);
  return top[Math.floor(Math.random() * top.length)].m;
}

export type { Level };
