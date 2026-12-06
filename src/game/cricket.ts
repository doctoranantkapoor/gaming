/**
 * Cricket — Super Over. You bat: 12 balls (a pace over, then a spin over), 3 wickets.
 * Tap HIT (along the ground, safer) or LOFT (in the air: sixes, but you can be caught) right as the ball arrives.
 * The timing decides the shot. Daily challenge: the same 12 balls for everyone that day.
 */

export type BallKind = 'pace' | 'swing' | 'yorker' | 'bouncer' | 'slower' | 'spin';
export type ShotKind = 'ground' | 'loft';
export type Timing = 'perfect' | 'good' | 'early' | 'late' | 'miss';
export type OutHow = 'bowled' | 'caught' | 'stumped';

export interface Delivery {
  kind: BallKind;
  /** Shown to the player, in km/h. */
  speed: number;
  /** Seconds from the bowler letting go to the ball reaching your bat. */
  time: number;
  /** Sideways position when it reaches you (metres; 0 = middle stump, + = off side). */
  line: number;
  /** Sideways movement: swing in the air, or spin after it bounces. */
  drift: number;
  /** Where it bounces, in metres from the bowler's stumps. */
  bounceZ: number;
  /** How high the ball is when it reaches your bat (metres). */
  hitY: number;
}

export interface BallResult {
  runs: number;
  out: OutHow | null;
  timing: Timing;
  shot: ShotKind | null;
  /** Where the ball goes: -1 = far left … 1 = far right. */
  dir: number;
  text: string;
}

export interface Innings {
  seed: number;
  balls: Delivery[];
  /** Next ball to bowl. */
  i: number;
  runs: number;
  wickets: number;
  maxWickets: number;
  /** Chase mode: runs needed to win. */
  target: number | null;
  log: BallResult[];
  over: boolean;
}

export const PITCH = 20.12;
/** Where the bat meets the ball (just in front of the batting crease). */
export const HIT_Z = 18.6;
export const BALLS = 12;
export const WICKETS = 3;
export const MAX_RUNS = BALLS * 6;

/* ---------------- random numbers ---------------- */

/** Small seeded random number maker, so the daily challenge is the same for everyone. */
export function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let r = Math.imul(s ^ (s >>> 15), 1 | s);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function cricketDay(d: Date): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
export function cricketDailyId(d: Date): string {
  return `cricket-${cricketDay(d)}`;
}

/* ---------------- bowling ---------------- */

const PACE_MIX: [BallKind, number][] = [
  ['pace', 34],
  ['swing', 28],
  ['yorker', 13],
  ['bouncer', 13],
  ['slower', 12],
];

/** Faster balls reach you sooner (scaled down so people can react). */
export function travelTime(speed: number): number {
  return Math.min(1.85, Math.max(0.98, 2.5 - speed / 100));
}

function delivery(kind: BallKind, r: () => number): Delivery {
  const between = (a: number, b: number) => a + (b - a) * r();
  const speed = Math.round(
    kind === 'pace' ? between(128, 145) : kind === 'swing' ? between(120, 137) : kind === 'yorker' ? between(132, 146) : kind === 'bouncer' ? between(134, 148) : kind === 'slower' ? between(98, 112) : between(76, 92),
  );
  const side = r() < 0.5 ? -1 : 1;
  const drift = kind === 'swing' ? side * between(0.12, 0.3) : kind === 'spin' ? side * between(0.15, 0.35) : between(-0.04, 0.04);
  const line = between(-0.2, 0.32);
  const bounceZ = kind === 'yorker' ? between(18.3, 18.8) : kind === 'bouncer' ? between(9.5, 11.5) : kind === 'spin' ? between(14, 16.6) : between(13.2, 16.6);
  const hitY = kind === 'yorker' ? between(0.08, 0.2) : kind === 'bouncer' ? between(1.35, 1.6) : 0.35 + (18.6 - bounceZ) * 0.1 + between(-0.05, 0.05);
  return { kind, speed, time: travelTime(speed), line, drift, bounceZ, hitY };
}

/** 12 balls: an over from a fast bowler, then an over from a spinner. */
export function makeBalls(seed: number, n = BALLS): Delivery[] {
  const r = rng(seed);
  const total = PACE_MIX.reduce((a, [, w]) => a + w, 0);
  const out: Delivery[] = [];
  for (let i = 0; i < n; i++) {
    let kind: BallKind = 'spin';
    if (i < 6) {
      let pick = r() * total;
      for (const [k, w] of PACE_MIX) {
        if ((pick -= w) < 0) {
          kind = k;
          break;
        }
      }
    } else if (r() < 0.2) kind = 'slower';
    out.push(delivery(kind, r));
  }
  return out;
}

export function newInnings(seed: number, target: number | null = null): Innings {
  return { seed, balls: makeBalls(seed), i: 0, runs: 0, wickets: 0, maxWickets: WICKETS, target, log: [], over: false };
}

/** Chase mode: the computer team's score to beat. */
export function chaseTarget(r: () => number): number {
  return 14 + Math.floor(r() * 15);
}

/* ---------------- batting ---------------- */

/** Timing windows in ms. Slower balls give a little more time; yorkers less. */
export function windows(d: Delivery) {
  const scale = Math.min(1.25, Math.max(0.85, d.time / 1.2)) * (d.kind === 'yorker' ? 0.8 : 1);
  return { perfect: 45 * scale, good: 100 * scale, edge: 170 * scale };
}

/** How good your timing was. dt = when you swung minus the perfect moment (ms); null = no swing. */
export function timingOf(d: Delivery, dt: number | null): Timing {
  if (dt == null) return 'miss';
  const w = windows(d);
  const a = Math.abs(dt);
  if (a <= w.perfect) return 'perfect';
  if (a <= w.good) return 'good';
  if (a <= w.edge) return dt < 0 ? 'early' : 'late';
  return 'miss';
}

/** Would the ball hit the stumps if you miss it? */
export function onStumps(d: Delivery): boolean {
  return Math.abs(d.line + d.drift * 0.15) <= 0.14 && d.hitY <= 0.72;
}

const say = (runs: number) => (runs === 6 ? 'SIX!' : runs === 4 ? 'FOUR!' : runs === 0 ? 'Dot ball' : `${runs} run${runs > 1 ? 's' : ''}`);

/**
 * What happens to one ball. `r` is a random number 0–1 (for edges and catches).
 * Ground shots are safe but max 4; lofted shots can go for 6 but can be caught.
 */
export function shotResult(d: Delivery, shot: ShotKind | null, dt: number | null, r: number): BallResult {
  const timing = shot ? timingOf(d, dt) : 'miss';
  const dir = timing === 'early' ? -0.55 - r * 0.45 : timing === 'late' ? 0.55 + r * 0.45 : (r - 0.5) * 0.8;
  const res = (runs: number, out: OutHow | null = null, text?: string): BallResult => ({
    runs,
    out,
    timing,
    shot,
    dir,
    text: text ?? (out ? `OUT! ${out[0].toUpperCase()}${out.slice(1)}` : say(runs)),
  });

  if (timing === 'miss') {
    if (onStumps(d)) return res(0, 'bowled');
    if (shot === 'loft' && d.kind === 'spin' && r < 0.25) return res(0, 'stumped');
    return res(0, null, shot ? 'Beaten! Dot ball' : 'Left alone');
  }
  const edge = timing === 'early' || timing === 'late';

  if (d.kind === 'bouncer') {
    if (shot === 'loft') {
      if (timing === 'perfect') return res(6, null, 'Hooked for SIX!');
      if (timing === 'good') return r < 0.25 ? res(0, 'caught') : res(4);
      return r < 0.6 ? res(0, 'caught') : res(1);
    }
    return res(timing === 'perfect' ? 2 : timing === 'good' ? 1 : 0, null, timing === 'perfect' || timing === 'good' ? undefined : 'Ducked under it');
  }

  if (d.kind === 'yorker') {
    if (shot === 'loft') {
      if (timing === 'perfect') return res(6);
      if (timing === 'good') return r < 0.4 ? res(0, 'caught') : res(2);
      return onStumps(d) ? res(0, 'bowled') : res(0, null, 'Dug it out');
    }
    if (timing === 'perfect') return res(4);
    if (timing === 'good') return res(r < 0.5 ? 1 : 2);
    return res(0, null, 'Dug it out');
  }

  if (shot === 'loft') {
    if (timing === 'perfect') return res(6);
    if (timing === 'good') return r < 0.55 ? res(6) : r < 0.8 ? res(4) : res(0, 'caught');
    if (d.kind === 'swing' && timing === 'late' && r < 0.3) return res(0, 'caught', 'OUT! Caught behind');
    return r < 0.5 ? res(0, 'caught') : res(r < 0.8 ? 2 : 1);
  }
  if (timing === 'perfect') return res(4);
  if (timing === 'good') return res(r < 0.35 ? 4 : r < 0.75 ? 2 : 1);
  if (edge && d.kind === 'swing' && timing === 'late' && r < 0.15) return res(0, 'caught', 'OUT! Caught behind');
  return res(r < 0.6 ? 1 : 0, null, r < 0.6 ? '1 run (edge)' : 'Edged — no run');
}

export function applyBall(inn: Innings, b: BallResult): Innings {
  if (inn.over) return inn;
  const runs = inn.runs + b.runs;
  const wickets = inn.wickets + (b.out ? 1 : 0);
  const i = inn.i + 1;
  const over = i >= inn.balls.length || wickets >= inn.maxWickets || (inn.target != null && runs >= inn.target);
  return { ...inn, runs, wickets, i, log: [...inn.log, b], over };
}

export function won(inn: Innings): boolean | null {
  if (inn.target == null) return null;
  return inn.runs >= inn.target;
}

/* ---------------- where the ball is (for drawing) ---------------- */

/**
 * Ball position t seconds after release: x sideways, y height, z along the pitch (0 = bowler, 20.12 = your stumps).
 * Goes on past the bat (so a missed ball carries on to the stumps or the keeper).
 */
export function ballAt(d: Delivery, t: number): { x: number; y: number; z: number } {
  const v = HIT_Z / d.time;
  const z = v * t;
  const tb = d.bounceZ / v;
  const rx = -0.25; // the bowler's hand
  let x: number;
  if (d.kind === 'spin') {
    // Straight through the air, then it turns off the pitch.
    const bx = d.line - d.drift;
    x = t <= tb ? rx + (bx - rx) * (t / tb) : bx + d.drift * ((t - tb) / (d.time - tb));
  } else {
    // Swing bends the ball more and more as it travels.
    const u = t / d.time;
    x = rx + (d.line - d.drift - rx) * u + d.drift * u * u;
  }
  let y: number;
  if (t <= tb) {
    const k = t / tb;
    y = 0.04 + 2.11 * (1 - k) * (1 + 0.25 * k);
  } else {
    const k = (t - tb) / (d.time - tb);
    y = 0.04 + Math.max(0, (d.hitY - 0.04) * k * (2 - k));
  }
  return { x, y, z };
}
