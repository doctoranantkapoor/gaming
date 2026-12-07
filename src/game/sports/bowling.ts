/**
 * Bowling: 5 frames each, taking turns, with real strike and spare scoring. Touch the ball to move
 * it along the line, then swipe up to roll it. Curve your swipe to make the ball hook into the pins.
 */
import { circle, clamp, gauss, label, lerp, onPointer, rand, rrect, setupCanvas, startLoop, timers, type SportCtx, type SportDef } from './core';
import { sportMeta } from './list';

export const FRAMES = 5;
const LANE = { l: 105, r: 255 };
const GUTTER = 15;
const START_Y = 520;
const PIT_Y = 30;
const BALL_R = 11;
const PIN_R = 6.5;
const HEAD = { x: 180, y: 150 };
const SPACING = 30;
const ROW = 26;
const DT = 1 / 240;

export const PIN_SPOTS: { x: number; y: number }[] = [];
for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) PIN_SPOTS.push({ x: HEAD.x + (i - row / 2) * SPACING, y: HEAD.y - row * ROW });

/** Running totals for each frame (null while a frame is waiting for bonus balls). */
export function frameTotals(rolls: number[], frames = FRAMES): (number | null)[] {
  const out: (number | null)[] = [];
  let i = 0;
  let total = 0;
  for (let f = 0; f < frames; f++) {
    if (i >= rolls.length) break;
    const last = f === frames - 1;
    if (rolls[i] === 10 && !last) {
      if (rolls[i + 2] == null) {
        out.push(null);
        break;
      }
      total += 10 + rolls[i + 1] + rolls[i + 2];
      i += 1;
    } else if (!last) {
      if (rolls[i + 1] == null) break;
      if (rolls[i] + rolls[i + 1] === 10) {
        if (rolls[i + 2] == null) {
          out.push(null);
          break;
        }
        total += 10 + rolls[i + 2];
      } else total += rolls[i] + rolls[i + 1];
      i += 2;
    } else {
      const a = rolls[i];
      const b = rolls[i + 1];
      if (b == null) break;
      if (a === 10 || a + b === 10) {
        const c = rolls[i + 2];
        if (c == null) {
          out.push(null);
          break;
        }
        total += a + b + c;
      } else total += a + b;
      i += 3;
    }
    out.push(total);
  }
  return out;
}

/** Is a player's game finished, and how many balls into the current frame are they? */
export function frameState(rolls: number[], frames = FRAMES): { frame: number; ball: number; done: boolean; fresh: boolean } {
  let i = 0;
  for (let f = 0; f < frames; f++) {
    const last = f === frames - 1;
    if (i >= rolls.length) return { frame: f, ball: 0, done: false, fresh: true };
    if (!last) {
      if (rolls[i] === 10) {
        i += 1;
        continue;
      }
      if (i + 1 >= rolls.length) return { frame: f, ball: 1, done: false, fresh: false };
      i += 2;
    } else {
      const a = rolls[i];
      const b = rolls[i + 1];
      if (b == null) return { frame: f, ball: 1, done: false, fresh: a === 10 };
      if (a === 10 || a + b === 10) {
        if (rolls[i + 2] == null) return { frame: f, ball: 2, done: false, fresh: b === 10 || a + b === 10 || (a === 10 && b === 10) };
      }
      return { frame: f, ball: 3, done: true, fresh: false };
    }
  }
  return { frame: frames, ball: 0, done: true, fresh: false };
}

/* ---------------- physics ---------------- */

export interface Pin {
  x: number;
  y: number;
  vx: number;
  vy: number;
  down: boolean;
  gone: boolean;
  hx: number;
  hy: number;
}
export interface Lane {
  ball: { x: number; y: number; vx: number; vy: number; spin: number; gutter: boolean; done: boolean };
  pins: Pin[];
  time: number;
}

export function newLane(standing: boolean[], x: number, vx: number, vy: number, spin: number): Lane {
  return {
    ball: { x, y: START_Y, vx, vy, spin, gutter: false, done: false },
    pins: PIN_SPOTS.map((p, i) => ({ x: p.x, y: p.y, vx: 0, vy: 0, down: !standing[i], gone: !standing[i], hx: p.x, hy: p.y })),
    time: 0,
  };
}

function collide(a: { x: number; y: number; vx: number; vy: number }, ma: number, b: { x: number; y: number; vx: number; vy: number }, mb: number, r: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d >= r || d === 0) return false;
  const nx = dx / d;
  const ny = dy / d;
  const overlap = r - d;
  a.x -= nx * overlap * (mb / (ma + mb));
  a.y -= ny * overlap * (mb / (ma + mb));
  b.x += nx * overlap * (ma / (ma + mb));
  b.y += ny * overlap * (ma / (ma + mb));
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel > 0) return true;
  const j = (-(1 + 0.75) * rel) / (1 / ma + 1 / mb);
  a.vx -= (j / ma) * nx;
  a.vy -= (j / ma) * ny;
  b.vx += (j / mb) * nx;
  b.vy += (j / mb) * ny;
  return true;
}

/** Move the lane on by one small step. Returns true when everything has stopped. */
export function stepLane(L: Lane): boolean {
  const b = L.ball;
  L.time += DT;
  if (!b.done) {
    if (!b.gutter) {
      // Hook: the ball curves more as it gets further down the lane.
      if (b.y < 400) b.vx += b.spin * DT;
      if (b.x - BALL_R < LANE.l || b.x + BALL_R > LANE.r) {
        b.gutter = true;
        b.x = b.x < 180 ? LANE.l - GUTTER / 2 : LANE.r + GUTTER / 2;
        b.vx = 0;
      }
    }
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    if (b.y < PIT_Y) b.done = true;
  }
  let moving = !b.done;
  for (const p of L.pins) {
    if (p.gone) continue;
    if (!b.done && !b.gutter && collide(b, 6, p, 1, BALL_R + PIN_R)) p.down = true;
    p.x += p.vx * DT;
    p.y += p.vy * DT;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 0) {
      const k = Math.max(0, sp - 160 * DT) / sp;
      p.vx *= k;
      p.vy *= k;
    }
    if (p.x < LANE.l - GUTTER + PIN_R || p.x > LANE.r + GUTTER - PIN_R) {
      p.vx = -p.vx * 0.45;
      p.x = clamp(p.x, LANE.l - GUTTER + PIN_R, LANE.r + GUTTER - PIN_R);
      p.down = true;
    }
    if (p.y < PIT_Y || p.y > 260) p.gone = p.down = true;
    if (Math.hypot(p.x - p.hx, p.y - p.hy) > 3.5) p.down = true;
    if (sp > 6) moving = true;
  }
  for (let i = 0; i < L.pins.length; i++) {
    const a = L.pins[i];
    if (a.gone) continue;
    for (let j = i + 1; j < L.pins.length; j++) {
      const c = L.pins[j];
      if (c.gone) continue;
      if (collide(a, 1, c, 1, PIN_R * 2)) {
        if (Math.hypot(a.vx, a.vy) > 25) c.down = true;
        if (Math.hypot(c.vx, c.vy) > 25) a.down = true;
      }
    }
  }
  return !moving || L.time > 6;
}

export function simulate(standing: boolean[], x: number, vx: number, vy: number, spin: number): Lane {
  const L = newLane(standing, x, vx, vy, spin);
  while (!stepLane(L));
  return L;
}

const knocked = (L: Lane, standing: boolean[]) => L.pins.filter((p, i) => standing[i] && p.down).length;

/** Computer's roll: aim for the pocket (or the pins left standing), with a wobble. */
export function botRoll(standing: boolean[], level: 'easy' | 'hard'): { x: number; vx: number; vy: number; spin: number } {
  const left = PIN_SPOTS.filter((_, i) => standing[i]);
  const full = left.length === 10;
  const targetX = full ? HEAD.x + 9 : left.reduce((s, p) => s + p.x, 0) / left.length;
  const x = full ? rand(200, 228) : clamp(targetX + rand(-20, 20), LANE.l + 14, LANE.r - 14);
  const spin = full ? -rand(55, 80) : rand(-20, 20);
  const vy = -rand(430, 520);
  // Find the sideways speed that reaches the target (the path bends smoothly, so halve the range).
  let lo = -120;
  let hi = 120;
  for (let k = 0; k < 18; k++) {
    const mid = (lo + hi) / 2;
    const L = newLane(Array(10).fill(false), x, mid, vy, spin);
    while (L.ball.y > HEAD.y + 2 && !L.ball.done && !L.ball.gutter) stepLane(L);
    if (L.ball.gutter ? L.ball.x < 180 : L.ball.x < targetX) lo = mid;
    else hi = mid;
  }
  const sd = level === 'hard' ? 2.2 : 6.5;
  return { x, vx: (lo + hi) / 2 + gauss(sd), vy, spin: spin + gauss(level === 'hard' ? 3 : 9) };
}

/* ---------------- game ---------------- */

function run(ctx: SportCtx): () => void {
  const { canvas, W, H, sides, sfx } = ctx;
  const g = setupCanvas(canvas, W, H);
  const t = timers();
  const rolls: [number[], number[]] = [[], []];
  let turn: 0 | 1 = 0;
  let standing = Array(10).fill(true);
  let lane: Lane | null = null;
  let ballX = 180;
  let phase: 'place' | 'bot' | 'rolling' | 'after' | 'done' = 'place';
  let swipe: { pts: { x: number; y: number; t: number }[] } | null = null;
  let moving = false;
  let flash = '';
  let acc = 0;

  const totals = (i: 0 | 1) => {
    const ts = frameTotals(rolls[i]).filter((x): x is number => x != null);
    return ts.length ? ts[ts.length - 1] : 0;
  };
  const marksFor = (i: 0 | 1) => {
    const out: string[] = [];
    let k = 0;
    const r = rolls[i];
    for (let f = 0; f < FRAMES && k < r.length; f++) {
      const last = f === FRAMES - 1;
      if (r[k] === 10 && !last) {
        out.push('❎');
        k++;
      } else if (!last) {
        out.push(r[k + 1] == null ? `${r[k]}` : r[k] + r[k + 1] === 10 ? `${r[k]}/` : `${r[k]}${r[k + 1]}`);
        k += 2;
      } else {
        out.push(r.slice(k, k + 3).map((v, j, a) => (v === 10 ? 'X' : j > 0 && a[j - 1] !== 10 && a[j - 1] + v === 10 ? '/' : String(v))).join(''));
        k += 3;
      }
    }
    while (out.length < FRAMES) out.push('⚪');
    return out.map((s) => ` ${s} `);
  };

  const hud = () => {
    const fs = frameState(rolls[turn]);
    let status = '';
    if (phase === 'place') status = ctx.friend ? `${sides[turn].name} — swipe up to roll` : 'Your roll — swipe up to roll the ball';
    else if (phase === 'bot') status = `${sides[1].name} is rolling…`;
    else if (phase === 'after') status = flash;
    else status = '🎳 …';
    ctx.hud({
      status,
      sub: `Frame ${Math.min(FRAMES, fs.frame + 1)} of ${FRAMES} · ball ${fs.ball + 1} · drag the ball sideways first, curve your swipe to hook`,
      scores: [String(totals(0)), String(totals(1))],
      marks: [marksFor(0), marksFor(1)],
      turn: phase === 'done' ? null : turn,
    });
  };

  const roll = (x: number, vx: number, vy: number, spin: number) => {
    lane = newLane(standing, x, vx, vy, spin);
    phase = 'rolling';
    moving = true;
    sfx.whoosh();
    hud();
  };

  const afterRoll = () => {
    if (!lane) return;
    const n = knocked(lane, standing);
    const before = standing.filter(Boolean).length;
    rolls[turn].push(n);
    const fs = frameState(rolls[turn]);
    const strike = n === 10 && before === 10;
    const spare = !strike && n === before && n > 0;
    flash = strike ? 'STRIKE! 🎳' : spare ? 'Spare! 🙌' : lane.ball.gutter && n === 0 ? 'Gutter ball!' : `${n} pin${n === 1 ? '' : 's'}`;
    strike || spare ? sfx.cheer(strike) : n === 0 ? sfx.wrong() : sfx.hit();
    phase = 'after';
    // Pins left for the next ball in this frame.
    const nextStanding = lane.pins.map((p, i) => standing[i] && !p.down);
    hud();
    t.after(1.4, () => {
      if (fs.done || fs.fresh || fs.ball === 0) standing = Array(10).fill(true);
      else standing = nextStanding;
      if (fs.done || fs.ball === 0) {
        // This player's frame is over: switch players (or finish the game).
        const a = frameState(rolls[0]);
        const b = frameState(rolls[1]);
        if (a.done && b.done) return finish();
        turn = a.frame > b.frame || (a.done && !b.done) ? 1 : 0;
        standing = Array(10).fill(true);
      }
      lane = null;
      begin();
    });
  };

  const finish = () => {
    phase = 'done';
    hud();
    const a = totals(0);
    const b = totals(1);
    t.after(0.4, () => ctx.end({ scores: [a, b], winner: a > b ? 0 : b > a ? 1 : null, line: `${a} – ${b} pins after ${FRAMES} frames` }));
  };

  const begin = () => {
    ballX = 180;
    if (sides[turn].bot || ctx.auto) {
      phase = 'bot';
      const r = botRoll(standing, sides[turn].bot ? ctx.level : 'hard');
      let k = 0;
      const step = () => {
        k = Math.min(1, k + 0.1);
        ballX = lerp(180, r.x, k);
        if (k < 1) t.after(0.04, step);
        else t.after(0.35, () => roll(r.x, r.vx, r.vy, r.spin));
      };
      t.after(0.5, step);
    } else phase = 'place';
    hud();
  };

  const stopInput = onPointer(canvas, W, {
    down: (p) => {
      if (phase !== 'place' || ctx.auto) return;
      swipe = { pts: [p] };
    },
    move: (p) => {
      if (!swipe || phase !== 'place') return;
      swipe.pts.push(p);
      const s0 = swipe.pts[0];
      // Mostly sideways near the line: move the ball.
      if (Math.abs(p.y - s0.y) < 24 && p.y > 440) ballX = clamp(p.x, LANE.l + BALL_R + 2, LANE.r - BALL_R - 2);
    },
    up: (p) => {
      if (!swipe || phase !== 'place') return;
      const pts = swipe.pts;
      swipe = null;
      // Use the upward part of the swipe.
      const startI = pts.findIndex((q) => q.y < pts[0].y - 12);
      if (startI < 0) return;
      const s = pts[Math.max(0, startI - 1)];
      const dy = p.y - s.y;
      const dx = p.x - s.x;
      if (dy > -40) return;
      const time = Math.max(0.06, p.t - s.t);
      const speed = clamp(Math.hypot(dx, dy) / time, 250, 1600);
      const vy = -lerp(380, 560, (speed - 250) / 1350);
      const vx = clamp((dx / -dy) * -vy * 0.85, -140, 140);
      // Curve: how far the middle of the swipe bulged away from a straight line.
      const mid = pts[Math.floor((startI + pts.length - 1) / 2)] ?? s;
      const len = Math.hypot(dx, dy) || 1;
      const bulge = ((mid.x - s.x) * -dy - (mid.y - s.y) * -dx) / len;
      const spin = clamp(-bulge * 2.6, -110, 110);
      roll(ballX, vx, vy, spin);
    },
  });

  const stopLoop = startLoop((dt) => {
    if (lane && phase === 'rolling') {
      acc += dt;
      while (acc >= DT && moving) {
        acc -= DT;
        const before = lane.pins.filter((q) => q.down).length;
        moving = !stepLane(lane);
        if (lane.pins.filter((q) => q.down).length > before) sfx.punch();
      }
      if (!moving) {
        acc = 0;
        afterRoll();
      }
    }
    draw();
  });

  function draw() {
    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, W, H);
    // Gutters.
    rrect(g, LANE.l - GUTTER, 0, LANE.r - LANE.l + GUTTER * 2, H, 6);
    g.fillStyle = '#1f2937';
    g.fill();
    // Lane boards.
    const wood = g.createLinearGradient(LANE.l, 0, LANE.r, 0);
    wood.addColorStop(0, '#d9a066');
    wood.addColorStop(0.5, '#f0c38e');
    wood.addColorStop(1, '#d9a066');
    g.fillStyle = wood;
    g.fillRect(LANE.l, 0, LANE.r - LANE.l, H);
    g.strokeStyle = '#00000014';
    g.lineWidth = 1;
    for (let x = LANE.l; x <= LANE.r; x += 8) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, H);
      g.stroke();
    }
    // Pit.
    g.fillStyle = '#0b0b12';
    g.fillRect(LANE.l - GUTTER, 0, LANE.r - LANE.l + GUTTER * 2, PIT_Y);
    // Arrows and dots.
    for (let i = 0; i < 7; i++) {
      const x = LANE.l + 21 + i * 18;
      const y = 360 + Math.abs(i - 3) * 10;
      g.fillStyle = '#7c2d12aa';
      g.beginPath();
      g.moveTo(x, y - 8);
      g.lineTo(x - 4, y + 4);
      g.lineTo(x + 4, y + 4);
      g.fill();
    }
    g.fillStyle = '#ef4444';
    g.fillRect(LANE.l, 500, LANE.r - LANE.l, 3);
    // Pin spots.
    for (const s of PIN_SPOTS) circle(g, s.x, s.y, 2, '#00000025');
    // Pins.
    const pins = lane ? lane.pins : PIN_SPOTS.map((p, i) => ({ x: p.x, y: p.y, down: !standing[i], gone: !standing[i] }) as Pin);
    for (const p of pins) {
      if (p.gone && !lane) continue;
      if (p.gone && p.y < PIT_Y) continue;
      if (p.down) {
        g.save();
        g.translate(p.x, p.y);
        g.rotate((p.x * 7) % 3);
        rrect(g, -PIN_R, -PIN_R * 0.6, PIN_R * 2.6, PIN_R * 1.2, 4);
        g.fillStyle = '#e5e7eb';
        g.fill();
        g.fillStyle = '#ef4444';
        g.fillRect(PIN_R * 0.4, -PIN_R * 0.6, 3, PIN_R * 1.2);
        g.restore();
      } else {
        circle(g, p.x + 1.5, p.y + 2, PIN_R, '#0005');
        circle(g, p.x, p.y, PIN_R, '#fafafa');
        g.strokeStyle = '#ef4444';
        g.lineWidth = 1.8;
        g.beginPath();
        g.arc(p.x, p.y, PIN_R - 2.2, 0, Math.PI * 2);
        g.stroke();
        circle(g, p.x, p.y, 2, '#fff');
      }
    }
    // Ball.
    const b = lane ? lane.ball : { x: ballX, y: START_Y };
    if (!(lane && lane.ball.done)) {
      const col = turn === 0 ? '#2563eb' : '#dc2626';
      circle(g, b.x + 2, b.y + 3, BALL_R, '#0006');
      const grd = g.createRadialGradient(b.x - 3, b.y - 4, 2, b.x, b.y, BALL_R);
      grd.addColorStop(0, '#ffffffaa');
      grd.addColorStop(0.3, col);
      grd.addColorStop(1, '#0f172a');
      circle(g, b.x, b.y, BALL_R, grd as unknown as string);
      const rot = lane ? lane.time * 9 : 0;
      for (let k = 0; k < 3; k++) circle(g, b.x + Math.cos(rot + k * 0.6) * 4, b.y + Math.sin(rot + k * 0.6) * 4 - 2, 1.4, '#0b0b12');
    }
    // Swipe trail and hint.
    if (swipe && swipe.pts.length > 1) {
      g.strokeStyle = '#ffffffaa';
      g.lineWidth = 4;
      g.lineCap = 'round';
      g.beginPath();
      swipe.pts.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
      g.stroke();
    }
    if (phase === 'place' && !swipe) {
      const k = (performance.now() / 700) % 1;
      g.globalAlpha = 1 - k;
      label(g, '⬆', ballX, START_Y - 30 - k * 30, 24);
      g.globalAlpha = 1;
      label(g, '⬅ drag ➡', ballX, START_Y + 30, 11, '#fff', 'center', 700);
    }
    // Side panel: pins left.
    const left = lane ? lane.pins.filter((p) => !p.down).length : standing.filter(Boolean).length;
    label(g, `${left}`, 60, 120, 30, '#fff');
    label(g, 'pins up', 60, 146, 11, '#94a3b8', 'center', 600);
    if (phase === 'after') label(g, flash, W / 2, 260, 26, flash.startsWith('STRIKE') ? '#ffd43b' : '#fff');
  }

  begin();
  return () => {
    stopLoop();
    stopInput();
    t.clear();
  };
}

export const bowling: SportDef = {
  ...sportMeta('bowling')!,
  how: [
    '🎳 5 frames each, taking turns. Knock down all 10 pins with your first ball for a STRIKE, or with two balls for a SPARE.',
    '⬅➡ Drag the ball along the red line to choose where it starts.',
    '⬆ Swipe up to roll. A faster swipe rolls faster.',
    '↪️ Curve your swipe to make the ball hook — aim just right of the front pin for a strike!',
    '➕ Strikes and spares get bonus points from your next balls.',
  ],
  aspect: 1.6,
  run,
};
