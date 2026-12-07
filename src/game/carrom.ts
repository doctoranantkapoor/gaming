/**
 * Carrom: flick the striker from your baseline to knock coins into the four corner pockets.
 *
 * Classic: you are White or Black. Pocket all your 9 coins to win, but the red Queen must be
 * pocketed (and "covered" by pocketing one of your own coins right after) before your last coin.
 * Freestyle: any coin counts — White 20, Black 10, Queen 50. Most points when the board is clear wins.
 * Pocketing the striker is a foul. Pocketing a coin you're allowed to gives you another shot.
 *
 * The physics only uses + − × ÷ and √, so the same shot always plays out the same way on every device.
 * Board units: the playing surface is 100 × 100, (0,0) top-left. Player 0 shoots from the bottom.
 */
export type CarromMode = 'classic' | 'freestyle';
export type DiscKind = 'white' | 'black' | 'queen' | 'striker';

export const SIZE = 100;
export const COIN_R = 2.1;
export const STRIKER_R = 2.8;
export const POCKET_R = 3.4;
export const POCKETS: [number, number][] = [
  [POCKET_R, POCKET_R],
  [SIZE - POCKET_R, POCKET_R],
  [POCKET_R, SIZE - POCKET_R],
  [SIZE - POCKET_R, SIZE - POCKET_R],
];
/** Baselines: player 0 (bottom) and player 1 (top). */
export const BASE_Y = [86.5, 13.5];
export const BASE_MIN = 19;
export const BASE_MAX = 81;
export const MAX_SPEED = 290;
const FRICTION = 55;
const DAMP = 0.32;
const WALL_E = 0.72;
const DISC_E = 0.9;
const DT = 1 / 240;
export const DRY_LIMIT = 40;

export const CARROM_MODES: Record<CarromMode, { name: string; icon: string; blurb: string }> = {
  classic: { name: 'Classic', icon: '⚪', blurb: 'Pocket all 9 of your coins. Cover the red Queen before your last one.' },
  freestyle: { name: 'Freestyle', icon: '🔴', blurb: 'Any coin counts: White 20, Black 10, Queen 50. Most points wins.' },
};
export const POINTS: Record<Exclude<DiscKind, 'striker'>, number> = { white: 20, black: 10, queen: 50 };

export interface Disc {
  id: number;
  kind: DiscKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  m: number;
  /** Pocketed. */
  out: boolean;
}

export interface CarromPlayer {
  name: string;
  bot: boolean;
  /** Classic: which coins are yours. */
  color: 'white' | 'black';
}

export interface Shot {
  x: number;
  /** Direction, as a vector (does not need to be length 1). */
  dx: number;
  dy: number;
  /** 0..1 */
  power: number;
}

export interface CarromGame {
  mode: CarromMode;
  players: CarromPlayer[];
  discs: Disc[];
  turn: number;
  phase: 'aim' | 'moving' | 'over';
  /** Freestyle points. */
  points: number[];
  /** Who has the Queen: on the board, waiting for a cover by a player, or covered by a player. */
  queen: { state: 'board' } | { state: 'pending'; by: number } | { state: 'covered'; by: number };
  note: string;
  winner: number | null;
  /** Board points for the winner (Classic: rival coins left + 3 for the Queen). */
  score: number;
  shots: number;
  fouls: number[];
  /** Coins each player pocketed (for stats and rewards). */
  sunk: number[];
  /** What happened during the current shot. */
  cur: { pocketed: number[]; strikerIn: boolean };
  /** Shots in a row with nothing pocketed (the game ends if this gets silly). */
  dry: number;
  seq: number;
}

const coin = (id: number, kind: DiscKind, x: number, y: number): Disc => ({ id, kind, x, y, vx: 0, vy: 0, r: COIN_R, m: 1, out: false });

/** Queen in the middle, then two hexagonal rings: 9 white and 9 black. */
function rack(): Disc[] {
  const d = COIN_R * 2 + 0.02;
  const discs: Disc[] = [coin(1, 'queen', 50, 50)];
  const inner: DiscKind[] = ['white', 'black', 'white', 'black', 'white', 'black'];
  const corners: DiscKind[] = ['white', 'black', 'white', 'black', 'white', 'black'];
  const edges: DiscKind[] = ['black', 'white', 'black', 'white', 'black', 'white'];
  let id = 2;
  for (let i = 0; i < 6; i++) {
    // Angles in steps of 60°, written with exact cos/sin values so every device agrees.
    const [c, s] = HEX[i];
    discs.push(coin(id++, inner[i], 50 + c * d, 50 + s * d));
    discs.push(coin(id++, corners[i], 50 + c * 2 * d, 50 + s * 2 * d));
    const [c2, s2] = HEX[(i + 1) % 6];
    discs.push(coin(id++, edges[i], 50 + (c + c2) * d, 50 + (s + s2) * d));
  }
  return discs;
}
const R3 = Math.sqrt(3) / 2;
const HEX: [number, number][] = [
  [0, -1],
  [R3, -0.5],
  [R3, 0.5],
  [0, 1],
  [-R3, 0.5],
  [-R3, -0.5],
];

export function newCarrom(mode: CarromMode, players: { name: string; bot: boolean }[]): CarromGame {
  const ps: CarromPlayer[] = players.slice(0, 2).map((p, i) => ({ ...p, color: i === 0 ? 'white' : 'black' }));
  const g: CarromGame = {
    mode,
    players: ps,
    discs: [{ id: 0, kind: 'striker', x: 50, y: BASE_Y[0], vx: 0, vy: 0, r: STRIKER_R, m: 2.4, out: false }, ...rack()],
    turn: 0,
    phase: 'aim',
    points: [0, 0],
    queen: { state: 'board' },
    note: `${ps[0].name} breaks!`,
    winner: null,
    score: 0,
    shots: 0,
    fouls: [0, 0],
    sunk: [0, 0],
    cur: { pocketed: [], strikerIn: false },
    dry: 0,
    seq: 0,
  };
  return g;
}

export function cloneGame(g: CarromGame): CarromGame {
  return { ...g, players: g.players.map((p) => ({ ...p })), discs: g.discs.map((d) => ({ ...d })), points: [...g.points], fouls: [...g.fouls], sunk: [...g.sunk], cur: { pocketed: [...g.cur.pocketed], strikerIn: g.cur.strikerIn } };
}

export const striker = (g: CarromGame) => g.discs[0];

/** Is this a forward shot for the player (no shooting backwards)? */
export function forward(turn: number, dx: number, dy: number): boolean {
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return false;
  const f = turn === 0 ? -dy : dy;
  return f / len >= 0.08;
}

/** Can the striker sit here on the baseline (not on top of a coin)? */
export function canPlace(g: CarromGame, x: number): boolean {
  if (x < BASE_MIN || x > BASE_MAX) return false;
  const y = BASE_Y[g.turn];
  return g.discs.every((d) => d.kind === 'striker' || d.out || (d.x - x) ** 2 + (d.y - y) ** 2 >= (d.r + STRIKER_R) ** 2);
}

/** The free spot on the baseline nearest to x. */
export function nearestPlace(g: CarromGame, x: number): number {
  for (let k = 0; k <= 70; k++) {
    for (const s of [1, -1]) {
      const t = Math.min(BASE_MAX, Math.max(BASE_MIN, x + s * k * 0.5));
      if (canPlace(g, t)) return t;
    }
  }
  return x;
}

/** Put the striker on the baseline and start the shot. */
export function shoot(g0: CarromGame, shot: Shot): CarromGame {
  const g = cloneGame(g0);
  if (g.phase !== 'aim') return g0;
  const s = striker(g);
  const x = Math.min(BASE_MAX, Math.max(BASE_MIN, shot.x));
  if (!canPlace(g, x) || !forward(g.turn, shot.dx, shot.dy)) return g0;
  const len = Math.sqrt(shot.dx * shot.dx + shot.dy * shot.dy);
  const sp = Math.min(1, Math.max(0.04, shot.power)) * MAX_SPEED;
  Object.assign(s, { x, y: BASE_Y[g.turn], vx: (shot.dx / len) * sp, vy: (shot.dy / len) * sp, out: false });
  g.phase = 'moving';
  g.cur = { pocketed: [], strikerIn: false };
  g.shots++;
  g.seq++;
  return g;
}

export interface StepEvents {
  hits: number[];
  pocketed: Disc[];
}

/** Move everything forward by `ms` (in small fixed steps). Changes g. */
export function advance(g: CarromGame, ms: number, ev: StepEvents = { hits: [], pocketed: [] }): StepEvents {
  const n = Math.max(1, Math.round(ms / (DT * 1000)));
  for (let i = 0; i < n && g.phase === 'moving'; i++) step(g, ev);
  return ev;
}

function step(g: CarromGame, ev: StepEvents) {
  const ds = g.discs;
  for (const d of ds) {
    if (d.out || (d.vx === 0 && d.vy === 0)) continue;
    d.x += d.vx * DT;
    d.y += d.vy * DT;
    const sp = Math.sqrt(d.vx * d.vx + d.vy * d.vy);
    const ns = sp - (FRICTION + DAMP * sp) * DT;
    if (ns <= 0.6) {
      d.vx = 0;
      d.vy = 0;
    } else {
      d.vx *= ns / sp;
      d.vy *= ns / sp;
    }
    for (const [px, py] of POCKETS) {
      if ((d.x - px) ** 2 + (d.y - py) ** 2 < POCKET_R * POCKET_R) {
        d.out = true;
        d.vx = 0;
        d.vy = 0;
        if (d.kind === 'striker') g.cur.strikerIn = true;
        else g.cur.pocketed.push(d.id);
        ev.pocketed.push(d);
        break;
      }
    }
    if (d.out) continue;
    if (d.x < d.r) {
      d.x = d.r;
      d.vx = -d.vx * WALL_E;
      ev.hits.push(Math.abs(d.vx));
    } else if (d.x > SIZE - d.r) {
      d.x = SIZE - d.r;
      d.vx = -d.vx * WALL_E;
      ev.hits.push(Math.abs(d.vx));
    }
    if (d.y < d.r) {
      d.y = d.r;
      d.vy = -d.vy * WALL_E;
      ev.hits.push(Math.abs(d.vy));
    } else if (d.y > SIZE - d.r) {
      d.y = SIZE - d.r;
      d.vy = -d.vy * WALL_E;
      ev.hits.push(Math.abs(d.vy));
    }
  }
  for (let i = 0; i < ds.length; i++) {
    const a = ds[i];
    if (a.out) continue;
    for (let j = i + 1; j < ds.length; j++) {
      const b = ds[j];
      if (b.out) continue;
      if (a.vx === 0 && a.vy === 0 && b.vx === 0 && b.vy === 0) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const rr = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 === 0) continue;
      const dist = Math.sqrt(d2);
      const nx = dx / dist;
      const ny = dy / dist;
      const over = rr - dist;
      const ia = 1 / a.m;
      const ib = 1 / b.m;
      a.x -= nx * over * (ia / (ia + ib));
      a.y -= ny * over * (ia / (ia + ib));
      b.x += nx * over * (ib / (ia + ib));
      b.y += ny * over * (ib / (ia + ib));
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn >= 0) continue;
      const jj = (-(1 + DISC_E) * vn) / (ia + ib);
      a.vx -= jj * ia * nx;
      a.vy -= jj * ia * ny;
      b.vx += jj * ib * nx;
      b.vy += jj * ib * ny;
      ev.hits.push(-vn);
    }
  }
  if (ds.every((d) => d.out || (d.vx === 0 && d.vy === 0))) g.phase = 'aim';
}

export const atRest = (g: CarromGame) => g.phase !== 'moving';

/** Put a coin back in the middle (or the nearest free spot). */
function respot(g: CarromGame, d: Disc) {
  const free = (x: number, y: number) => g.discs.every((o) => o === d || o.out || o.kind === 'striker' || (o.x - x) ** 2 + (o.y - y) ** 2 >= (o.r + d.r + 0.05) ** 2);
  let x = 50;
  let y = 50;
  if (!free(x, y)) {
    search: for (let ring = 1; ring < 30; ring++) {
      const n = ring * 6;
      for (let k = 0; k < n; k++) {
        // Points around a hexagon-ish ring (no trig, so every device agrees).
        const t = (k / n) * 6;
        const side = Math.floor(t);
        const f = t - side;
        const [c1, s1] = HEX[side % 6];
        const [c2, s2] = HEX[(side + 1) % 6];
        const rx = (c1 + (c2 - c1) * f) * ring * 1.2;
        const ry = (s1 + (s2 - s1) * f) * ring * 1.2;
        if (free(50 + rx, 50 + ry)) {
          x = 50 + rx;
          y = 50 + ry;
          break search;
        }
      }
    }
  }
  Object.assign(d, { x, y, vx: 0, vy: 0, out: false });
}

export const coinsLeft = (g: CarromGame, kind: 'white' | 'black') => g.discs.filter((d) => d.kind === kind && !d.out).length;

/** After everything stops: apply the rules, decide whose turn it is, and set up the striker. */
export function settle(g0: CarromGame): CarromGame {
  if (g0.phase !== 'aim') return g0;
  const g = cloneGame(g0);
  const me = g.turn;
  const who = g.players[me].name;
  const byId = (id: number) => g.discs.find((d) => d.id === id)!;
  const sunk = g.cur.pocketed.map(byId);
  const queenNow = sunk.some((d) => d.kind === 'queen');
  const coinsNow = sunk.filter((d) => d.kind !== 'queen');
  const notes: string[] = [];
  let again = false;

  if (g.mode === 'classic') {
    const mine = coinsNow.filter((d) => d.kind === g.players[me].color);
    if (g.cur.strikerIn) {
      // Foul: what you pocketed comes back, plus one of your coins as a penalty.
      g.fouls[me]++;
      sunk.filter((d) => d.kind === 'queen' || d.kind === g.players[me].color).forEach((d) => respot(g, d));
      if (g.queen.state === 'pending' && g.queen.by === me) {
        respot(g, byId(1));
        g.queen = { state: 'board' };
      }
      const penalty = g.discs.find((d) => d.kind === g.players[me].color && d.out);
      if (penalty) respot(g, penalty);
      notes.push(`${who} pocketed the striker — foul!`);
    } else {
      g.sunk[me] += mine.length;
      if (g.queen.state === 'pending' && g.queen.by === me) {
        if (mine.length) {
          g.queen = { state: 'covered', by: me };
          notes.push(`${who} covered the Queen! 👑`);
        } else {
          respot(g, byId(1));
          g.queen = { state: 'board' };
          notes.push(`${who} missed the cover — the Queen goes back`);
        }
      }
      if (queenNow) {
        if (mine.length) {
          g.queen = { state: 'covered', by: me };
          notes.push(`${who} pocketed and covered the Queen! 👑`);
        } else {
          g.queen = { state: 'pending', by: me };
          notes.push(`${who} pocketed the Queen — now cover it!`);
        }
      }
      if (mine.length && !notes.length) notes.push(mine.length > 1 ? `${who} pocketed ${mine.length} coins!` : `${who} pocketed a coin!`);
      if (coinsNow.length > mine.length && !mine.length) notes.push(`${who} pocketed a rival coin`);
      again = mine.length > 0 || queenNow;
    }
    // Your last coin can't go in while the Queen is still out there.
    for (let p = 0; p < 2; p++) {
      const color = g.players[p].color;
      if (coinsLeft(g, color) === 0 && g.queen.state !== 'covered') {
        const last = sunk.filter((d) => d.kind === color).pop() ?? g.discs.find((d) => d.kind === color && d.out);
        if (last) {
          respot(g, last);
          if (p === me) {
            g.sunk[me] = Math.max(0, g.sunk[me] - 1);
            again = false;
          }
          notes.push(`The Queen must be covered before the last ${color} coin`);
        }
      }
    }
    for (const p of [me, 1 - me]) {
      if (coinsLeft(g, g.players[p].color) === 0 && g.queen.state === 'covered') {
        g.phase = 'over';
        g.winner = p;
        g.score = coinsLeft(g, g.players[1 - p].color) + (g.queen.by === p ? 3 : 0);
        notes.push(`${g.players[p].name} wins! 🏆`);
        break;
      }
    }
  } else {
    if (g.cur.strikerIn) {
      g.fouls[me]++;
      sunk.forEach((d) => respot(g, d));
      if (g.queen.state === 'pending' && g.queen.by === me) {
        respot(g, byId(1));
        g.queen = { state: 'board' };
      }
      g.points[me] = Math.max(0, g.points[me] - 10);
      notes.push(`${who} pocketed the striker — foul! −10`);
    } else {
      let gain = coinsNow.reduce((a, d) => a + POINTS[d.kind as 'white' | 'black'], 0);
      g.sunk[me] += coinsNow.length;
      if (g.queen.state === 'pending' && g.queen.by === me) {
        if (coinsNow.length) {
          g.queen = { state: 'covered', by: me };
          gain += POINTS.queen;
          notes.push(`${who} covered the Queen! +${POINTS.queen} 👑`);
        } else {
          respot(g, byId(1));
          g.queen = { state: 'board' };
          notes.push(`${who} missed the cover — the Queen goes back`);
        }
      }
      if (queenNow) {
        if (coinsNow.length || coinsLeft(g, 'white') + coinsLeft(g, 'black') === 0) {
          g.queen = { state: 'covered', by: me };
          gain += POINTS.queen;
          notes.push(`${who} pocketed and covered the Queen! +${POINTS.queen} 👑`);
        } else {
          g.queen = { state: 'pending', by: me };
          notes.push(`${who} pocketed the Queen — now cover it!`);
        }
      }
      g.points[me] += gain;
      if (gain && !notes.length) notes.push(`${who} +${gain}`);
      again = coinsNow.length > 0 || queenNow;
    }
    // Queen waiting for a cover but nothing left to cover it with: it counts now.
    if (g.queen.state === 'pending' && coinsLeft(g, 'white') + coinsLeft(g, 'black') === 0) {
      g.points[g.queen.by] += POINTS.queen;
      g.queen = { state: 'covered', by: g.queen.by };
    }
    if (g.discs.every((d) => d.kind === 'striker' || d.out)) {
      g.phase = 'over';
      g.winner = g.points[0] === g.points[1] ? null : g.points[0] > g.points[1] ? 0 : 1;
      g.score = g.winner == null ? 0 : g.points[g.winner];
      notes.push(g.winner == null ? 'It’s a draw!' : `${g.players[g.winner].name} wins! 🏆`);
    }
  }

  // Safety net: if nobody pockets anything for a long time, the leader wins.
  g.dry = sunk.length ? 0 : g.dry + 1;
  if (g.phase !== 'over' && g.dry >= DRY_LIMIT) {
    const a = g.mode === 'classic' ? coinsLeft(g, g.players[1].color) - coinsLeft(g, g.players[0].color) : g.points[0] - g.points[1];
    g.phase = 'over';
    g.winner = a === 0 ? null : a > 0 ? 0 : 1;
    g.score = 0;
    notes.push(`${DRY_LIMIT} shots with nothing pocketed — game over`);
    notes.push(g.winner == null ? 'It’s a draw!' : `${g.players[g.winner].name} wins! 🏆`);
  }

  if (g.phase !== 'over') {
    if (!again) {
      g.turn = 1 - me;
      if (!notes.length) notes.push(`${g.players[g.turn].name}’s turn`);
    } else notes.push('Shoot again!');
    const s = striker(g);
    Object.assign(s, { out: false, vx: 0, vy: 0, y: BASE_Y[g.turn] });
    s.x = nearestPlace(g, 50);
  }
  g.note = notes.join(' · ');
  g.cur = { pocketed: [], strikerIn: false };
  g.seq++;
  return g;
}

/** Play a whole shot instantly (for the computer player and tests). */
export function simulate(g: CarromGame, shot: Shot): CarromGame {
  let s = shoot(g, shot);
  if (s === g) return g;
  s = cloneGame(s);
  for (let t = 0; t < 12000 && s.phase === 'moving'; t += 50) advance(s, 50);
  if (s.phase === 'moving') for (const d of s.discs) Object.assign(d, { vx: 0, vy: 0 });
  s.phase = 'aim';
  return settle(s);
}

/* ---------------------------------------------------------------- computer player */

export type BotLevel = 'easy' | 'hard';

function wants(g: CarromGame, seat: number, d: Disc): boolean {
  if (d.out || d.kind === 'striker') return false;
  if (g.mode === 'freestyle') return true;
  if (d.kind === 'queen') return true;
  if (d.kind !== g.players[seat].color) return false;
  // Your last coin only helps once the Queen is covered (or you're covering her now).
  return coinsLeft(g, d.kind) > 1 || g.queen.state === 'covered' || (g.queen.state === 'pending' && g.queen.by === seat);
}

/** How good a result is for this seat. */
function value(before: CarromGame, after: CarromGame, seat: number): number {
  if (after.winner === seat) return 1000;
  if (after.winner != null && after.winner !== seat) return -1000;
  let v = 0;
  if (after.fouls[seat] > before.fouls[seat]) v -= 40;
  if (before.mode === 'freestyle') v += (after.points[seat] - before.points[seat]) * 1.2;
  else {
    const mine = before.players[seat].color;
    const theirs = mine === 'white' ? 'black' : 'white';
    v += (coinsLeft(before, mine) - coinsLeft(after, mine)) * 25;
    v -= (coinsLeft(before, theirs) - coinsLeft(after, theirs)) * 12;
    if (after.queen.state === 'covered' && before.queen.state !== 'covered') v += after.queen.by === seat ? 45 : -30;
    if (after.queen.state === 'pending' && after.queen.by === seat) v += 18;
  }
  if (after.turn === seat && after.phase !== 'over') v += 8;
  // Coins sitting behind your own baseline are hard to reach: a little bonus for freeing them.
  const reach = (gg: CarromGame) => gg.discs.filter((d) => wants(gg, seat, d) && (seat === 0 ? d.y < BASE_Y[0] - 3 : d.y > BASE_Y[1] + 3)).length;
  v += (reach(after) - reach(before)) * 3;
  return v;
}

/**
 * Choose a shot: aim each wanted coin at each pocket ("ghost ball"), try the best few for real
 * with the physics, then add a little wobble so the computer can be beaten.
 */
export function botShot(g: CarromGame, level: BotLevel = 'easy', rand: () => number = Math.random): Shot {
  const seat = g.turn;
  const by = BASE_Y[seat];
  type Cand = { shot: Shot; geo: number };
  const cands: Cand[] = [];
  const targets = g.discs.filter((d) => wants(g, seat, d));
  const blockers = g.discs.filter((d) => !d.out && d.kind !== 'striker');
  const clear = (ax: number, ay: number, bx: number, by2: number, skip: Disc | null, rad: number) => {
    const dx = bx - ax;
    const dy = by2 - ay;
    const L2 = dx * dx + dy * dy || 1;
    return blockers.every((o) => {
      if (o === skip) return true;
      const t = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.y - ay) * dy) / L2));
      const qx = ax + dx * t - o.x;
      const qy = ay + dy * t - o.y;
      return qx * qx + qy * qy >= (rad + o.r) ** 2;
    });
  };
  for (let x = BASE_MIN; x <= BASE_MAX; x += 3.1) {
    if (!canPlace(g, x)) continue;
    for (const c of targets) {
      for (const [px, py] of POCKETS) {
        const ux = c.x - px;
        const uy = c.y - py;
        const ul = Math.sqrt(ux * ux + uy * uy) || 1;
        const gx = c.x + (ux / ul) * (COIN_R + STRIKER_R);
        const gy = c.y + (uy / ul) * (COIN_R + STRIKER_R);
        const dx = gx - x;
        const dy = gy - by;
        const dl = Math.sqrt(dx * dx + dy * dy) || 1;
        if (!forward(seat, dx, dy)) continue;
        const cut = (dx / dl) * (-ux / ul) + (dy / dl) * (-uy / ul);
        if (cut < 0.3) continue;
        if (!clear(x, by, gx, gy, c, STRIKER_R) || !clear(c.x, c.y, px, py, c, COIN_R)) continue;
        const geo = (cut * cut) / (1 + dl / 90 + ul / 110);
        const power = Math.min(1, 0.22 + (dl / 100) * 0.35 + (ul / 100) * 0.55 / Math.max(0.35, cut));
        cands.push({ shot: { x, dx, dy, power }, geo });
      }
    }
  }
  cands.sort((a, b) => b.geo - a.geo);
  let best: Shot | null = null;
  let bestV = -Infinity;
  for (const c of cands.slice(0, level === 'hard' ? 14 : 5)) {
    for (const k of [0.85, 1, 1.25]) {
      const shot = { ...c.shot, power: Math.min(1, c.shot.power * k) };
      const v = value(g, simulate(g, shot), seat) + c.geo * 4;
      if (v > bestV) {
        bestV = v;
        best = shot;
      }
    }
  }
  // Bank shots: bounce off the far cushion or a side cushion to reach coins you can't hit straight.
  if (bestV < 10) {
    const bank: Shot[] = [];
    const farY = seat === 0 ? 0 : SIZE;
    for (const t of targets) {
      for (let x = BASE_MIN; x <= BASE_MAX; x += 4.4) {
        if (!canPlace(g, x)) continue;
        const mirrors: [number, number][] = [
          [t.x, 2 * farY - t.y],
          [-t.x, t.y],
          [2 * SIZE - t.x, t.y],
        ];
        for (const [mx, my] of mirrors) if (forward(seat, mx - x, my - by)) bank.push({ x, dx: mx - x, dy: my - by, power: 0.75 + rand() * 0.25 });
      }
    }
    for (let i = bank.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [bank[i], bank[j]] = [bank[j], bank[i]];
    }
    for (const shot of bank.slice(0, level === 'hard' ? 30 : 14)) {
      const v = value(g, simulate(g, shot), seat);
      if (v > bestV) {
        bestV = v;
        best = shot;
      }
    }
  }
  // Also try some random shots: they help when nothing lines up.
  if (bestV < 10) {
    for (let i = 0; i < (level === 'hard' ? 40 : 20); i++) {
      const x = BASE_MIN + rand() * (BASE_MAX - BASE_MIN);
      if (!canPlace(g, x)) continue;
      const t = targets[Math.floor(rand() * targets.length)];
      const dx = t ? t.x - x + (rand() * 2 - 1) * 25 : (rand() * 2 - 1) * 60;
      const dy = t ? t.y - by : seat === 0 ? -60 : 60;
      if (!forward(seat, dx, dy)) continue;
      const shot = { x, dx, dy, power: 0.35 + rand() * 0.6 };
      const v = value(g, simulate(g, shot), seat);
      if (v > bestV) {
        bestV = v;
        best = shot;
      }
    }
  }
  if (!best) {
    // Nothing lines up: a firm shot at the nearest coin we want (or the middle) to open things up.
    const x = nearestPlace(g, 50);
    const t = targets.sort((a, b) => (a.x - x) ** 2 + (a.y - by) ** 2 - ((b.x - x) ** 2 + (b.y - by) ** 2))[0];
    const tx = t ? t.x : 50;
    const ty = t ? t.y : 50;
    best = forward(seat, tx - x, ty - by) ? { x, dx: tx - x, dy: ty - by, power: g.shots === 0 ? 1 : 0.75 } : { x, dx: 0, dy: seat === 0 ? -1 : 1, power: 0.7 };
  }
  // Wobble: rotate the aim a little and change the power a little.
  // Easy misses quite often (about 4° off); Hard is close to perfect.
  const wob = level === 'hard' ? 0.022 : 0.075;
  const a = (rand() * 2 - 1) * wob;
  const ca = 1 - (a * a) / 2;
  const dx = best.dx * ca - best.dy * a;
  const dy = best.dx * a + best.dy * ca;
  const power = Math.min(1, Math.max(0.15, best.power * (1 + (rand() * 2 - 1) * (level === 'hard' ? 0.05 : 0.2))));
  return forward(seat, dx, dy) ? { x: best.x, dx, dy, power } : { ...best, power };
}

/** For the computer player's first move: break the pack hard, straight up the middle. */
export function breakShot(g: CarromGame): Shot {
  return { x: 50, dx: 0, dy: g.turn === 0 ? -1 : 1, power: 1 };
}
