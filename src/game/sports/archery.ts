/**
 * Archery: 6 arrows each, taking turns. Press and hold to draw the bow — your aim wobbles a little
 * (more if you hold too long). Drag to steady it on the gold, and aim into the wind. Let go to shoot.
 */
import { circle, clamp, dist, gauss, label, lerp, onPointer, rand, rrect, setupCanvas, shadow, startLoop, timers, type SportCtx, type SportDef } from './core';
import { sportMeta } from './list';

const C = { x: 180, y: 205 };
const RING = 11; // ring width
const FACE = RING * 10;
const ARROWS = 6;
const WIND_PX = 26;
const FLIGHT = 0.42;

/** Points for an arrow this far from the middle (10 is the best, 0 is a miss). */
export function arrowScore(d: number): number {
  if (d > FACE) return 0;
  return Math.max(1, 10 - Math.floor(d / RING));
}

function run(ctx: SportCtx): () => void {
  const { canvas, W, H, sides, sfx } = ctx;
  const g = setupCanvas(canvas, W, H);
  const t = timers();
  const scores: [number, number] = [0, 0];
  const marks: [string[], string[]] = [[], []];
  const stuck: { x: number; y: number; side: 0 | 1 }[] = [];
  let turn: 0 | 1 = 0;
  let wind = 0;
  let phase: 'ready' | 'draw' | 'bot' | 'flight' | 'after' | 'done' = 'ready';
  let aim = { x: C.x, y: C.y };
  let hold = 0;
  let clock = 0;
  let last: { x: number; y: number } | null = null;
  let arrow: { fx: number; fy: number; x: number; y: number; t: number; side: 0 | 1 } | null = null;
  let flash = '';
  let shootOff = false;

  const sway = (k: number) => {
    const a = 7 + Math.max(0, hold - 2.5) * 4;
    return { x: (Math.sin(clock * 1.7) * 0.8 + Math.sin(clock * 3.1 + 1) * 0.4) * a * k, y: (Math.cos(clock * 1.3) * 0.7 + Math.sin(clock * 2.6) * 0.5) * a * k };
  };

  const hud = () => {
    const w = wind === 0 ? 'No wind' : `Wind ${wind > 0 ? '→' : '←'} ${Math.abs(wind).toFixed(1)}`;
    let status = '';
    if (phase === 'ready' || phase === 'draw') status = ctx.friend ? `${sides[turn].name} — press, aim, let go` : 'Your arrow — press and hold, aim, let go';
    else if (phase === 'bot') status = `${sides[1].name} is aiming…`;
    else if (phase === 'after') status = flash;
    else status = '🏹 …';
    const pad = (m: string[]) => [...m, ...Array(Math.max(0, ARROWS - m.length)).fill('⚪')];
    ctx.hud({ status, sub: `🌬️ ${w}${shootOff ? ' · Shoot-off: closest to the middle wins!' : ''}`, scores: [String(scores[0]), String(scores[1])], marks: [pad(marks[0]), pad(marks[1])], turn: phase === 'done' ? null : turn });
  };

  const release = (x: number, y: number) => {
    const fx = x + wind * WIND_PX + gauss(1.5);
    const fy = y + gauss(1.5);
    arrow = { fx, fy, x, y, t: 0, side: turn };
    phase = 'flight';
    hold = 0;
    sfx.whoosh();
    hud();
  };

  const botTurn = (lv: 'easy' | 'hard') => {
    phase = 'bot';
    hud();
    const sd = lv === 'hard' ? 7 : 16;
    const tx = C.x - wind * WIND_PX + gauss(sd);
    const ty = C.y + gauss(sd);
    aim = { x: C.x + rand(-40, 40), y: C.y + rand(30, 60) };
    const from = { ...aim };
    let k = 0;
    const step = () => {
      k = Math.min(1, k + 0.06);
      aim = { x: lerp(from.x, tx, k), y: lerp(from.y, ty, k) };
      if (k < 1) t.after(0.03, step);
      else t.after(0.3, () => release(tx, ty));
    };
    t.after(0.4, step);
  };

  const shootOffDist: [number, number] = [0, 0];
  const next = () => {
    const n0 = marks[0].length;
    const n1 = marks[1].length;
    if (n0 >= ARROWS && n1 === n0 && !shootOff) {
      if (scores[0] !== scores[1]) return finish(scores[0] > scores[1] ? 0 : 1, `${scores[0]} – ${scores[1]} points`);
      shootOff = true;
    } else if (shootOff && n0 === n1) {
      const w = shootOffDist[0] < shootOffDist[1] ? 0 : shootOffDist[1] < shootOffDist[0] ? 1 : null;
      return finish(w, `${scores[0]} – ${scores[1]} points · won in the shoot-off`);
    }
    turn = n0 > n1 ? 1 : 0;
    wind = Math.round(rand(-1.6, 1.6) * 10) / 10;
    aim = { x: C.x, y: C.y };
    arrow = null;
    if (sides[turn].bot) botTurn(ctx.level);
    else if (ctx.auto) botTurn('hard');
    else phase = 'ready';
    hud();
  };

  const finish = (w: 0 | 1 | null, line: string) => {
    phase = 'done';
    hud();
    t.after(0.5, () => ctx.end({ scores: [...scores], winner: w, line }));
  };

  const land = () => {
    if (!arrow) return;
    const d = dist(arrow.fx, arrow.fy, C.x, C.y);
    const pts = arrowScore(d);
    if (shootOff) shootOffDist[arrow.side] = d;
    else scores[arrow.side] += pts;
    marks[arrow.side].push(pts === 0 ? '❌' : pts === 10 ? '🎯' : String(pts));
    stuck.push({ x: arrow.fx, y: arrow.fy, side: arrow.side });
    flash = pts === 10 ? 'Bullseye! 10 🎯' : pts === 0 ? 'Missed the target!' : `${pts} points`;
    pts >= 9 ? sfx.cheer(pts === 10) : pts === 0 ? sfx.wrong() : sfx.hit();
    phase = 'after';
    hud();
    t.after(1.1, next);
  };

  const stopInput = onPointer(canvas, W, {
    down: (p) => {
      if (phase !== 'ready' || sides[turn].bot || ctx.auto) return;
      phase = 'draw';
      hold = 0;
      last = p;
      aim = { x: C.x + rand(-25, 25), y: C.y + rand(-25, 25) };
      sfx.tick();
      hud();
    },
    move: (p) => {
      if (phase !== 'draw' || !last) return;
      aim = { x: clamp(aim.x + (p.x - last.x) * 0.7, 20, W - 20), y: clamp(aim.y + (p.y - last.y) * 0.7, 40, 400) };
      last = p;
    },
    up: () => {
      if (phase !== 'draw') return;
      last = null;
      const s = sway(1);
      release(aim.x + s.x, aim.y + s.y);
    },
  });

  const stopLoop = startLoop((dt) => {
    clock += dt;
    if (phase === 'draw') hold += dt;
    if (arrow && phase === 'flight') {
      arrow.t += dt / FLIGHT;
      if (arrow.t >= 1) {
        arrow.t = 1;
        land();
      }
    }
    draw();
  });

  function draw() {
    const sky = g.createLinearGradient(0, 0, 0, 300);
    sky.addColorStop(0, '#60a5fa');
    sky.addColorStop(1, '#bfdbfe');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, 300);
    g.fillStyle = '#86b25e';
    g.beginPath();
    g.moveTo(0, 290);
    for (let x = 0; x <= W; x += 30) g.lineTo(x, 280 + Math.sin(x / 40) * 8);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.fill();
    const grass = g.createLinearGradient(0, 300, 0, H);
    grass.addColorStop(0, '#5c9a3a');
    grass.addColorStop(1, '#3f7a26');
    g.fillStyle = grass;
    g.fillRect(0, 305, W, H - 305);
    // Flag showing the wind.
    g.fillStyle = '#6b7280';
    g.fillRect(36, 120, 3, 170);
    const fl = 30 * (0.35 + Math.min(1, Math.abs(wind) / 1.6) * 0.65);
    const dirn = wind >= 0 ? 1 : -1;
    g.fillStyle = '#ef4444';
    g.beginPath();
    g.moveTo(39, 122);
    for (let i = 0; i <= 6; i++) g.lineTo(39 + dirn * (i / 6) * fl, 122 + Math.sin(clock * 8 + i) * 2);
    g.lineTo(39 + dirn * fl, 138);
    g.lineTo(39, 138);
    g.fill();
    // Stand and target.
    g.strokeStyle = '#7c4a1e';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(C.x - 60, 330);
    g.lineTo(C.x - 20, 260);
    g.moveTo(C.x + 60, 330);
    g.lineTo(C.x + 20, 260);
    g.stroke();
    shadow(g, C.x, 332, 90, 8, 0.25);
    const cols = ['#f8fafc', '#f8fafc', '#111827', '#111827', '#2563eb', '#2563eb', '#dc2626', '#dc2626', '#facc15', '#facc15'];
    circle(g, C.x, C.y, FACE + 5, '#d6c7a1');
    for (let i = 0; i < 10; i++) {
      circle(g, C.x, C.y, FACE - i * RING, cols[i]);
      g.strokeStyle = i === 2 || i === 3 ? '#ffffff55' : '#00000033';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(C.x, C.y, FACE - i * RING, 0, Math.PI * 2);
      g.stroke();
    }
    g.strokeStyle = '#00000044';
    g.beginPath();
    g.arc(C.x, C.y, RING / 2, 0, Math.PI * 2);
    g.stroke();
    // Arrows in the target.
    for (const a of stuck) drawStuck(a.x, a.y, a.side);
    // Flying arrow.
    if (arrow && phase === 'flight') {
      const u = arrow.t;
      const x = lerp(C.x, arrow.fx, u);
      const y = lerp(470, arrow.fy, u) - Math.sin(Math.PI * u) * 30;
      const s = lerp(2.2, 0.9, u);
      g.strokeStyle = '#78350f';
      g.lineWidth = 3 * s;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + 26 * s);
      g.stroke();
      circle(g, x, y + 26 * s, 4 * s, arrow.side === 0 ? '#4dabf7' : '#ff6b6b');
    }
    // Aim reticle.
    if (phase === 'draw' || phase === 'bot') {
      const s = phase === 'draw' ? sway(1) : sway(0.4);
      const x = aim.x + s.x;
      const y = aim.y + s.y;
      g.strokeStyle = phase === 'draw' ? '#fff' : '#ffffffaa';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(x, y, 12, 0, Math.PI * 2);
      g.moveTo(x - 20, y);
      g.lineTo(x - 6, y);
      g.moveTo(x + 6, y);
      g.lineTo(x + 20, y);
      g.moveTo(x, y - 20);
      g.lineTo(x, y - 6);
      g.moveTo(x, y + 6);
      g.lineTo(x, y + 20);
      g.stroke();
      circle(g, x, y, 2.5, '#ef4444');
      if (phase === 'draw' && hold > 2.5) label(g, 'Shoot now — your arm is tired!', W / 2, 372, 14, '#fde68a');
    }
    // Bow.
    const bowY = 470;
    const tension = phase === 'draw' ? Math.min(1, hold * 2) : 0;
    g.strokeStyle = '#7c2d12';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(C.x, bowY + 30, 70, Math.PI * 1.18, Math.PI * 1.82);
    g.stroke();
    g.strokeStyle = '#e5e7eb';
    g.lineWidth = 1.5;
    const ex = 70 * Math.cos(Math.PI * 1.18);
    const ey = 70 * Math.sin(Math.PI * 1.18);
    g.beginPath();
    g.moveTo(C.x + ex, bowY + 30 + ey);
    g.lineTo(C.x, bowY + 2 + tension * 30);
    g.lineTo(C.x - ex, bowY + 30 + ey);
    g.stroke();
    if (phase === 'ready' || phase === 'draw') {
      g.strokeStyle = '#78350f';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(C.x, bowY - 60 + tension * 30);
      g.lineTo(C.x, bowY + 2 + tension * 30);
      g.stroke();
      circle(g, C.x, bowY - 60 + tension * 30, 3, '#9ca3af');
    }
    if (phase === 'ready') {
      const k = (clock * 1.4) % 1;
      g.globalAlpha = 1 - k;
      circle(g, C.x, 420, 16 + k * 18, '#ffffff55');
      g.globalAlpha = 1;
      label(g, 'Press and hold', C.x, 420, 14);
    }
    if (phase === 'after' && arrow) label(g, flash, W / 2, 365, 22, '#fff');
  }

  function drawStuck(x: number, y: number, side: 0 | 1) {
    g.strokeStyle = '#78350f';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 7, y + 14);
    g.stroke();
    rrect(g, x + 5, y + 12, 6, 6, 2);
    g.fillStyle = side === 0 ? '#4dabf7' : '#ff6b6b';
    g.fill();
    circle(g, x, y, 2, '#111');
  }

  next();
  return () => {
    stopLoop();
    stopInput();
    t.clear();
  };
}

export const archery: SportDef = {
  ...sportMeta('archery')!,
  how: [
    '🏹 Take turns — 6 arrows each. The gold middle is 10 points, then 9, 8… down to 1.',
    '👆 Press and hold to draw the bow. Drag to move your aim, then let go to shoot.',
    '🌬️ Watch the wind flag! The wind pushes your arrow, so aim a little into it.',
    '💪 Hold too long and your arm gets tired — the aim wobbles more.',
    '⚖️ Same score? One more arrow each — closest to the middle wins.',
  ],
  aspect: 1.45,
  run,
};
