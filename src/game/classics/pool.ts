/**
 * 8-Ball Pool. Pot all your group — solids (1–7) or stripes (9–15) — then the black 8.
 * The first ball you pot decides your group. Pot one of yours and you shoot again.
 * Fouls (potting the white, missing every ball, hitting the other group first) pass the turn.
 * Pot the 8 before your group is cleared — or with a foul — and you lose.
 *
 * Aim by dragging your finger behind the white ball, like holding a cue: the further, the harder.
 */
import type { Level, SportDef } from '../sports/core';
import { clamp, circle, gauss, onPointer, rrect, setupCanvas, startLoop, timers } from '../sports/core';

export const R = 9;
export const TABLE = { l: 24, t: 24, r: 336, b: 588 };
export const POCKETS: { x: number; y: number; r: number }[] = [
  { x: TABLE.l, y: TABLE.t, r: 17 },
  { x: TABLE.r, y: TABLE.t, r: 17 },
  { x: TABLE.l - 3, y: (TABLE.t + TABLE.b) / 2, r: 15 },
  { x: TABLE.r + 3, y: (TABLE.t + TABLE.b) / 2, r: 15 },
  { x: TABLE.l, y: TABLE.b, r: 17 },
  { x: TABLE.r, y: TABLE.b, r: 17 },
];
export const HEAD = { x: 180, y: 470 };
export const FOOT = { x: 180, y: 170 };
export const MAX_SPEED = 1400;
const DECEL = 170;
const DAMP = 0.55;
const BALL_E = 0.95;
const RAIL_E = 0.75;
const DT = 1 / 240;

export interface Ball {
  n: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  in: boolean;
}

export type Group = 'solids' | 'stripes';
export const groupOf = (n: number): Group | null => (n >= 1 && n <= 7 ? 'solids' : n >= 9 ? 'stripes' : null);

export function rack(): Ball[] {
  // Back corners: one of each group; the 8 in the middle of the third row.
  const solids = [1, 2, 3, 4, 5, 6, 7];
  const stripes = [9, 10, 11, 12, 13, 14, 15];
  const shuffle = (a: number[]) => a.sort(() => Math.random() - 0.5);
  shuffle(solids);
  shuffle(stripes);
  const order: number[] = [];
  const mix = shuffle([...solids.slice(1), ...stripes.slice(1)]);
  for (let row = 0, k = 0; row < 5; row++)
    for (let j = 0; j <= row; j++) {
      if (row === 2 && j === 1) order.push(8);
      else if (row === 4 && j === 0) order.push(solids[0]);
      else if (row === 4 && j === 4) order.push(stripes[0]);
      else order.push(mix[k++]);
    }
  const balls: Ball[] = [{ n: 0, x: HEAD.x, y: HEAD.y, vx: 0, vy: 0, in: false }];
  let i = 0;
  for (let row = 0; row < 5; row++)
    for (let j = 0; j <= row; j++) balls.push({ n: order[i++], x: FOOT.x + (j - row / 2) * (2 * R + 0.3), y: FOOT.y - row * (2 * R * 0.866 + 0.2), vx: 0, vy: 0, in: false });
  return balls;
}

export interface ShotEvents {
  first: number | null;
  pots: number[];
  rails: number;
}

/** One small physics step. */
export function step(balls: Ball[], ev: ShotEvents, dt = DT) {
  for (const b of balls) {
    if (b.in) continue;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 0) {
      const ns = Math.max(0, sp * (1 - DAMP * dt) - DECEL * dt);
      b.vx *= ns / sp;
      b.vy *= ns / sp;
    }
    for (const p of POCKETS)
      if (Math.hypot(b.x - p.x, b.y - p.y) < p.r) {
        b.in = true;
        b.vx = b.vy = 0;
        b.x = p.x;
        b.y = p.y;
        ev.pots.push(b.n);
        break;
      }
    if (b.in) continue;
    if (b.x < TABLE.l + R) (b.x = TABLE.l + R), (b.vx = Math.abs(b.vx) * RAIL_E), ev.rails++;
    if (b.x > TABLE.r - R) (b.x = TABLE.r - R), (b.vx = -Math.abs(b.vx) * RAIL_E), ev.rails++;
    if (b.y < TABLE.t + R) (b.y = TABLE.t + R), (b.vy = Math.abs(b.vy) * RAIL_E), ev.rails++;
    if (b.y > TABLE.b - R) (b.y = TABLE.b - R), (b.vy = -Math.abs(b.vy) * RAIL_E), ev.rails++;
  }
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.in) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.in) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 4 * R * R || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < 0) {
        const jj = (-(1 + BALL_E) * vn) / 2;
        a.vx -= jj * nx;
        a.vy -= jj * ny;
        b.vx += jj * nx;
        b.vy += jj * ny;
        if (ev.first == null && (a.n === 0 || b.n === 0)) ev.first = a.n === 0 ? b.n : a.n;
      }
      const push = (2 * R - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }
}

export const moving = (balls: Ball[]) => balls.some((b) => !b.in && Math.hypot(b.vx, b.vy) > 4);

/** Play a shot to the end (for the computer's planning and tests). */
export function simulate(balls: Ball[], angle: number, power: number): { balls: Ball[]; ev: ShotEvents } {
  const bs = balls.map((b) => ({ ...b }));
  const cue = bs[0];
  cue.vx = Math.cos(angle) * power * MAX_SPEED;
  cue.vy = Math.sin(angle) * power * MAX_SPEED;
  const ev: ShotEvents = { first: null, pots: [], rails: 0 };
  for (let k = 0; k < 240 * 14 && moving(bs); k++) step(bs, ev);
  for (const b of bs) b.vx = b.vy = 0;
  return { balls: bs, ev };
}

export interface PoolState {
  balls: Ball[];
  turn: 0 | 1;
  groups: [Group | null, Group | null];
  winner: 0 | 1 | null;
  /** Why the game ended. */
  why: string;
}

const left = (s: Pick<PoolState, 'balls'>, g: Group) => s.balls.filter((b) => !b.in && groupOf(b.n) === g).length;
/** Which balls `side` should hit first right now. */
export function targets(s: PoolState, side: 0 | 1): number[] {
  const g = s.groups[side];
  if (!g) return s.balls.filter((b) => !b.in && b.n !== 0 && b.n !== 8).map((b) => b.n);
  const mine = s.balls.filter((b) => !b.in && groupOf(b.n) === g).map((b) => b.n);
  return mine.length ? mine : [8];
}

export type Verdict = { again: boolean; foul: string | null; note: string | null };

/** Apply the rules after a shot (balls have stopped). Mutates the state. */
export function judge(s: PoolState, ev: ShotEvents, before: PoolState): Verdict {
  const me = s.turn;
  const other = (1 - me) as 0 | 1;
  const want = targets(before, me);
  let foul: string | null = null;
  if (ev.first == null) foul = 'Foul — no ball hit';
  else if (!want.includes(ev.first)) foul = ev.first === 8 ? 'Foul — hit the 8 first' : 'Foul — hit the wrong group first';
  if (ev.pots.includes(0)) foul = 'Foul — the white went in';
  if (ev.pots.includes(8)) {
    const cleared = want.length === 1 && want[0] === 8;
    if (cleared && !foul) {
      s.winner = me;
      s.why = 'Potted the 8!';
    } else {
      s.winner = other;
      s.why = cleared ? 'Potted the 8 with a foul' : 'Potted the 8 too early';
    }
    return { again: false, foul, note: null };
  }
  let note: string | null = null;
  const potted = ev.pots.filter((n) => n !== 0);
  if (!s.groups[me] && potted.length && !foul) {
    const g = groupOf(potted[0])!;
    s.groups[me] = g;
    s.groups[other] = g === 'solids' ? 'stripes' : 'solids';
    note = g === 'solids' ? 'You’re on solids' : 'You’re on stripes';
  }
  if (ev.pots.includes(0)) {
    const cue = s.balls[0];
    cue.in = false;
    cue.x = HEAD.x;
    cue.y = HEAD.y;
    // Don't drop the white on top of another ball.
    while (s.balls.some((b) => b.n !== 0 && !b.in && Math.hypot(b.x - cue.x, b.y - cue.y) < 2 * R + 1)) cue.x += 2 * R + 2;
  }
  const g = s.groups[me];
  const mineIn = potted.some((n) => (g ? groupOf(n) === g : true));
  const again = !foul && mineIn;
  if (!again) s.turn = other;
  return { again, foul, note };
}

/** Is the straight path from a to b free of other balls? */
function clear(balls: Ball[], ax: number, ay: number, bx: number, by: number, skip: number[]): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const L2 = dx * dx + dy * dy;
  for (const o of balls) {
    if (o.in || skip.includes(o.n)) continue;
    const t = clamp(((o.x - ax) * dx + (o.y - ay) * dy) / L2, 0, 1);
    if (Math.hypot(ax + dx * t - o.x, ay + dy * t - o.y) < 2 * R - 0.5) return false;
  }
  return true;
}

/** The computer's shot: try pots into every pocket, check them by simulation, keep the best. */
export function poolBot(s: PoolState, level: Level): { angle: number; power: number } {
  const me = s.turn;
  const cue = s.balls[0];
  const want = targets(s, me);
  const cands: { angle: number; power: number; v: number }[] = [];
  for (const n of want) {
    const b = s.balls.find((x) => x.n === n)!;
    for (const p of POCKETS) {
      const px = p.x + (p.x < 180 ? 4 : p.x > 180 ? -4 : 0);
      const py = p.y + (p.y < 100 ? 4 : p.y > 500 ? -4 : 0);
      const d = Math.hypot(px - b.x, py - b.y);
      const ux = (px - b.x) / d;
      const uy = (py - b.y) / d;
      const gx = b.x - ux * 2 * R;
      const gy = b.y - uy * 2 * R;
      const cx = gx - cue.x;
      const cy = gy - cue.y;
      const cd = Math.hypot(cx, cy);
      const cut = Math.acos(clamp((cx * ux + cy * uy) / cd, -1, 1));
      if (cut > 1.3) continue;
      if (!clear(s.balls, cue.x, cue.y, gx, gy, [0, n]) || !clear(s.balls, b.x, b.y, px, py, [0, n])) continue;
      const angle = Math.atan2(cy, cx);
      // Speed the object ball needs to reach the pocket, then the white's speed to give it that.
      const a2 = 2 * DECEL;
      const vc2 = (a2 * (d + 20)) / Math.max(0.2, Math.cos(cut) * 0.975) ** 2;
      const v0 = Math.sqrt(vc2 + a2 * cd) * 1.35;
      for (const extra of [0.9, 1.2, 1.55]) cands.push({ angle, power: clamp((v0 * extra) / MAX_SPEED, 0.12, 1), v: -cut * 2 - (d + cd) / 500 });
    }
  }
  // Rank by simulation (Hard checks more shots, more carefully).
  const score = (angle: number, power: number) => {
    const sim = simulate(s.balls, angle, power);
    const t = { ...s, balls: sim.balls, groups: [...s.groups] as PoolState['groups'], winner: null, why: '' };
    const v = judge(t, sim.ev, s);
    if (t.winner === me) return 1000;
    if (t.winner != null) return -1000;
    let sc = v.foul ? -60 : 0;
    const g = t.groups[me];
    sc += sim.ev.pots.filter((n) => n !== 0 && (g ? groupOf(n) === g : true)).length * 40;
    sc -= sim.ev.pots.filter((n) => n !== 0 && g && groupOf(n) !== g).length * 15;
    if (v.again) sc += 20;
    return sc;
  };
  cands.sort((a, z) => z.v - a.v);
  const tryN = level === 'hard' ? 24 : 6;
  let best: { angle: number; power: number; v: number } | null = null;
  for (const c of cands.slice(0, tryN)) {
    // Check that the shot still works with small mistakes.
    const wob = level === 'hard' ? [0, 0.006, -0.006] : [0];
    const v = wob.reduce((a, w) => a + score(c.angle + w, c.power), 0) / wob.length;
    if (!best || v > best.v) best = { ...c, v };
  }
  if (!best || best.v <= 0) {
    // No good pot: roll gently into one of your balls (a safety).
    const near = want.map((n) => s.balls.find((x) => x.n === n)!).sort((a, z) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(z.x - cue.x, z.y - cue.y));
    for (const b of near)
      if (clear(s.balls, cue.x, cue.y, b.x, b.y, [0, b.n])) {
        const angle = Math.atan2(b.y - cue.y, b.x - cue.x);
        const sc = score(angle, 0.35);
        if (!best || sc > best.v) best = { angle, power: 0.35, v: sc };
        break;
      }
  }
  if (!best) best = { angle: Math.atan2(FOOT.y - cue.y, FOOT.x - cue.x) + gauss(0.3), power: 0.6, v: 0 };
  const sd = level === 'hard' ? 0.004 : 0.03;
  return { angle: best.angle + gauss(sd), power: clamp(best.power * (1 + gauss(level === 'hard' ? 0.02 : 0.1)), 0.1, 1) };
}

/* ---------------- drawing ---------------- */

const COLORS = ['#f8fafc', '#facc15', '#2563eb', '#dc2626', '#7c3aed', '#f97316', '#16a34a', '#7f1d1d', '#111827'];
export const ballColor = (n: number) => COLORS[n === 0 ? 0 : n <= 8 ? n : n - 8];

function drawBall(g: CanvasRenderingContext2D, b: Ball, alpha = 1) {
  g.save();
  g.globalAlpha = alpha;
  circle(g, b.x + 1.5, b.y + 2, R, '#0006');
  if (b.n >= 9) {
    circle(g, b.x, b.y, R, '#f8fafc');
    g.save();
    g.beginPath();
    g.arc(b.x, b.y, R, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = ballColor(b.n);
    g.fillRect(b.x - R, b.y - R * 0.55, 2 * R, R * 1.1);
    g.restore();
  } else circle(g, b.x, b.y, R, ballColor(b.n));
  if (b.n > 0) {
    circle(g, b.x, b.y, R * 0.45, '#fff');
    g.fillStyle = '#111';
    g.font = '800 7px system-ui,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(b.n), b.x, b.y + 0.5);
  }
  circle(g, b.x - R * 0.35, b.y - R * 0.4, R * 0.28, '#ffffff66');
  g.restore();
}

export const pool: SportDef = {
  id: 'pool',
  name: '8-Ball Pool',
  icon: '🎱',
  colors: ['#0f766e', '#422006'],
  tagline: 'Pot your group, then the black',
  how: [
    'Drag your finger behind the white ball, like holding a cue. The further you pull, the harder the shot. Let go to shoot.',
    'The first ball you pot decides your group: solids (1–7) or stripes (9–15).',
    'Pot one of yours and you go again. Potting the white or hitting the wrong ball first is a foul.',
    'Clear your group, then pot the black 8 to win. Pot the 8 early and you lose!',
  ],
  friend: true,
  aspect: 1.7,
  run(ctx) {
    const { canvas, W, H, sides, sfx } = ctx;
    const g = setupCanvas(canvas, W, H);
    const t = timers();
    const s: PoolState = { balls: rack(), turn: 0, groups: [null, null], winner: null, why: '' };
    let phase: 'aim' | 'roll' | 'wait' | 'done' = 'wait';
    let aim: { x: number; y: number } | null = null;
    let ev: ShotEvents = { first: null, pots: [], rails: 0 };
    let before: PoolState = s;
    let msg = '';
    let potted: { n: number; x: number; y: number; at: number }[] = [];
    let clock = 0;
    let cueAnim: { angle: number; power: number; at: number } | null = null;

    const isBot = (side: 0 | 1) => sides[side].bot || (ctx.auto && side === 0);
    const name = (side: 0 | 1) => (side === 0 && !ctx.friend ? 'You' : sides[side].name);
    const groupMark = (side: 0 | 1) => (s.groups[side] === 'solids' ? '● Solids' : s.groups[side] === 'stripes' ? '◐ Stripes' : '—');
    const potCount = (side: 0 | 1) => (s.groups[side] ? 7 - left(s, s.groups[side]!) : 0);
    const hud = () => {
      const side = s.turn;
      let status: string;
      if (phase === 'done') status = s.winner === 0 && !ctx.friend ? 'You won!' : `${name(s.winner!)} won!`;
      else if (phase === 'roll') status = '…';
      else if (isBot(side)) status = `${sides[side].name} is lining up a shot…`;
      else status = side === 0 && !ctx.friend ? 'Your shot' : `${sides[side].name}’s shot`;
      ctx.hud({
        status,
        sub: phase === 'done' ? s.why : msg || 'Drag behind the white ball, let go to shoot',
        scores: [String(potCount(0)), String(potCount(1))],
        marks: [[groupMark(0)], [groupMark(1)]],
        turn: phase === 'done' ? null : side,
      });
    };

    const shoot = (angle: number, power: number) => {
      before = { ...s, balls: s.balls.map((b) => ({ ...b })), groups: [...s.groups] as PoolState['groups'] };
      const cue = s.balls[0];
      cue.vx = Math.cos(angle) * power * MAX_SPEED;
      cue.vy = Math.sin(angle) * power * MAX_SPEED;
      ev = { first: null, pots: [], rails: 0 };
      phase = 'roll';
      msg = '';
      cueAnim = { angle, power, at: clock };
      sfx.hit();
      hud();
    };

    const settle = () => {
      const v = judge(s, ev, before);
      for (const b of s.balls) b.vx = b.vy = 0;
      if (s.winner != null) {
        phase = 'done';
        hud();
        if (s.winner === 0 || ctx.friend) sfx.cheer(true);
        else sfx.wrong();
        t.after(1.6, () => ctx.end({ winner: s.winner, scores: [potCount(0), potCount(1)], line: s.why }));
        return;
      }
      const shooter = before.turn;
      const groupNote = v.note ? (shooter === 0 && !ctx.friend ? `You’re on ${s.groups[0]}` : `${sides[shooter].name} is on ${s.groups[shooter]}`) : null;
      msg = v.foul ?? groupNote ?? (v.again ? 'Nice pot — shoot again!' : '');
      if (v.foul) sfx.wrong();
      else if (v.again) sfx.coin();
      next();
    };

    const next = () => {
      phase = 'wait';
      hud();
      if (isBot(s.turn)) {
        t.after(0.9, () => {
          const shot = poolBot(s, sides[s.turn].bot ? ctx.level : 'hard');
          // Show the aim for a moment, then shoot.
          const cue = s.balls[0];
          aim = { x: cue.x - Math.cos(shot.angle) * (40 + shot.power * 120), y: cue.y - Math.sin(shot.angle) * (40 + shot.power * 120) };
          t.after(0.7, () => {
            aim = null;
            shoot(shot.angle, shot.power);
          });
        });
      } else phase = 'aim';
      hud();
    };

    const shotFrom = (p: { x: number; y: number }) => {
      const cue = s.balls[0];
      const dx = cue.x - p.x;
      const dy = cue.y - p.y;
      const d = Math.hypot(dx, dy);
      return { angle: Math.atan2(dy, dx), power: clamp((d - 22) / 150, 0, 1), d };
    };

    const stopInput = onPointer(canvas, W, {
      down: (p) => {
        if (phase === 'aim') aim = p;
      },
      move: (p) => {
        if (phase === 'aim' && aim) aim = p;
      },
      up: (p) => {
        if (phase !== 'aim' || !aim) return;
        aim = null;
        const sh = shotFrom(p);
        if (sh.power < 0.04) return;
        shoot(sh.angle, sh.power);
      },
    });

    /** Where the aimed white ball first touches another ball (ghost ball). */
    const ghost = (angle: number): { x: number; y: number; hit: Ball | null } => {
      const cue = s.balls[0];
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      let best = Infinity;
      let hit = null as Ball | null;
      for (const b of s.balls) {
        if (b.in || b.n === 0) continue;
        const px = b.x - cue.x;
        const py = b.y - cue.y;
        const along = px * ux + py * uy;
        if (along <= 0) continue;
        const off = Math.abs(px * uy - py * ux);
        if (off >= 2 * R) continue;
        const dist = along - Math.sqrt(4 * R * R - off * off);
        if (dist < best) {
          best = dist;
          hit = b;
        }
      }
      if (!hit) {
        // To the cushion.
        const tx = ux > 0 ? (TABLE.r - R - cue.x) / ux : ux < 0 ? (TABLE.l + R - cue.x) / ux : Infinity;
        const ty = uy > 0 ? (TABLE.b - R - cue.y) / uy : uy < 0 ? (TABLE.t + R - cue.y) / uy : Infinity;
        best = Math.min(tx, ty);
      }
      return { x: cue.x + ux * best, y: cue.y + uy * best, hit };
    };

    const stopLoop = startLoop((dt) => {
      clock += dt;
      if (phase === 'roll') {
        const n = Math.round(dt / DT);
        const was = ev.pots.length;
        for (let k = 0; k < n; k++) step(s.balls, ev);
        for (const pn of ev.pots.slice(was)) {
          const b = s.balls.find((x) => x.n === pn)!;
          potted.push({ n: pn, x: b.x, y: b.y, at: clock });
          sfx.pop();
        }
        if (!moving(s.balls)) settle();
      }
      draw();
    });

    function draw() {
      // Wood frame and cloth.
      g.fillStyle = '#3b1d0a';
      g.fillRect(0, 0, W, H);
      rrect(g, 6, 6, W - 12, H - 12, 18);
      g.fillStyle = '#6b3410';
      g.fill();
      const cloth = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, H * 0.6);
      cloth.addColorStop(0, '#14b8a6');
      cloth.addColorStop(1, '#0f766e');
      g.fillStyle = cloth;
      g.fillRect(TABLE.l - 6, TABLE.t - 6, TABLE.r - TABLE.l + 12, TABLE.b - TABLE.t + 12);
      g.strokeStyle = '#ffffff22';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(TABLE.l, HEAD.y);
      g.lineTo(TABLE.r, HEAD.y);
      g.stroke();
      circle(g, FOOT.x, FOOT.y, 2, '#ffffff44');
      for (const p of POCKETS) circle(g, p.x, p.y, p.r + 1, '#0a0a0a');
      for (const pt of potted) if (clock - pt.at < 0.4) drawBall(g, { n: pt.n, x: pt.x, y: pt.y, vx: 0, vy: 0, in: false }, 1 - (clock - pt.at) / 0.4);
      potted = potted.filter((pt) => clock - pt.at < 0.4);
      const cue = s.balls[0];
      // Aim guide.
      if (aim && (phase === 'aim' || phase === 'wait') && !cue.in) {
        const sh = shotFrom(aim);
        const gh = ghost(sh.angle);
        g.setLineDash([6, 6]);
        g.strokeStyle = '#ffffffaa';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(cue.x, cue.y);
        g.lineTo(gh.x, gh.y);
        g.stroke();
        g.setLineDash([]);
        g.strokeStyle = '#ffffffcc';
        g.beginPath();
        g.arc(gh.x, gh.y, R, 0, Math.PI * 2);
        g.stroke();
        if (gh.hit) {
          // Where the object ball will go.
          const ox = gh.hit.x - gh.x;
          const oy = gh.hit.y - gh.y;
          const od = Math.hypot(ox, oy) || 1;
          g.strokeStyle = '#fde047';
          g.beginPath();
          g.moveTo(gh.hit.x, gh.hit.y);
          g.lineTo(gh.hit.x + (ox / od) * 60, gh.hit.y + (oy / od) * 60);
          g.stroke();
        }
        // The cue stick.
        const back = 14 + sh.power * 70;
        const ux = Math.cos(sh.angle);
        const uy = Math.sin(sh.angle);
        g.lineCap = 'round';
        g.strokeStyle = '#d6a76b';
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(cue.x - ux * back, cue.y - uy * back);
        g.lineTo(cue.x - ux * (back + 190), cue.y - uy * (back + 190));
        g.stroke();
        g.strokeStyle = '#1e293b';
        g.beginPath();
        g.moveTo(cue.x - ux * (back + 150), cue.y - uy * (back + 150));
        g.lineTo(cue.x - ux * (back + 190), cue.y - uy * (back + 190));
        g.stroke();
        // Power bar.
        rrect(g, W - 20, 120, 8, 200, 4);
        g.fillStyle = '#0006';
        g.fill();
        rrect(g, W - 20, 120 + 200 * (1 - sh.power), 8, 200 * sh.power, 4);
        g.fillStyle = sh.power > 0.8 ? '#ef4444' : sh.power > 0.5 ? '#f59e0b' : '#22c55e';
        g.fill();
      }
      if (cueAnim && clock - cueAnim.at < 0.15) {
        const k = (clock - cueAnim.at) / 0.15;
        const ux = Math.cos(cueAnim.angle);
        const uy = Math.sin(cueAnim.angle);
        const start = before.balls[0];
        const back = (14 + cueAnim.power * 70) * (1 - k);
        g.strokeStyle = '#d6a76b';
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(start.x - ux * back, start.y - uy * back);
        g.lineTo(start.x - ux * (back + 190), start.y - uy * (back + 190));
        g.stroke();
      }
      for (const b of s.balls) if (!b.in) drawBall(g, b);
      // Pulse the white when it's your shot.
      if (phase === 'aim' && !aim) {
        g.strokeStyle = `rgba(255,255,255,${0.4 + 0.3 * Math.sin(clock * 5)})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(cue.x, cue.y, R + 5, 0, Math.PI * 2);
        g.stroke();
      }
    }

    next();
    return () => {
      stopLoop();
      stopInput();
      t.clear();
    };
  },
};
