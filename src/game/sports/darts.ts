/**
 * Darts: 5 rounds of 3 darts each, taking turns. Highest total wins. The thin outer ring doubles,
 * the inner ring trebles, and the bull is 50. Press and hold to aim, drag to adjust, let go to throw.
 */
import { circle, clamp, gauss, label, lerp, onPointer, rand, setupCanvas, startLoop, timers, type SportCtx, type SportDef } from './core';
import { sportMeta } from './list';

const C = { x: 180, y: 222 };
const R = 140; // outside of the double ring
const MM = R / 170; // board millimetres → screen units
const RINGS = { bull: 6.35 * MM, outer: 15.9 * MM, t1: 99 * MM, t2: 107 * MM, d1: 162 * MM, d2: 170 * MM };
export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const ROUNDS = 5;

/** Score for a dart at (dx,dy) from the middle of the board (screen units, y down). */
export function dartScore(dx: number, dy: number): { pts: number; text: string } {
  const d = Math.hypot(dx, dy);
  if (d <= RINGS.bull) return { pts: 50, text: 'BULL' };
  if (d <= RINGS.outer) return { pts: 25, text: '25' };
  if (d > RINGS.d2) return { pts: 0, text: 'Miss' };
  const a = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360 + 9) % 360;
  const n = ORDER[Math.floor(a / 18) % 20];
  if (d >= RINGS.t1 && d <= RINGS.t2) return { pts: n * 3, text: `T${n}` };
  if (d >= RINGS.d1) return { pts: n * 2, text: `D${n}` };
  return { pts: n, text: String(n) };
}

/** Where on screen the middle of a number's treble is. */
function trebleSpot(n: number) {
  const i = ORDER.indexOf(n);
  const a = (i * 18 * Math.PI) / 180;
  const r = (RINGS.t1 + RINGS.t2) / 2;
  return { x: C.x + Math.sin(a) * r, y: C.y - Math.cos(a) * r };
}

function run(ctx: SportCtx): () => void {
  const { canvas, W, H, sides, sfx } = ctx;
  const g = setupCanvas(canvas, W, H);
  const t = timers();
  const scores: [number, number] = [0, 0];
  const rounds: [number[], number[]] = [[], []];
  let turn: 0 | 1 = 0;
  let darts: { x: number; y: number; text: string; t: number }[] = [];
  let phase: 'ready' | 'aim' | 'bot' | 'after' | 'done' = 'ready';
  let aim = { x: C.x, y: C.y };
  let last: { x: number; y: number } | null = null;
  let clock = 0;
  let hold = 0;
  let flash = '';
  let thisRound = 0;

  const sway = (k: number) => {
    const a = 4.5 + Math.max(0, hold - 3) * 3;
    return { x: (Math.sin(clock * 2.1) * 0.7 + Math.sin(clock * 3.7 + 2) * 0.4) * a * k, y: (Math.cos(clock * 1.7) * 0.7 + Math.sin(clock * 2.9) * 0.4) * a * k };
  };

  const hud = () => {
    const pad = (m: number[]) => [...m.map((x) => ` ${x} `), ...Array(Math.max(0, ROUNDS - m.length)).fill('⚪')];
    let status = '';
    if (phase === 'ready' || phase === 'aim') status = ctx.friend ? `${sides[turn].name} — dart ${darts.length + 1} of 3` : `Your throw — dart ${darts.length + 1} of 3`;
    else if (phase === 'bot') status = `${sides[1].name} is throwing… dart ${Math.min(3, darts.length + 1)} of 3`;
    else if (phase === 'after') status = flash;
    ctx.hud({
      status,
      sub: `Round ${Math.min(ROUNDS, rounds[turn].length + 1)} of ${ROUNDS} · this round: ${thisRound}`,
      scores: [String(scores[0]), String(scores[1])],
      marks: [pad(rounds[0]), pad(rounds[1])],
      turn: phase === 'done' ? null : turn,
    });
  };

  const throwAt = (x: number, y: number) => {
    const fx = x + gauss(3.2);
    const fy = y + gauss(3.2);
    const s = dartScore(fx - C.x, fy - C.y);
    darts.push({ x: fx, y: fy, text: s.text, t: 0 });
    scores[turn] += s.pts;
    thisRound += s.pts;
    s.pts >= 50 || s.text.startsWith('T') ? sfx.cheer(s.pts >= 57) : s.pts === 0 ? sfx.wrong() : sfx.hit();
    flash = s.text === 'Miss' ? 'Missed the board!' : s.text === 'BULL' ? 'BULLSEYE! 50 🎯' : `${s.text} · ${s.pts}`;
    hold = 0;
    if (darts.length >= 3) {
      phase = 'after';
      hud();
      t.after(1.3, endRound);
    } else {
      phase = sides[turn].bot || ctx.auto ? 'bot' : 'ready';
      hud();
      if (phase === 'bot') t.after(0.6, () => botDart(sides[turn].bot ? ctx.level : 'hard'));
    }
  };

  const botDart = (lv: 'easy' | 'hard') => {
    phase = 'bot';
    const target = lv === 'hard' ? trebleSpot(20) : Math.random() < 0.5 ? { x: C.x, y: C.y } : trebleSpot(20);
    const sd = lv === 'hard' ? 7.5 : 17;
    const tx = target.x + gauss(sd);
    const ty = target.y + gauss(sd);
    const from = { x: C.x + rand(-60, 60), y: C.y + rand(40, 90) };
    let k = 0;
    const step = () => {
      k = Math.min(1, k + 0.08);
      aim = { x: lerp(from.x, tx, k), y: lerp(from.y, ty, k) };
      if (k < 1) t.after(0.03, step);
      else t.after(0.25, () => throwAt(tx, ty));
    };
    hud();
    step();
  };

  const endRound = () => {
    rounds[turn].push(thisRound);
    thisRound = 0;
    darts = [];
    const n0 = rounds[0].length;
    const n1 = rounds[1].length;
    if (n0 >= ROUNDS && n1 >= ROUNDS) {
      phase = 'done';
      hud();
      const w = scores[0] > scores[1] ? 0 : scores[1] > scores[0] ? 1 : null;
      t.after(0.4, () => ctx.end({ scores: [...scores], winner: w, line: `${scores[0]} – ${scores[1]} after ${ROUNDS} rounds` }));
      return;
    }
    turn = n0 > n1 ? 1 : 0;
    start();
  };

  const start = () => {
    aim = { x: C.x, y: C.y };
    if (sides[turn].bot) t.after(0.6, () => botDart(ctx.level));
    else if (ctx.auto) t.after(0.6, () => botDart('hard'));
    else phase = 'ready';
    if (sides[turn].bot || ctx.auto) phase = 'bot';
    hud();
  };

  const stopInput = onPointer(canvas, W, {
    down: (p) => {
      if (phase !== 'ready' || sides[turn].bot || ctx.auto) return;
      phase = 'aim';
      hold = 0;
      last = p;
      aim = { x: clamp(p.x, 20, W - 20), y: clamp(p.y - 60, 30, 420) };
    },
    move: (p) => {
      if (phase !== 'aim' || !last) return;
      aim = { x: clamp(aim.x + (p.x - last.x) * 0.6, 10, W - 10), y: clamp(aim.y + (p.y - last.y) * 0.6, 20, 430) };
      last = p;
    },
    up: () => {
      if (phase !== 'aim') return;
      last = null;
      const s = sway(1);
      throwAt(aim.x + s.x, aim.y + s.y);
    },
  });

  const stopLoop = startLoop((dt) => {
    clock += dt;
    if (phase === 'aim') hold += dt;
    for (const d of darts) d.t = Math.min(1, d.t + dt * 7);
    draw();
  });

  function draw() {
    const bg = g.createRadialGradient(C.x, C.y, 40, C.x, C.y, 360);
    bg.addColorStop(0, '#3b2a1e');
    bg.addColorStop(1, '#140d08');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = i % 2 ? '#ffffff05' : '#00000010';
      g.fillRect(i * 40, 0, 40, H);
    }
    circle(g, C.x, C.y + 6, R + 26, '#00000066');
    circle(g, C.x, C.y, R + 26, '#111');
    // Sectors.
    for (let i = 0; i < 20; i++) {
      const a0 = ((i * 18 - 9 - 90) * Math.PI) / 180;
      const a1 = a0 + (18 * Math.PI) / 180;
      const dark = i % 2 === 0;
      const ring = (r0: number, r1: number, col: string) => {
        g.beginPath();
        g.arc(C.x, C.y, r1, a0, a1);
        g.arc(C.x, C.y, r0, a1, a0, true);
        g.closePath();
        g.fillStyle = col;
        g.fill();
      };
      ring(RINGS.outer, RINGS.t1, dark ? '#1f1f1f' : '#f1e7c9');
      ring(RINGS.t1, RINGS.t2, dark ? '#d62828' : '#1b8a3a');
      ring(RINGS.t2, RINGS.d1, dark ? '#1f1f1f' : '#f1e7c9');
      ring(RINGS.d1, RINGS.d2, dark ? '#d62828' : '#1b8a3a');
      const am = ((i * 18 - 90) * Math.PI) / 180;
      label(g, String(ORDER[i]), C.x + Math.cos(am) * (R + 14), C.y + Math.sin(am) * (R + 14), 13, '#fff', 'center', 700);
    }
    circle(g, C.x, C.y, RINGS.outer, '#1b8a3a');
    circle(g, C.x, C.y, RINGS.bull, '#d62828');
    g.strokeStyle = '#c0c0c0aa';
    g.lineWidth = 0.8;
    for (const r of [RINGS.outer, RINGS.t1, RINGS.t2, RINGS.d1, RINGS.d2]) {
      g.beginPath();
      g.arc(C.x, C.y, r, 0, Math.PI * 2);
      g.stroke();
    }
    // Darts in the board.
    for (const d of darts) {
      const s = lerp(2.4, 1, d.t);
      g.save();
      g.translate(d.x, d.y);
      g.strokeStyle = '#9ca3af';
      g.lineWidth = 2 * s;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(6 * s, 16 * s);
      g.stroke();
      g.fillStyle = turn === 0 ? '#4dabf7' : '#ff6b6b';
      g.beginPath();
      g.moveTo(6 * s, 14 * s);
      g.lineTo(12 * s, 24 * s);
      g.lineTo(2 * s, 22 * s);
      g.fill();
      g.restore();
      circle(g, d.x, d.y, 1.8, '#fff');
    }
    if (phase === 'aim' || phase === 'bot') {
      const s = phase === 'aim' ? sway(1) : sway(0.3);
      const x = aim.x + s.x;
      const y = aim.y + s.y;
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, 9, 0, Math.PI * 2);
      g.moveTo(x - 15, y);
      g.lineTo(x + 15, y);
      g.moveTo(x, y - 15);
      g.lineTo(x, y + 15);
      g.stroke();
      circle(g, x, y, 2, '#ffd43b');
      if (phase === 'aim') {
        const sc = dartScore(x - C.x, y - C.y);
        label(g, sc.text, x + 24, y - 18, 13, '#ffd43b', 'left');
      }
    }
    if (phase === 'ready') {
      label(g, 'Press and hold to aim', W / 2, 440, 16);
      label(g, `${3 - darts.length} dart${darts.length === 2 ? '' : 's'} left`, W / 2, 466, 13, '#cbd5e1', 'center', 600);
    }
    if (darts.length) label(g, darts.map((d) => d.text).join('  ·  '), W / 2, H - 24, 16, '#ffd43b');
  }

  start();
  return () => {
    stopLoop();
    stopInput();
    t.clear();
  };
}

export const darts: SportDef = {
  ...sportMeta('darts')!,
  how: [
    '🎯 5 rounds, 3 darts each round, taking turns. Highest total wins.',
    '👆 Press and hold to aim, drag to move, let go to throw. Your hand wobbles a little!',
    '🔴 The thin outer ring scores double, the inner ring scores treble. Treble 20 is 60!',
    '🎯 The green ring round the middle is 25, and the red bullseye is 50.',
  ],
  aspect: 1.4,
  run,
};
