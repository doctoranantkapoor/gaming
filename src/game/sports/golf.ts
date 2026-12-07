/**
 * Mini Golf: 6 holes. Pull back from the ball and let go to putt — the line shows the direction and
 * how hard. Bounce off walls, stay out of the sand and the water. Fewest shots in total wins.
 */
import { circle, clamp, dist, gauss, label, lerp, onPointer, rand, rrect, setupCanvas, startLoop, timers, type SportCtx, type SportDef } from './core';
import { sportMeta } from './list';

type P = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };
export interface Hole {
  name: string;
  par: number;
  /** Walls as closed shapes (the course edge and blocks). */
  shapes: P[][];
  start: P;
  cup: P;
  sand?: Rect[];
  water?: Rect[];
}

const box = (x: number, y: number, w: number, h: number): P[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const diamond = (cx: number, cy: number, r: number): P[] => [
  { x: cx, y: cy - r },
  { x: cx + r, y: cy },
  { x: cx, y: cy + r },
  { x: cx - r, y: cy },
];

export const HOLES: Hole[] = [
  { name: 'Warm-up', par: 2, shapes: [box(100, 40, 160, 460)], start: { x: 160, y: 450 }, cup: { x: 205, y: 100 } },
  { name: 'The Block', par: 3, shapes: [box(60, 40, 240, 460), box(115, 240, 130, 34)], start: { x: 180, y: 460 }, cup: { x: 180, y: 92 } },
  {
    name: 'Dog-leg',
    par: 3,
    shapes: [
      [
        { x: 40, y: 40 },
        { x: 320, y: 40 },
        { x: 320, y: 200 },
        { x: 140, y: 200 },
        { x: 140, y: 500 },
        { x: 40, y: 500 },
      ],
    ],
    start: { x: 90, y: 455 },
    cup: { x: 272, y: 112 },
  },
  { name: 'Bumpers', par: 3, shapes: [box(50, 40, 260, 460), diamond(120, 300, 24), diamond(240, 300, 24), diamond(180, 190, 26)], start: { x: 180, y: 460 }, cup: { x: 180, y: 82 } },
  {
    name: 'Sand Gate',
    par: 3,
    shapes: [box(60, 40, 240, 460), box(60, 262, 92, 16), box(208, 262, 92, 16)],
    start: { x: 180, y: 460 },
    cup: { x: 236, y: 104 },
    sand: [{ x: 92, y: 66, w: 92, h: 92 }],
  },
  {
    name: 'The Pond',
    par: 3,
    shapes: [box(40, 40, 280, 460)],
    start: { x: 100, y: 460 },
    cup: { x: 108, y: 92 },
    water: [{ x: 40, y: 210, w: 205, h: 120 }],
  },
];

const BALL_R = 6;
const CUP_R = 9.5;
const DT = 1 / 240;
const MAX_POWER = 640;
const MAX_STROKES = 6;

const inRect = (p: P, r: Rect) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  sunk: boolean;
  splash: boolean;
}

/** One small physics step. */
export function stepBall(h: Hole, b: Ball): void {
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > 0) {
    const sand = h.sand?.some((r) => inRect(b, r));
    const k = Math.max(0, sp - (sand ? 900 : 120) * DT - sp * 0.55 * DT) / sp;
    b.vx *= k;
    b.vy *= k;
  }
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  for (const shape of h.shapes) {
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i];
      const c = shape[(i + 1) % shape.length];
      const ex = c.x - a.x;
      const ey = c.y - a.y;
      const len2 = ex * ex + ey * ey;
      const u = clamp(((b.x - a.x) * ex + (b.y - a.y) * ey) / len2, 0, 1);
      const qx = a.x + ex * u;
      const qy = a.y + ey * u;
      const d = Math.hypot(b.x - qx, b.y - qy);
      if (d < BALL_R && d > 0) {
        const nx = (b.x - qx) / d;
        const ny = (b.y - qy) / d;
        const vn = b.vx * nx + b.vy * ny;
        b.x = qx + nx * BALL_R;
        b.y = qy + ny * BALL_R;
        if (vn < 0) {
          b.vx -= 1.78 * vn * nx;
          b.vy -= 1.78 * vn * ny;
        }
      }
    }
  }
  const dc = dist(b.x, b.y, h.cup.x, h.cup.y);
  if (dc < CUP_R) {
    const s = Math.hypot(b.vx, b.vy);
    if (s < 300) {
      b.sunk = true;
      b.vx = b.vy = 0;
    } else {
      // Too fast: it lips out and is pulled a little.
      b.vx += ((h.cup.x - b.x) / dc) * 30;
      b.vy += ((h.cup.y - b.y) / dc) * 30;
    }
  }
  if (h.water?.some((r) => inRect(b, r))) {
    b.splash = true;
    b.vx = b.vy = 0;
  }
}

const stopped = (b: Ball) => b.sunk || b.splash || Math.hypot(b.vx, b.vy) < 4;

/** Where a putt ends up. */
export function simulatePutt(h: Hole, from: P, angle: number, power: number): Ball {
  const b: Ball = { x: from.x, y: from.y, vx: Math.cos(angle) * power, vy: Math.sin(angle) * power, sunk: false, splash: false };
  for (let i = 0; i < 240 * 7 && !stopped(b); i++) stepBall(h, b);
  return b;
}

/** Computer's putt: try lots of shots in its head and pick the best, then wobble a little. */
export function botPutt(h: Hole, from: P, level: 'easy' | 'hard'): { angle: number; power: number } {
  const direct = Math.atan2(h.cup.y - from.y, h.cup.x - from.x);
  const tries = level === 'hard' ? 120 : 40;
  const sd = level === 'hard' ? { a: 0.012, p: 0.035 } : { a: 0.05, p: 0.12 };
  const costOf = (angle: number, power: number) => {
    const b = simulatePutt(h, from, angle, power);
    return b.sunk ? -1000 + power * 0.01 : b.splash ? 2000 : dist(b.x, b.y, h.cup.x, h.cup.y);
  };
  let best = { angle: direct, power: 300, cost: Infinity };
  for (let i = 0; i < tries; i++) {
    const angle = i < tries / 3 ? direct + gauss(0.12) : rand(-Math.PI, Math.PI);
    const power = rand(120, MAX_POWER);
    // Judge a shot by how it goes when the aim is a little off too, so the computer plays safe near water.
    const cost = costOf(angle, power) + costOf(angle + sd.a * 2, power) + costOf(angle - sd.a * 2, power * (1 + sd.p));
    if (cost < best.cost) best = { angle, power, cost };
  }
  return { angle: best.angle + gauss(sd.a), power: clamp(best.power * (1 + gauss(sd.p)), 60, MAX_POWER) };
}

function run(ctx: SportCtx): () => void {
  const { canvas, W, H, sides, sfx } = ctx;
  const g = setupCanvas(canvas, W, H);
  const t = timers();
  const cards: [number[], number[]] = [[], []];
  let hole = 0;
  let turn: 0 | 1 = 0;
  let strokes = 0;
  let ball: Ball = { ...HOLES[0].start, vx: 0, vy: 0, sunk: false, splash: false };
  let lastSpot: P = { ...HOLES[0].start };
  let phase: 'aim' | 'bot' | 'rolling' | 'after' | 'done' = 'aim';
  let pull: P | null = null;
  let dragFrom: P | null = null;
  let acc = 0;
  let flash = '';
  let sinkT = 0;
  const h = () => HOLES[hole];
  const total = (i: 0 | 1) => cards[i].reduce((a, b) => a + b, 0);

  const hud = () => {
    let status = '';
    if (phase === 'aim') status = ctx.friend ? `${sides[turn].name} — pull back from the ball and let go` : 'Your putt — pull back from the ball and let go';
    else if (phase === 'bot') status = `${sides[1].name} is lining up…`;
    else if (phase === 'after') status = flash;
    else status = '⛳ …';
    const pad = (c: number[]) => [...c.map((n) => ` ${n} `), ...Array(Math.max(0, HOLES.length - c.length)).fill('⚪')];
    ctx.hud({
      status,
      sub: `Hole ${hole + 1} of ${HOLES.length} · ${h().name} · par ${h().par} · shots: ${strokes}`,
      scores: [String(total(0)), String(total(1))],
      marks: [pad(cards[0]), pad(cards[1])],
      turn: phase === 'done' ? null : turn,
    });
  };

  const putt = (angle: number, power: number) => {
    lastSpot = { x: ball.x, y: ball.y };
    ball.vx = Math.cos(angle) * power;
    ball.vy = Math.sin(angle) * power;
    strokes++;
    phase = 'rolling';
    pull = null;
    sfx.hit();
    hud();
  };

  const botTurn = (lv: 'easy' | 'hard') => {
    phase = 'bot';
    hud();
    t.after(0.5, () => {
      const p = botPutt(h(), ball, lv);
      const len = (p.power / MAX_POWER) * 120;
      let k = 0;
      const step = () => {
        k = Math.min(1, k + 0.1);
        pull = { x: -Math.cos(p.angle) * len * k, y: -Math.sin(p.angle) * len * k };
        if (k < 1) t.after(0.04, step);
        else t.after(0.3, () => putt(p.angle, p.power));
      };
      step();
    });
  };

  const startTurn = () => {
    ball = { ...h().start, vx: 0, vy: 0, sunk: false, splash: false };
    strokes = 0;
    sinkT = 0;
    ready();
  };
  const ready = () => {
    if (sides[turn].bot) botTurn(ctx.level);
    else if (ctx.auto) botTurn('hard');
    else phase = 'aim';
    hud();
  };

  const holeDone = (picked: boolean) => {
    cards[turn].push(strokes + (picked ? 1 : 0));
    const par = h().par;
    const n = strokes;
    flash = picked ? 'Picked up — that’s 7 shots' : n === 1 ? 'HOLE IN ONE! 🎉' : n < par ? `Birdie! In ${n}` : n === par ? `Par — in ${n}` : `In the hole in ${n}`;
    n === 1 ? sfx.cheer(true) : n <= par ? sfx.cheer() : sfx.coin();
    phase = 'after';
    hud();
    t.after(1.5, () => {
      const a = cards[0].length;
      const b = cards[1].length;
      if (a >= HOLES.length && b >= HOLES.length) {
        phase = 'done';
        hud();
        const s0 = total(0);
        const s1 = total(1);
        // Fewer shots is better.
        return ctx.end({ scores: [s0, s1], winner: s0 < s1 ? 0 : s1 < s0 ? 1 : null, line: `${s0} – ${s1} shots (fewer wins)` });
      }
      if (a > b) turn = 1;
      else {
        turn = 0;
        hole = a;
      }
      startTurn();
    });
  };

  const stopped2 = () => {
    if (ball.sunk) return holeDone(false);
    if (ball.splash) {
      strokes++;
      flash = 'Splash! +1 shot';
      sfx.wrong();
      phase = 'after';
      hud();
      t.after(1, () => {
        ball = { ...lastSpot, vx: 0, vy: 0, sunk: false, splash: false };
        if (strokes >= MAX_STROKES) return holeDone(true);
        ready();
      });
      return;
    }
    if (strokes >= MAX_STROKES) return holeDone(true);
    ready();
  };

  const stopInput = onPointer(canvas, W, {
    down: (p) => {
      if (phase !== 'aim' || ctx.auto) return;
      dragFrom = p;
      pull = { x: 0, y: 0 };
    },
    move: (p) => {
      if (!dragFrom || phase !== 'aim') return;
      const dx = p.x - dragFrom.x;
      const dy = p.y - dragFrom.y;
      const len = Math.hypot(dx, dy);
      const k = len > 120 ? 120 / len : 1;
      pull = { x: dx * k, y: dy * k };
    },
    up: () => {
      if (!dragFrom || !pull || phase !== 'aim') return;
      dragFrom = null;
      const len = Math.hypot(pull.x, pull.y);
      if (len < 8) {
        pull = null;
        return;
      }
      putt(Math.atan2(-pull.y, -pull.x), (len / 120) * MAX_POWER);
    },
  });

  const stopLoop = startLoop((dt) => {
    if (phase === 'rolling') {
      acc += dt;
      while (acc >= DT) {
        acc -= DT;
        stepBall(h(), ball);
        if (stopped(ball)) {
          acc = 0;
          if (ball.sunk) sfx.coin();
          stopped2();
          break;
        }
      }
    }
    if (ball.sunk) sinkT = Math.min(1, sinkT + dt * 4);
    draw();
  });

  function draw() {
    const H0 = h();
    g.fillStyle = '#14532d';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 14; i++) {
      g.fillStyle = i % 2 ? '#166534' : '#15803d';
      g.fillRect(0, i * 40, W, 40);
    }
    for (let i = 0; i < 18; i++) circle(g, (i * 97) % W, (i * 61) % H, 6 + (i % 3) * 3, '#0f3d22');
    // Course (first shape is the edge; the rest are blocks).
    const edge = H0.shapes[0];
    g.beginPath();
    edge.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    g.fillStyle = '#4ade80';
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = '#7c4a1e';
    g.lineJoin = 'round';
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = '#a16207';
    g.stroke();
    for (const r of H0.sand ?? []) {
      rrect(g, r.x, r.y, r.w, r.h, 26);
      g.fillStyle = '#fde68a';
      g.fill();
    }
    for (const r of H0.water ?? []) {
      rrect(g, r.x, r.y, r.w, r.h, 18);
      g.fillStyle = '#38bdf8';
      g.fill();
      g.strokeStyle = '#e0f2fe88';
      g.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        const y = r.y + 30 + k * 30 + Math.sin(performance.now() / 500 + k) * 3;
        g.moveTo(r.x + 20, y);
        g.quadraticCurveTo(r.x + r.w / 2, y - 8, r.x + r.w - 20, y);
        g.stroke();
      }
    }
    for (const s of H0.shapes.slice(1)) {
      g.beginPath();
      s.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.fillStyle = '#a16207';
      g.fill();
      g.strokeStyle = '#7c4a1e';
      g.lineWidth = 3;
      g.stroke();
    }
    // Tee and cup with flag.
    rrect(g, H0.start.x - 12, H0.start.y - 5, 24, 10, 4);
    g.fillStyle = '#22c55e';
    g.fill();
    circle(g, H0.cup.x, H0.cup.y, CUP_R + 2, '#166534');
    circle(g, H0.cup.x, H0.cup.y, CUP_R, '#052e16');
    g.fillStyle = '#e5e7eb';
    g.fillRect(H0.cup.x - 1, H0.cup.y - 44, 2.5, 44);
    g.fillStyle = turn === 0 ? '#3b82f6' : '#ef4444';
    g.beginPath();
    const wave = Math.sin(performance.now() / 300) * 2;
    g.moveTo(H0.cup.x + 1.5, H0.cup.y - 44);
    g.lineTo(H0.cup.x + 24, H0.cup.y - 37 + wave);
    g.lineTo(H0.cup.x + 1.5, H0.cup.y - 29);
    g.fill();
    // Aim line.
    if (pull && Math.hypot(pull.x, pull.y) > 4) {
      const len = Math.hypot(pull.x, pull.y);
      const ux = -pull.x / len;
      const uy = -pull.y / len;
      const power = len / 120;
      g.setLineDash([6, 6]);
      g.strokeStyle = '#ffffffcc';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(ball.x, ball.y);
      g.lineTo(ball.x + ux * (40 + power * 110), ball.y + uy * (40 + power * 110));
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = power > 0.8 ? '#ef4444' : power > 0.5 ? '#f59e0b' : '#22c55e';
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(ball.x, ball.y);
      g.lineTo(ball.x + pull.x * 0.5, ball.y + pull.y * 0.5);
      g.stroke();
    }
    // Ball.
    if (!ball.splash) {
      const s = ball.sunk ? lerp(1, 0.2, sinkT) : 1;
      const bx = ball.sunk ? lerp(ball.x, H0.cup.x, sinkT) : ball.x;
      const by = ball.sunk ? lerp(ball.y, H0.cup.y, sinkT) : ball.y;
      circle(g, bx + 1.5, by + 2, BALL_R * s, '#0005');
      circle(g, bx, by, BALL_R * s, turn === 0 ? '#ffffff' : '#fff1f2');
      circle(g, bx - 1.5 * s, by - 1.5 * s, 1.8 * s, '#fff');
      g.strokeStyle = turn === 0 ? '#3b82f6' : '#ef4444';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(bx, by, BALL_R * s, 0, Math.PI * 2);
      g.stroke();
    }
    label(g, `Hole ${hole + 1} · Par ${H0.par}`, 12, 20, 13, '#fff', 'left');
    if (phase === 'aim' && !pull && strokes === 0) label(g, 'Pull back from the ball, then let go', W / 2, H - 14, 13, '#fff');
    if (phase === 'after') label(g, flash, W / 2, H / 2, 22, '#ffd43b');
  }

  startTurn();
  return () => {
    stopLoop();
    stopInput();
    t.clear();
  };
}

export const golf: SportDef = {
  ...sportMeta('golf')!,
  how: [
    '⛳ 6 holes. On each hole you putt until the ball is in, then the other player has a go.',
    '👆 Pull back from the ball and let go to putt. Pull further for a harder shot — the line shows where it goes.',
    '🧱 Bounce the ball off the walls to get round corners.',
    '🏖️ Sand slows the ball down. 💧 Water costs one extra shot and puts the ball back.',
    '🏆 Fewest shots after 6 holes wins. After 6 shots on a hole you pick up and score 7.',
  ],
  aspect: 1.5,
  run,
};
