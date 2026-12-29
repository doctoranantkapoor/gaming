/**
 * Shared bits for the sports games: what a sport looks like to the app, a canvas that draws in
 * fixed "logical" units on any screen, touch/mouse input in those units, and a frame loop.
 * Each sport is a small module that draws on the canvas and tells the app the score as it goes.
 */
import type { Avatar } from '../avatar';
import type { sfx as Sfx } from '../sfx';
import { t as tr } from '../../i18n';

export type Level = 'easy' | 'hard';

export interface Side {
  name: string;
  avatar: Avatar;
  bot: boolean;
}

export interface SportResult {
  scores: [number, number];
  winner: 0 | 1 | null;
  /** Short line under the winner, e.g. "4 – 3 on penalties". */
  line: string;
}

export interface Hud {
  /** Big line, e.g. "Your shot — swipe at the goal". */
  status: string;
  /** Small line under it. */
  sub?: string;
  scores: [string, string];
  /** Little marks per attempt (✅ ❌ …), one row for each side. */
  marks?: [string[], string[]];
  /** Whose turn (highlights that side). */
  turn?: 0 | 1 | null;
}

export interface SportCtx {
  canvas: HTMLCanvasElement;
  W: number;
  H: number;
  level: Level;
  sides: [Side, Side];
  /** Two people on one device. */
  friend: boolean;
  /** Test mode: the computer also plays your turns. */
  auto: boolean;
  hud(h: Hud): void;
  end(r: SportResult): void;
  sfx: typeof Sfx;
}

export interface SportDef {
  id: string;
  name: string;
  icon: string;
  colors: [string, string];
  tagline: string;
  how: string[];
  /** Can two people take turns on one device? */
  friend: boolean;
  /** A one-player game (puzzle, patience): no opponent, Easy/Hard is the difficulty. */
  solo?: boolean;
  /** Height / width of the play area. */
  aspect: number;
  run(ctx: SportCtx): () => void;
}

/* ---------------- maths ---------------- */

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];
/** Normal-ish random number (mean 0, spread about sd). */
export function gauss(sd = 1): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * sd;
}
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/* ---------------- canvas ---------------- */

/** Size the canvas for the screen and return a 2D context that draws in W×H logical units. */
export function setupCanvas(canvas: HTMLCanvasElement, W: number, H: number): CanvasRenderingContext2D {
  const g = canvas.getContext('2d')!;
  const fit = () => {
    const css = canvas.clientWidth || W;
    const dpr = Math.min(devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(css * dpr);
    canvas.height = Math.round(((css * H) / W) * dpr);
    g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  };
  fit();
  const holder = canvas as HTMLCanvasElement & { _fit?: ResizeObserver };
  holder._fit?.disconnect();
  holder._fit = new ResizeObserver(fit);
  holder._fit.observe(canvas);
  return g;
}

export interface Pointer {
  x: number;
  y: number;
  t: number;
}

/** Touch/mouse in logical units. */
export function onPointer(
  canvas: HTMLCanvasElement,
  W: number,
  h: { down?: (p: Pointer) => void; move?: (p: Pointer) => void; up?: (p: Pointer) => void },
): () => void {
  let active = false;
  const at = (e: PointerEvent): Pointer => {
    const r = canvas.getBoundingClientRect();
    const k = W / r.width;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, t: performance.now() / 1000 };
  };
  const down = (e: PointerEvent) => {
    active = true;
    canvas.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    h.down?.(at(e));
  };
  const move = (e: PointerEvent) => {
    if (active) h.move?.(at(e));
  };
  const up = (e: PointerEvent) => {
    if (!active) return;
    active = false;
    h.up?.(at(e));
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  return () => {
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
  };
}

/** Several fingers at once (each finger keeps its own id), in logical units. */
export function onPointers(
  canvas: HTMLCanvasElement,
  W: number,
  h: { down?: (id: number, p: Pointer) => void; move?: (id: number, p: Pointer) => void; up?: (id: number, p: Pointer) => void },
): () => void {
  const live = new Set<number>();
  const at = (e: PointerEvent): Pointer => {
    const r = canvas.getBoundingClientRect();
    const k = W / r.width;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, t: performance.now() / 1000 };
  };
  const down = (e: PointerEvent) => {
    live.add(e.pointerId);
    canvas.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    h.down?.(e.pointerId, at(e));
  };
  const move = (e: PointerEvent) => {
    if (live.has(e.pointerId)) h.move?.(e.pointerId, at(e));
  };
  const up = (e: PointerEvent) => {
    if (!live.delete(e.pointerId)) return;
    h.up?.(e.pointerId, at(e));
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  return () => {
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
  };
}

/** Calls step(dt) every frame (dt in seconds, capped) until stopped. */
export function startLoop(step: (dt: number, now: number) => void): () => void {
  let raf = 0;
  let last = performance.now();
  let on = true;
  const frame = (t: number) => {
    if (!on) return;
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    step(dt, t / 1000);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => {
    on = false;
    cancelAnimationFrame(raf);
  };
}

/** Run something after a delay; all of them stop together. */
export function timers() {
  const ids = new Set<ReturnType<typeof setTimeout>>();
  return {
    after(sec: number, fn: () => void) {
      const id = setTimeout(() => {
        ids.delete(id);
        fn();
      }, sec * 1000);
      ids.add(id);
    },
    clear() {
      ids.forEach(clearTimeout);
      ids.clear();
    },
  };
}

/* ---------------- drawing ---------------- */

export function emoji(g: CanvasRenderingContext2D, ch: string, x: number, y: number, size: number, rot = 0) {
  g.save();
  g.translate(x, y);
  if (rot) g.rotate(rot);
  g.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Colour emoji take the fill's transparency, so use a solid fill.
  g.fillStyle = '#000';
  g.fillText(ch, 0, size * 0.06);
  g.restore();
}

export function label(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'center', weight = 800) {
  s = tr(s);
  g.font = `${weight} ${size}px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineWidth = Math.max(2, size / 7);
  g.strokeStyle = '#0009';
  g.strokeText(s, x, y);
  g.fillStyle = color;
  g.fillText(s, x, y);
}

export function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

export function circle(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}

/** Soft dark ellipse under things. */
export function shadow(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a = 0.35) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fillStyle = `rgba(0,0,0,${a})`;
  g.fill();
}

/** A simple player figure (used by several sports). */
export function figure(g: CanvasRenderingContext2D, x: number, y: number, s: number, shirt: string, skin = '#c98b5e', pose = 0) {
  shadow(g, x, y + 2 * s, 9 * s, 3 * s);
  g.lineCap = 'round';
  g.strokeStyle = '#1c1c2e';
  g.lineWidth = 3.2 * s;
  g.beginPath();
  g.moveTo(x - 3 * s, y - 9 * s);
  g.lineTo(x - 5 * s - pose * 2 * s, y + 1.5 * s);
  g.moveTo(x + 3 * s, y - 9 * s);
  g.lineTo(x + 5 * s + pose * 2 * s, y + 1.5 * s);
  g.stroke();
  g.strokeStyle = skin;
  g.lineWidth = 2.8 * s;
  g.beginPath();
  g.moveTo(x - 6 * s, y - 20 * s);
  g.lineTo(x - 10 * s - pose * 4 * s, y - 13 * s - pose * 8 * s);
  g.moveTo(x + 6 * s, y - 20 * s);
  g.lineTo(x + 10 * s + pose * 4 * s, y - 13 * s - pose * 8 * s);
  g.stroke();
  rrect(g, x - 7 * s, y - 23 * s, 14 * s, 15 * s, 4 * s);
  g.fillStyle = shirt;
  g.fill();
  circle(g, x, y - 28 * s, 5.5 * s, skin);
  g.beginPath();
  g.arc(x, y - 29.5 * s, 5.6 * s, Math.PI, 0);
  g.fillStyle = '#2b1a10';
  g.fill();
}
