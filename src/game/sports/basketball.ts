/**
 * Basketball shootout: take turns shooting from 8 spots. Pull back from the ball (like a slingshot)
 * and let go — further back throws higher, sideways aims left or right. Corner spots are worth 3.
 */
import { circle, clamp, emoji, gauss, label, lerp, onPointer, rrect, setupCanvas, shadow, startLoop, timers, type SportCtx, type SportDef } from './core';
import { sportMeta } from './list';

const RIM = { x: 180, y: 132, rx: 30 };
const BASE_Y = 455;
const T = 0.95;
const GRAV = 1400;
const SPOTS = [
  { x: 180, pts: 2 },
  { x: 95, pts: 3 },
  { x: 265, pts: 3 },
  { x: 135, pts: 2 },
  { x: 225, pts: 2 },
  { x: 70, pts: 3 },
  { x: 290, pts: 3 },
  { x: 180, pts: 2 },
];

/** The upward speed that drops the ball exactly at the rim. */
const IDEAL_VY = (GRAV * T * T) / 2 / T;
const pullToVy = (py: number) => 380 + py * 2.4;
const vyToPull = (vy: number) => (vy - 380) / 2.4;
const pullToX = (x0: number, px: number) => x0 - px * 1.7;

export type Outcome = 'swish' | 'rim-in' | 'rim-out' | 'bank-in' | 'board-out' | 'short' | 'wide';

/** What happens to a shot that arrives at the rim's depth with this height error and side error. */
export function judge(hErr: number, xErr: number, r = Math.random()): Outcome {
  const ax = Math.abs(xErr);
  if (ax > 34) return 'wide';
  if (hErr < -24) return 'short';
  if (hErr > 24) return hErr < 70 && ax < 22 ? (r < 0.45 ? 'bank-in' : 'board-out') : 'board-out';
  if (Math.abs(hErr) < 10 && ax < 13) return 'swish';
  const chance = 1 - (Math.abs(hErr) / 24) * 0.55 - (ax / 34) * 0.6;
  return r < chance ? 'rim-in' : 'rim-out';
}

const made = (o: Outcome) => o === 'swish' || o === 'rim-in' || o === 'bank-in';

function run(ctx: SportCtx): () => void {
  const { canvas, W, H, sides, sfx } = ctx;
  const g = setupCanvas(canvas, W, H);
  const t = timers();
  const scores: [number, number] = [0, 0];
  const marks: [string[], string[]] = [[], []];
  let shotNo = 0; // pairs: spot = SPOTS[floor(shotNo/2)]
  let turn: 0 | 1 = 0;
  let phase: 'aim' | 'bot' | 'flight' | 'after' | 'done' = 'aim';
  let pull: { x: number; y: number } | null = null;
  let drag: { x: number; y: number } | null = null;
  let shot: { x0: number; vy: number; xT: number; out: Outcome; t: number } | null = null;
  let flash = '';
  let net = 0;

  const spot = () => {
    const i = Math.floor(shotNo / 2);
    return i < SPOTS.length ? SPOTS[i] : SPOTS[0];
  };
  const human = () => !sides[turn].bot;

  const hud = () => {
    let status = '';
    if (phase === 'aim') status = ctx.friend ? `${sides[turn].name} — pull back from the ball and let go` : 'Your shot — pull back from the ball and let go';
    else if (phase === 'bot') status = `${sides[1].name} is shooting…`;
    else if (phase === 'after') status = flash;
    else status = '🏀 …';
    const left = Math.max(0, SPOTS.length - marks[0].length);
    ctx.hud({
      status,
      sub: phase === 'aim' ? `${spot().pts}-point spot · pull further back to throw higher` : undefined,
      scores: [String(scores[0]), String(scores[1])],
      marks: [[...marks[0], ...Array(left).fill('⚪')], [...marks[1], ...Array(Math.max(0, SPOTS.length - marks[1].length)).fill('⚪')]],
      turn: phase === 'done' ? null : turn,
    });
  };

  const fire = (vy: number, xT: number) => {
    const x0 = spot().x;
    const hAt = vy * T - (GRAV * T * T) / 2;
    const out = judge(hAt, xT - RIM.x);
    shot = { x0, vy, xT, out, t: 0 };
    phase = 'flight';
    pull = null;
    sfx.whoosh();
    hud();
  };

  const botShoot = (lv: 'easy' | 'hard') => {
    phase = 'bot';
    hud();
    const sd = lv === 'hard' ? { vy: 7, x: 8 } : { vy: 13, x: 15 };
    const vy = IDEAL_VY + gauss(sd.vy);
    const xT = RIM.x + gauss(sd.x);
    const px = (spot().x - xT) / 1.7;
    const py = vyToPull(vy);
    let k = 0;
    const step = () => {
      k = Math.min(1, k + 0.08);
      pull = { x: px * k, y: py * k };
      if (k < 1) t.after(0.04, step);
      else t.after(0.25, () => fire(vy, xT));
    };
    t.after(0.5, step);
  };

  const next = () => {
    const done = marks[0].length >= SPOTS.length && marks[1].length === marks[0].length;
    if (done && scores[0] !== scores[1]) {
      phase = 'done';
      hud();
      const w = scores[0] > scores[1] ? 0 : 1;
      t.after(0.4, () => ctx.end({ scores: [...scores], winner: w, line: `${scores[0]} – ${scores[1]} points` }));
      return;
    }
    turn = marks[0].length > marks[1].length ? 1 : 0;
    shot = null;
    if (sides[turn].bot) botShoot(ctx.level);
    else if (ctx.auto) botShoot('hard');
    else phase = 'aim';
    hud();
  };

  const settle = () => {
    if (!shot) return;
    const pts = spot().pts;
    const ok = made(shot.out);
    if (ok) scores[turn] += pts;
    marks[turn].push(ok ? (pts === 3 ? '🔥' : '✅') : '❌');
    const who = sides[turn].bot ? sides[1].name : ctx.friend ? sides[turn].name : 'You';
    flash = ok ? (shot.out === 'swish' ? `Swish! +${pts}` : `${who} scored! +${pts}`) : shot.out === 'short' ? 'Too short!' : shot.out === 'wide' ? 'Missed wide!' : 'Off the rim!';
    if (ok) {
      net = 1;
      sides[turn].bot ? sfx.tick() : sfx.cheer(shot.out === 'swish');
    } else sides[turn].bot ? sfx.pop() : sfx.wrong();
    phase = 'after';
    hud();
    shotNo++;
    t.after(1.2, next);
  };

  const stopInput = onPointer(canvas, W, {
    down: (p) => {
      if (phase !== 'aim' || !human() || ctx.auto) return;
      drag = { x: p.x, y: p.y };
      pull = { x: 0, y: 0 };
    },
    move: (p) => {
      if (!drag || phase !== 'aim') return;
      pull = { x: clamp(p.x - drag.x, -110, 110), y: clamp(p.y - drag.y, 0, 210) };
    },
    up: () => {
      if (!drag || !pull || phase !== 'aim') return;
      drag = null;
      if (pull.y < 18) {
        pull = null;
        return;
      }
      fire(pullToVy(pull.y), pullToX(spot().x, pull.x));
    },
  });

  // Ball position along the flight (screen units).
  function flightPos(s: NonNullable<typeof shot>, time: number): { x: number; y: number; r: number } {
    const u = Math.min(time / T, 1);
    const h = s.vy * Math.min(time, T) - (GRAV * Math.min(time, T) ** 2) / 2;
    const k = lerp(1, 0.62, u);
    const x = lerp(s.x0, s.xT, u);
    const y = lerp(BASE_Y, RIM.y, u) - h * k;
    let r = lerp(17, 11, u);
    if (time <= T) return { x, y, r };
    const v = time - T;
    const endY = RIM.y - (s.vy * T - (GRAV * T * T) / 2) * 0.62;
    switch (s.out) {
      case 'swish':
      case 'rim-in':
      case 'bank-in':
        return { x: lerp(x, RIM.x, Math.min(1, v * 6)), y: Math.min(RIM.y + 8, endY) + v * v * 900 + v * 80, r };
      case 'rim-out':
        return { x: x + (x >= RIM.x ? 1 : -1) * v * 150, y: endY - v * 120 + v * v * 900, r };
      case 'board-out':
        return { x: x + (x - RIM.x) * v * 2, y: endY + v * v * 900, r };
      default:
        r = r + v * 8;
        return { x, y: endY + v * v * 1100, r };
    }
  }

  const stopLoop = startLoop((dt) => {
    if (shot && (phase === 'flight' || phase === 'after')) {
      shot.t += dt;
      if (phase === 'flight' && shot.t >= T + 0.25) settle();
    }
    net = Math.max(0, net - dt * 2.2);
    draw();
  });

  function draw() {
    // Wall and floor.
    const wall = g.createLinearGradient(0, 0, 0, 260);
    wall.addColorStop(0, '#1b1f3b');
    wall.addColorStop(1, '#2c3266');
    g.fillStyle = wall;
    g.fillRect(0, 0, W, 260);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = '#ffffff10';
      g.fillRect(20 + i * 60, 18, 36, 6);
    }
    const floor = g.createLinearGradient(0, 260, 0, H);
    floor.addColorStop(0, '#b7793c');
    floor.addColorStop(1, '#e0a15f');
    g.fillStyle = floor;
    g.fillRect(0, 260, W, H - 260);
    g.strokeStyle = '#00000018';
    g.lineWidth = 1;
    for (let x = -200; x < W + 200; x += 26) {
      g.beginPath();
      g.moveTo(180 + (x - 180) * 0.35, 260);
      g.lineTo(x, H);
      g.stroke();
    }
    // Court lines.
    g.strokeStyle = '#ffffffcc';
    g.lineWidth = 2.5;
    g.beginPath();
    g.ellipse(180, 268, 150, 150 * 0.42, 0, 0, Math.PI);
    g.stroke();
    g.beginPath();
    g.moveTo(130, 262);
    g.lineTo(115, 380);
    g.lineTo(245, 380);
    g.lineTo(230, 262);
    g.stroke();
    // Spots.
    SPOTS.slice(0, 7).forEach((s) => {
      const on = spot().x === s.x;
      circle(g, s.x, BASE_Y + 16, on ? 9 : 5, on ? '#ffd43b' : '#ffffff55');
    });
    // Pole and board.
    g.fillStyle = '#4b5563';
    g.fillRect(176, 120, 8, 140);
    rrect(g, 112, 46, 136, 84, 6);
    g.fillStyle = '#ffffffee';
    g.fill();
    g.strokeStyle = '#ef4444';
    g.lineWidth = 3;
    g.strokeRect(156, 88, 48, 36);
    // Back of rim.
    g.strokeStyle = '#f97316';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(RIM.x, RIM.y, RIM.rx, 7, 0, Math.PI, Math.PI * 2);
    g.stroke();
    const b = shot && (phase === 'flight' || phase === 'after') ? flightPos(shot, shot.t) : null;
    const behind = b && shot && shot.t > T * 0.98 && made(shot.out);
    if (b && behind) drawBall(b);
    // Net.
    const sway = Math.sin(performance.now() / 50) * net * 4;
    g.strokeStyle = '#ffffffcc';
    g.lineWidth = 1.4;
    for (let i = 0; i <= 6; i++) {
      const x1 = RIM.x - RIM.rx + (i * RIM.rx * 2) / 6;
      const x2 = RIM.x - 18 + (i * 36) / 6 + sway;
      g.beginPath();
      g.moveTo(x1, RIM.y);
      g.lineTo(x2, RIM.y + 36 + net * 6);
      g.stroke();
    }
    for (let j = 1; j <= 3; j++) {
      const y = RIM.y + j * 11;
      const w = lerp(RIM.rx, 18, j / 3);
      g.beginPath();
      g.moveTo(RIM.x - w + sway * (j / 3), y);
      g.lineTo(RIM.x + w + sway * (j / 3), y);
      g.stroke();
    }
    // Front of rim.
    g.strokeStyle = '#fb923c';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(RIM.x, RIM.y, RIM.rx, 7, 0, 0, Math.PI);
    g.stroke();
    // Shooter's ball waiting / aiming.
    if (!b) {
      const s = spot();
      const p = pull ?? { x: 0, y: 0 };
      const bx = s.x + p.x * 0.35;
      const by = BASE_Y + p.y * 0.25;
      if (pull && pull.y > 4) {
        // Guide: the first part of the throw.
        const vy = pullToVy(pull.y);
        const xT = pullToX(s.x, pull.x);
        for (let i = 1; i <= 7; i++) {
          const fp = flightPos({ x0: s.x, vy, xT, out: 'swish', t: 0 }, (i / 7) * T * 0.38);
          circle(g, fp.x, fp.y, 3.2, `rgba(255,255,255,${0.9 - i * 0.1})`);
        }
        g.strokeStyle = '#ffffff88';
        g.lineWidth = 2;
        g.setLineDash([5, 5]);
        g.beginPath();
        g.moveTo(s.x, BASE_Y);
        g.lineTo(bx, by);
        g.stroke();
        g.setLineDash([]);
      }
      drawBall({ x: bx, y: by, r: 17 });
      if (phase === 'aim' && !pull) {
        const k = (performance.now() / 700) % 1;
        g.globalAlpha = 1 - k;
        label(g, '⬇', s.x, BASE_Y + 34 + k * 16, 20);
        g.globalAlpha = 1;
      }
      label(g, `${s.pts} PTS`, s.x, BASE_Y + 42 + (phase === 'aim' && !pull ? 14 : 0), 11, s.pts === 3 ? '#ffd43b' : '#fff');
    } else if (!behind) drawBall(b);
    if (phase === 'after' && shot) label(g, made(shot.out) ? (shot.out === 'swish' ? 'SWISH!' : 'SCORE!') : 'MISS', W / 2, 220, 34, made(shot.out) ? '#ffd43b' : '#fff');
  }

  function drawBall(b: { x: number; y: number; r: number }) {
    shadow(g, b.x, Math.max(b.y + b.r, b.y + 6), b.r * 0.9, b.r * 0.3, 0.25);
    emoji(g, '🏀', b.x, b.y, b.r * 2.1, shot ? shot.t * 8 : 0);
  }

  next();
  return () => {
    stopLoop();
    stopInput();
    t.clear();
  };
}

export const basketball: SportDef = {
  ...sportMeta('basketball')!,
  how: [
    '🏀 Take turns shooting from 8 spots. Corner spots are worth 3 points, the others 2.',
    '👇 Pull back from the ball like a slingshot and let go. Pull further back to throw higher.',
    '↔️ Pull to the side to aim left or right. The dots show where the ball starts to fly.',
    '🔥 Most points after 8 shots wins. Level? Keep shooting from the middle until someone misses.',
  ],
  aspect: 1.45,
  run,
};
