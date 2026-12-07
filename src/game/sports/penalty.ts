/**
 * Penalty Shootout: 5 kicks each, taking turns. On your kick, swipe the ball at the goal (a faster
 * swipe goes higher; too fast goes over the bar). On theirs, tap where your keeper should dive.
 * Still level after 5? Sudden death.
 */
import { circle, clamp, dist, ease, emoji, figure, gauss, label, lerp, onPointer, pick, rand, setupCanvas, shadow, startLoop, timers, type SportCtx, type SportDef } from './core';
import { sportMeta } from './list';

const GOAL = { l: 70, r: 290, top: 62, line: 170 };
const SPOT = { x: 180, y: 400 };
const REACH_X = 118;
const REACH_Y = 108;
const SAVE_R = 34;

type Shot = { tx: number; ty: number; dur: number };
type Phase = 'aim' | 'runup' | 'flight' | 'after' | 'done';

/** Did a shot at (tx,ty) go in the goal frame? */
export const onTarget = (tx: number, ty: number) => tx > GOAL.l + 8 && tx < GOAL.r - 8 && ty > GOAL.top + 8 && ty <= GOAL.line;

/** Shootout over? (5 each, then sudden death). Kicks alternate, side 0 first. */
export function shootoutOver(marks: [boolean[], boolean[]]): boolean {
  const [a, b] = marks;
  const ga = a.filter(Boolean).length;
  const gb = b.filter(Boolean).length;
  if (a.length <= 5 && b.length <= 5) {
    if (ga + (5 - a.length) < gb) return true;
    if (gb + (5 - b.length) < ga) return true;
    if (a.length === 5 && b.length === 5) return ga !== gb;
    return false;
  }
  return a.length === b.length && ga !== gb;
}

/** Computer's shot. */
function botShot(level: 'easy' | 'hard', keeperDived: number | null): Shot {
  const hard = level === 'hard';
  let side = pick([-1, 1]);
  // If you dived early, a hard shooter goes the other way.
  if (hard && keeperDived != null && Math.abs(keeperDived - 180) > 20) side = keeperDived > 180 ? -1 : 1;
  const off = Math.random() < (hard ? 0.08 : 0.14);
  const dx = hard ? rand(55, 104) : rand(0, 95);
  const h = hard ? rand(12, 98) : rand(8, 80);
  let tx = 180 + side * dx;
  let ty = GOAL.line - h;
  if (off) {
    if (Math.random() < 0.5) tx = 180 + side * rand(112, 135);
    else ty = GOAL.top - rand(6, 30);
  }
  return { tx, ty, dur: hard ? 0.6 : 0.76 };
}

/** Where a computer keeper dives for a shot at (tx,ty). */
function botDive(level: 'easy' | 'hard', tx: number, ty: number): { x: number; y: number } {
  const zone = (x: number) => (x < 135 ? -1 : x > 225 ? 1 : 0);
  const right = Math.random() < (level === 'hard' ? 0.52 : 0.36);
  let z = zone(tx);
  if (!right) z = pick([-1, 0, 1].filter((v) => v !== z));
  const x = right ? tx + gauss(10) : 180 + z * rand(45, 105);
  const y = right ? ty + gauss(8) : GOAL.line - rand(10, 90);
  return reach(x, y);
}

function reach(x: number, y: number) {
  return { x: clamp(x, 180 - REACH_X, 180 + REACH_X), y: clamp(y, GOAL.line - REACH_Y, GOAL.line - 10) };
}

function run(ctx: SportCtx): () => void {
  const { canvas, W, H, level, sides, sfx } = ctx;
  const g = setupCanvas(canvas, W, H);
  const t = timers();
  const marks: [boolean[], boolean[]] = [[], []];
  let phase: Phase = 'aim';
  let shooter: 0 | 1 = 0;
  let shot: Shot | null = null;
  let flightT = 0;
  let result: 'goal' | 'save' | 'miss' | null = null;
  // Keeper: rest at the centre, dives to a point.
  const keeper = { x: 180, y: GOAL.line - 10, fromX: 180, fromY: GOAL.line - 10, toX: 180, toY: GOAL.line - 10, t: 1, dur: 0.34 };
  let earlyDive: number | null = null;
  let runT = 0;
  let swipe: { x: number; y: number; t: number; pts: { x: number; y: number }[] } | null = null;
  let flash = '';
  const crowd = Array.from({ length: 140 }, () => ({ x: rand(0, W), y: rand(4, 48), c: pick(['#f87171', '#facc15', '#60a5fa', '#f472b6', '#a3e635', '#fff']) }));

  const hud = () => {
    const goals = marks.map((m) => m.filter(Boolean).length);
    const dots = (m: boolean[]) => [...m.map((x) => (x ? '✅' : '❌')), ...Array(Math.max(0, 5 - m.length)).fill('⚪')];
    let status = '';
    let sub = '';
    if (phase === 'aim') {
      status = 'Your kick — swipe the ball at the goal';
      sub = 'A faster swipe shoots higher. Too fast goes over the bar!';
    } else if (phase === 'runup' || (phase === 'flight' && shooter === 1)) {
      status = `${sides[1].name} is shooting — tap where to dive!`;
      sub = 'Tap inside the goal to send your keeper there.';
    } else if (phase === 'flight') status = '⚽ …';
    else if (phase === 'after') status = flash;
    ctx.hud({ status, sub, scores: [String(goals[0]), String(goals[1])], marks: [dots(marks[0]), dots(marks[1])], turn: phase === 'done' ? null : shooter });
  };

  const diveTo = (x: number, y: number, dur: number) => {
    const p = reach(x, y);
    Object.assign(keeper, { fromX: keeper.x, fromY: keeper.y, toX: p.x, toY: p.y, t: 0, dur });
  };

  const kick = (s: Shot) => {
    shot = s;
    flightT = 0;
    phase = 'flight';
    sfx.punch();
    if (shooter === 0) {
      const d = botDive(level, s.tx, s.ty);
      t.after(rand(0.04, 0.12), () => diveTo(d.x, d.y, 0.36));
    }
    hud();
  };

  const nextKick = () => {
    if (shootoutOver(marks)) {
      phase = 'done';
      hud();
      const a = marks[0].filter(Boolean).length;
      const b = marks[1].filter(Boolean).length;
      t.after(0.4, () => ctx.end({ scores: [a, b], winner: a > b ? 0 : b > a ? 1 : null, line: `${a} – ${b} on penalties` }));
      return;
    }
    shooter = marks[0].length > marks[1].length ? 1 : 0;
    Object.assign(keeper, { x: 180, y: GOAL.line - 10, fromX: 180, fromY: GOAL.line - 10, toX: 180, toY: GOAL.line - 10, t: 1 });
    shot = null;
    result = null;
    earlyDive = null;
    if (shooter === 0) {
      phase = 'aim';
      if (ctx.auto) t.after(0.5, () => kick({ ...botShot('hard', null), dur: 0.55 }));
    } else {
      phase = 'runup';
      runT = 0;
      if (ctx.auto) t.after(rand(0.9, 1.3), () => earlyDive == null && phase !== 'after' && tapDive(rand(80, 280), rand(80, 160)));
    }
    hud();
  };

  const tapDive = (x: number, y: number) => {
    if (earlyDive != null) return;
    earlyDive = x;
    diveTo(x, y, 0.32);
    sfx.whoosh();
  };

  const finish = () => {
    if (!shot) return;
    const { tx, ty } = shot;
    const inFrame = onTarget(tx, ty);
    const saved = inFrame && dist(keeper.x, keeper.y - 12, tx, ty) < SAVE_R;
    result = !inFrame ? 'miss' : saved ? 'save' : 'goal';
    marks[shooter].push(result === 'goal');
    const mine = shooter === 0;
    if (result === 'goal') {
      flash = mine ? 'GOAL! ⚽' : `${sides[1].name} scores`;
      mine ? sfx.cheer(true) : sfx.wrong();
    } else if (result === 'save') {
      flash = mine ? 'Saved by the keeper!' : 'What a save! 🧤';
      mine ? sfx.wrong() : sfx.cheer();
    } else {
      flash = mine ? 'Missed the goal!' : `${sides[1].name} missed!`;
      mine ? sfx.wrong() : sfx.cheer();
    }
    phase = 'after';
    hud();
    t.after(1.5, nextKick);
  };

  const stopInput = onPointer(canvas, W, {
    down: (p) => {
      if (ctx.auto) return;
      if (phase === 'aim' && dist(p.x, p.y, SPOT.x, SPOT.y) < 80) swipe = { x: p.x, y: p.y, t: p.t, pts: [p] };
      else if ((phase === 'runup' || phase === 'flight') && shooter === 1 && p.y < GOAL.line + 50) tapDive(p.x, p.y);
    },
    move: (p) => swipe?.pts.push(p),
    up: (p) => {
      if (!swipe || phase !== 'aim') return;
      const s = swipe;
      swipe = null;
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      if (dy > -25) return;
      const time = Math.max(0.05, p.t - s.t);
      const speed = Math.hypot(dx, dy) / time;
      const k = (SPOT.y - GOAL.line) / -dy;
      const tx = SPOT.x + dx * k * 0.95 + gauss(4);
      const hf = (speed - 400) / 2100;
      const ty = GOAL.line - clamp(hf, 0, 1.4) * 125 + gauss(4);
      kick({ tx, ty, dur: 0.58 });
    },
  });

  const stopLoop = startLoop((dt) => {
    if (phase === 'runup') {
      runT += dt;
      if (runT > 1.05) kick(botShot(level, earlyDive));
    }
    if (keeper.t < 1) {
      keeper.t = Math.min(1, keeper.t + dt / keeper.dur);
      const e = ease(keeper.t);
      keeper.x = lerp(keeper.fromX, keeper.toX, e);
      keeper.y = lerp(keeper.fromY, keeper.toY, e);
    }
    if (phase === 'flight' && shot) {
      flightT += dt / shot.dur;
      if (flightT >= 1) {
        flightT = 1;
        finish();
      }
    } else if (phase === 'after' && shot && flightT < 1.6) flightT += dt / shot.dur;
    draw();
  });

  function ballPos(): { x: number; y: number; s: number } {
    if (!shot || phase === 'aim' || phase === 'runup') return { x: SPOT.x, y: SPOT.y, s: 1 };
    const u = Math.min(flightT, 1);
    const hgt = Math.max(0, GOAL.line - shot.ty);
    let x = lerp(SPOT.x, shot.tx, u);
    let y = lerp(SPOT.y, shot.ty, u) - Math.sin(Math.PI * u) * (14 + hgt * 0.25);
    let s = lerp(1, 0.52, u);
    if (flightT > 1) {
      const v = flightT - 1;
      if (result === 'save') {
        x += (shot.tx > keeper.x ? 1 : -1) * v * 160;
        y += v * 120;
        s = 0.52 + v * 0.3;
      } else if (result === 'goal') {
        y += Math.min(v * 60, 14);
      } else {
        x += (shot.tx - SPOT.x) * v * 0.6;
        y -= v * 40;
        s = 0.52 - v * 0.15;
      }
    }
    return { x, y, s };
  }

  function draw() {
    // Stadium and crowd.
    const sky = g.createLinearGradient(0, 0, 0, 150);
    sky.addColorStop(0, '#0b1230');
    sky.addColorStop(1, '#1d2b5c');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, 150);
    for (const c of crowd) circle(g, c.x, c.y, 2.2, c.c);
    g.fillStyle = '#0e1a3a';
    g.fillRect(0, 50, W, 12);
    // Pitch with stripes.
    for (let i = 0; i < 9; i++) {
      g.fillStyle = i % 2 ? '#2f9e44' : '#37b24d';
      const y0 = 62 + i * ((H - 62) / 9);
      g.fillRect(0, y0, W, (H - 62) / 9 + 1);
    }
    g.strokeStyle = '#ffffffcc';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, GOAL.line);
    g.lineTo(W, GOAL.line);
    g.moveTo(30, GOAL.line);
    g.lineTo(18, 270);
    g.lineTo(342, 270);
    g.lineTo(330, GOAL.line);
    g.stroke();
    circle(g, SPOT.x, SPOT.y + 3, 3, '#fff');
    // Net.
    g.fillStyle = '#ffffff14';
    g.fillRect(GOAL.l, GOAL.top, GOAL.r - GOAL.l, GOAL.line - GOAL.top);
    g.strokeStyle = '#ffffff3a';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = GOAL.l; x <= GOAL.r; x += 11) {
      g.moveTo(x, GOAL.top);
      g.lineTo(x, GOAL.line);
    }
    for (let y = GOAL.top; y <= GOAL.line; y += 11) {
      g.moveTo(GOAL.l, y);
      g.lineTo(GOAL.r, y);
    }
    g.stroke();
    const b = ballPos();
    const ballBehind = phase === 'after' && result === 'goal';
    if (ballBehind) drawBall(b);
    // Keeper.
    const kShirt = shooter === 0 ? '#f59f00' : '#7950f2';
    const lean = (keeper.x - 180) / REACH_X;
    g.save();
    g.translate(keeper.x, keeper.y + 10);
    g.rotate(lean * 0.9);
    figure(g, 0, 0, 1.45, kShirt, '#c98b5e', keeper.y < GOAL.line - 30 ? 1 : 0.4);
    emoji(g, '🧤', -15, -30, 13);
    emoji(g, '🧤', 15, -30, 13);
    g.restore();
    // Posts and bar.
    g.fillStyle = '#fff';
    g.fillRect(GOAL.l - 4, GOAL.top - 4, 4, GOAL.line - GOAL.top + 4);
    g.fillRect(GOAL.r, GOAL.top - 4, 4, GOAL.line - GOAL.top + 4);
    g.fillRect(GOAL.l - 4, GOAL.top - 4, GOAL.r - GOAL.l + 8, 4);
    // Kicker.
    if (shooter === 1 && (phase === 'runup' || phase === 'flight' || phase === 'after')) {
      const u = phase === 'runup' ? Math.min(1, runT / 1.05) : 1;
      figure(g, lerp(120, 160, u), lerp(470, 418, u), 1.5, '#e03131');
    } else if (shooter === 0) figure(g, 150, 430, 1.5, '#1971c2', '#c98b5e', phase === 'flight' ? 0.6 : 0);
    if (!ballBehind) drawBall(b);
    // Swipe trail.
    if (swipe && swipe.pts.length > 1) {
      g.strokeStyle = '#ffffffaa';
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath();
      swipe.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.stroke();
    }
    if (phase === 'aim' && !swipe) {
      const k = (performance.now() / 600) % 1;
      g.globalAlpha = 1 - k;
      label(g, '⬆', SPOT.x, SPOT.y - 40 - k * 30, 26, '#fff');
      g.globalAlpha = 1;
    }
    if (phase === 'after') label(g, result === 'goal' ? 'GOAL!' : result === 'save' ? 'SAVED!' : 'MISS!', W / 2, 250, 40, result === 'goal' ? '#ffd43b' : '#fff');
  }

  function drawBall(b: { x: number; y: number; s: number }) {
    if (phase !== 'aim' && phase !== 'runup') shadow(g, b.x, Math.max(b.y, lerp(SPOT.y, GOAL.line, Math.min(1, flightT))) + 10 * b.s, 11 * b.s, 4 * b.s, 0.25);
    else shadow(g, b.x, b.y + 11, 12, 4);
    emoji(g, '⚽', b.x, b.y, 28 * b.s, flightT * 9);
  }

  nextKick();
  return () => {
    stopLoop();
    stopInput();
    t.clear();
  };
}

export const penalty: SportDef = {
  ...sportMeta('penalty')!,
  how: [
    '⚽ You take a kick, then they take a kick — 5 each.',
    '👆 Your kick: swipe from the ball towards the goal. A faster swipe shoots higher, but too fast goes over the bar.',
    '🧤 Their kick: tap inside the goal to make your keeper dive there. Dive too early and a clever shooter goes the other way!',
    '🔁 Still level after 5 kicks? Sudden death — one kick each until someone misses.',
  ],
  aspect: 1.3,
  run,
};
