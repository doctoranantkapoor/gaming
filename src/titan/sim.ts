/**
 * One Titans match: up to 16 players drop onto six giant creatures, loot blasters, and fight.
 * Every so often a Titan dives under the sea, so players must glide or fire a cannon to another one.
 * At the end the King Titan slowly sinks. The last player standing wins.
 *
 * Pure game rules, no drawing: the same code runs the match on a phone, in tests and (later) on the
 * host of an online match.
 */
import { KINDS, NO_LAND, SEA_R, STEP_UP, deckAt, dirToLocal, groundAt, moveTitans, rng, titanLift, toLocal, toWorld, wrapAngle, type Titan, makeTitans } from './world';
import type { Avatar } from '../game/avatar';

/* ---------------- weapons ---------------- */

export type WeaponId = 'zapper' | 'buzz' | 'storm' | 'thunder' | 'sky' | 'boom';

export interface Weapon {
  id: WeaponId;
  name: string;
  icon: string;
  color: string;
  /** Damage per hit (per pellet for the shotgun). */
  dmg: number;
  pellets: number;
  /** Aim wobble in radians. */
  spread: number;
  /** Shots per second. */
  rate: number;
  mag: number;
  reload: number;
  range: number;
  /** Spare ammo you get when you pick it up. */
  ammo: number;
  head: number;
  tier: number;
  rocket?: boolean;
  scope?: number;
}

export const WEAPONS: Record<WeaponId, Weapon> = {
  zapper: { id: 'zapper', name: 'P9 Pistol', icon: '🔫', color: '#7df9ff', dmg: 14, pellets: 1, spread: 0.014, rate: 3.6, mag: 12, reload: 1.1, range: 70, ammo: Infinity, head: 1.6, tier: 0 },
  buzz: { id: 'buzz', name: 'Hornet SMG', icon: '🐝', color: '#ffd43b', dmg: 9, pellets: 1, spread: 0.04, rate: 10, mag: 32, reload: 1.7, range: 45, ammo: 96, head: 1.5, tier: 1 },
  storm: { id: 'storm', name: 'Raptor AR', icon: '⚡', color: '#4dabf7', dmg: 14, pellets: 1, spread: 0.02, rate: 6.5, mag: 30, reload: 2, range: 95, ammo: 90, head: 1.7, tier: 2 },
  thunder: { id: 'thunder', name: 'Breaker Shotgun', icon: '💥', color: '#ff922b', dmg: 11, pellets: 8, spread: 0.085, rate: 1.15, mag: 6, reload: 2.3, range: 26, ammo: 18, head: 1.5, tier: 2 },
  sky: { id: 'sky', name: 'Hawk Sniper', icon: '🎯', color: '#b197fc', dmg: 72, pellets: 1, spread: 0.06, rate: 0.75, mag: 5, reload: 2.6, range: 280, ammo: 10, head: 2, tier: 3, scope: 3.2 },
  boom: { id: 'boom', name: 'Rocket Launcher', icon: '🚀', color: '#ff6b6b', dmg: 85, pellets: 1, spread: 0.01, rate: 0.6, mag: 1, reload: 2.2, range: 160, ammo: 4, head: 1, tier: 3, rocket: true },
};
export const LOOT_WEAPONS: [WeaponId, number][] = [
  ['buzz', 30],
  ['storm', 28],
  ['thunder', 20],
  ['sky', 11],
  ['boom', 7],
];

/* ---------------- players ---------------- */

export const EYE = 1.45;
export const BODY_H = 1.8;
export const BODY_R = 0.45;
export const MAX_HP = 100;
export const MAX_SHIELD = 100;
export const RUN = 7.6;
export const SPRINT = 10.6;
export const SWIM = 3.4;
export const GRAVITY = 24;
export const JUMP = 8.6;
const GLIDE_FALL = 3.6;
const GLIDE_SPEED = 10.5;
const SEA_Y = -0.6;

export type Mode = 'wait' | 'drop' | 'walk' | 'air' | 'glide' | 'fly' | 'swim' | 'ride';

/** Jet skis: top speed, how fast they pick up speed and turn, and how close you must be to hop on. */
export const SKI_MAX = 21;
const SKI_ACCEL = 10;
const SKI_TURN = 2.3;
export const SKI_REACH = 3.2;
/** Where a rider sits (height). */
export const SKI_SEAT = SEA_Y + 0.62;

/** What a player wants to do this moment (from touch/keys, or from a bot). */
export interface Cmd {
  /** Move direction in the world (length up to 1). */
  mx: number;
  mz: number;
  jump: boolean;
  fire: boolean;
  /** Where you are aiming. */
  yaw: number;
  pitch: number;
  zoom: boolean;
  reload: boolean;
  slot: -1 | 0 | 1 | 2;
  use: 'med' | 'juice' | null;
  sprint: boolean;
  /** Take (or let go of) the Titan's steering wheel, or hop on (or off) a jet ski. */
  helm: boolean;
}
export const IDLE: Cmd = { mx: 0, mz: 0, jump: false, fire: false, yaw: 0, pitch: 0, zoom: false, reload: false, slot: -1, use: null, sprint: false, helm: false };

export interface Player {
  id: number;
  name: string;
  avatar: Avatar;
  bot: boolean;
  /** 0..1, how good a bot is. */
  skill: number;
  /** Squad (-1 = on your own). */
  team: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  mode: Mode;
  /** Titan under your feet (or -1). */
  on: number;
  hp: number;
  shield: number;
  alive: boolean;
  /** Final place (1 = winner); 0 while still in. */
  place: number;
  kos: number;
  damage: number;
  /** Crates opened and head shots landed (for quests). */
  crates: number;
  heads: number;
  slots: [WeaponId, WeaponId | null, WeaponId | null];
  cur: 0 | 1 | 2;
  mag: [number, number, number];
  spare: [number, number, number];
  fireCd: number;
  reloadT: number;
  meds: number;
  juices: number;
  useT: number;
  using: 'med' | 'juice' | null;
  cannonCd: number;
  /** Which Titan to drop onto at the start. */
  dropOn: number;
  lastHitBy: number;
  /** Second chances used (knocked out early: you parachute back in once). */
  comebacks: number;
  /** The Titan whose wheel you're at (-1 = none), and which way you push the stick. */
  drive: number;
  steerX: number;
  steerZ: number;
  /** The jet ski you're riding (-1 = none). */
  ski: number;
  cmd: Cmd;
  /** For bots: their own brain. */
  brain?: unknown;
}

/** A jet ski: parked at a Titan's edge until someone rides it, then wherever it was left. */
export interface Ski {
  id: number;
  x: number;
  z: number;
  yaw: number;
  /** Speed along where it points. */
  v: number;
  rider: number;
  /** The Titan it's parked at (moves along with it), or -1 once it's loose. */
  dock: number;
  lx: number;
  lz: number;
  lyaw: number;
}

/* ---------------- loot ---------------- */

export type What = { w: WeaponId; ammo: number } | { item: 'med' | 'juice'; n: number } | { ammo: number };

export interface Crate {
  id: number;
  titan: number;
  x: number;
  z: number;
  y: number;
  open: boolean;
  what: What[];
}
export interface Loot {
  id: number;
  titan: number;
  /** Local position on its Titan (or world position when titan is -1, floating in the sea). */
  x: number;
  z: number;
  y: number;
  what: What;
  taken: boolean;
  /** Who dropped it (they can't grab it straight back) and until when. */
  from: number;
  fromUntil: number;
}
export interface Rocket {
  id: number;
  by: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

export type KoHow = 'shot' | 'boom' | 'sea' | 'left';

export type Ev =
  | { t: 'shot'; p: number; w: WeaponId; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; hit: 0 | 1 | 2 }
  | { t: 'hit'; p: number; by: number; dmg: number; head: boolean; shield: boolean }
  | { t: 'ko'; p: number; by: number; how: KoHow; w: WeaponId | null; back?: boolean; at?: [number, number, number] }
  | { t: 'boom'; x: number; y: number; z: number }
  | { t: 'pick'; p: number; text: string }
  | { t: 'crate'; id: number }
  | { t: 'cannon'; p: number; to: number }
  | { t: 'warn'; titan: number }
  | { t: 'dive'; titan: number }
  | { t: 'kingSink' }
  | { t: 'land'; p: number }
  | { t: 'splash'; p: number }
  | { t: 'reload'; p: number }
  | { t: 'heal'; p: number; item: 'med' | 'juice' }
  | { t: 'win'; p: number }
  | { t: 'helm'; p: number; titan: number }
  | { t: 'ski'; p: number; ski: number; on: boolean };

/**
 * Online play: what one device tells the others. Each device runs its own player (and the host also
 * runs the computer players and the Titans); these messages keep everyone's copy of the match in step.
 */
export type Net =
  | { k: 'shot'; p: number; w: WeaponId; a: number[]; hit: 0 | 1 | 2; r?: number[] }
  | { k: 'hit'; p: number; by: number; dmg: number; head: boolean; how: KoHow; w: WeaponId | null }
  | { k: 'ko'; p: number; by: number; how: KoHow; w: WeaponId | null; back?: boolean }
  | { k: 'boom'; x: number; y: number; z: number; by: number; r: number }
  | { k: 'crate'; id: number; by: number }
  | { k: 'take'; id: number }
  | { k: 'drop'; l: Loot }
  | { k: 'win'; p: number };

/** Where the host says a Titan is (online, on the other devices). */
export interface TitanNet {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  /** Turning speed (radians a second). */
  w: number;
  sink: number;
  /** Match time of the message. */
  at: number;
}

/* ---------------- the match ---------------- */

export interface Entrant {
  name: string;
  avatar: Avatar;
  bot: boolean;
  skill?: number;
  /** Squad number: squad mates can't hurt each other and win together. */
  team?: number;
}

/** Seconds to choose where to drop. */
export const PICK = 8;
export const WARN = 15;
/** When each Titan dives (seconds into the match), in order. */
export const DIVE_TIMES = [PICK + 125, PICK + 200, PICK + 265, PICK + 320, PICK + 365];
export const KING_SINK_AT = PICK + 405;
/** Knocked out before this? You parachute back in (once). */
export const SECOND_CHANCE = PICK + 90;
/** How close you must stand to grab a Titan's wheel. */
export const HELM_REACH = 2.8;
const KING_SINK_SPEED = 0.2;
const RUSH_AT = KING_SINK_AT + 120;

export type Bot = (m: Match, p: Player, dt: number) => void;

export class Match {
  time = 0;
  phase: 'pick' | 'play' | 'over' = 'pick';
  readonly titans: Titan[];
  readonly players: Player[] = [];
  readonly crates: Crate[] = [];
  readonly loot: Loot[] = [];
  readonly rockets: Rocket[] = [];
  readonly skis: Ski[] = [];
  events: Ev[] = [];
  winner = -1;
  /** Titans in the order they dive. */
  readonly diveOrder: number[];
  kingSinking = false;
  /** Online: which players this device runs. The others move by messages from their own device. */
  readonly owned: boolean[] = [];
  /** This device runs the world: the Titans, the computer players and who wins. */
  auth = true;
  online = false;
  /** Messages for the other devices (online only). */
  net: Net[] = [];
  /** Online, not the host: the Titans as the host last saw them. */
  titanNet: (TitanNet | null)[] = [];
  private R: () => number;
  private nextId = 1;
  /** Ids for loot and rockets made on this device (each device has its own range online). */
  private idBase = 2_000_000;
  private idN = 0;
  private bot: Bot | null;

  constructor(opts: { seed: number; entrants: Entrant[]; bot?: Bot }) {
    this.R = rng(opts.seed ^ 0xa11ce);
    this.bot = opts.bot ?? null;
    this.titans = makeTitans(opts.seed);
    const others = this.titans.filter((t) => !t.deck.kind.king).map((t) => t.i);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(this.R() * (i + 1));
      [others[i], others[j]] = [others[j], others[i]];
    }
    this.diveOrder = others;
    others.forEach((ti, n) => (this.titans[ti].diveAt = DIVE_TIMES[n] ?? Infinity));
    // Crates and what's inside them.
    for (const t of this.titans)
      for (const c of t.deck.crates) this.crates.push({ id: this.nextId++, titan: t.i, x: c.x, z: c.z, y: c.y, open: false, what: this.rollCrate() });
    for (const t of this.titans)
      for (const d of t.deck.docks) {
        const w = toWorld(t, d.x, d.z);
        this.skis.push({ id: this.skis.length, x: w.x, z: w.z, yaw: t.yaw + d.yaw, v: 0, rider: -1, dock: t.i, lx: d.x, lz: d.z, lyaw: d.yaw });
      }
    opts.entrants.forEach((e, i) => this.players.push(this.makePlayer(i, e)));
    this.players.forEach(() => this.owned.push(true));
    this.titanNet = this.titans.map(() => null);
  }

  /**
   * Play online. `me` is your player; `slot` is your place in the squad (0 = first). The host also
   * runs the computer players and the Titans.
   */
  goOnline(me: number, slot: number, host: boolean) {
    this.online = true;
    this.auth = host;
    this.idBase = 2_000_000 + slot * 250_000;
    this.players.forEach((p, i) => (this.owned[i] = i === me || (host && p.bot)));
  }

  /** The host left: this device takes over the computer players and the Titans. */
  takeOver() {
    this.auth = true;
    for (const p of this.players) {
      if (!p.bot || this.owned[p.id]) continue;
      this.owned[p.id] = true;
      // We only saw the blaster in their hands: give them full ammo for it.
      const w = p.slots[p.cur] ?? 'zapper';
      p.slots = ['zapper', w === 'zapper' ? null : w, null];
      p.cur = w === 'zapper' ? 0 : 1;
      p.mag = [WEAPONS.zapper.mag, w === 'zapper' ? 0 : WEAPONS[w].mag, 0];
      p.spare = [Infinity, w === 'zapper' ? 0 : WEAPONS[w].ammo, 0];
      p.fireCd = p.reloadT = 0;
      p.brain = undefined;
      p.cmd = { ...IDLE, yaw: p.yaw };
    }
  }

  /** A player's device left the match (only the host calls this). */
  forfeit(id: number) {
    const q = this.players[id];
    if (!q?.alive) return;
    this.owned[id] = true;
    this.knockOut(q, -1, 'left', null);
  }

  private newId(): number {
    return this.idBase + this.idN++;
  }

  private rollCrate(): What[] {
    const R = this.R;
    const out: What[] = [];
    const roll = R();
    if (roll < 0.58) {
      let pick = R() * LOOT_WEAPONS.reduce((s, [, w]) => s + w, 0);
      let w: WeaponId = 'buzz';
      for (const [id, wt] of LOOT_WEAPONS) {
        if ((pick -= wt) <= 0) {
          w = id;
          break;
        }
      }
      out.push({ w, ammo: WEAPONS[w].ammo });
    } else if (roll < 0.78) out.push({ item: 'med', n: 2 });
    else if (roll < 0.95) out.push({ item: 'juice', n: 2 });
    else out.push({ ammo: 1 });
    if (R() < 0.35) out.push(R() < 0.5 ? { item: 'med', n: 1 } : { item: 'juice', n: 1 });
    return out;
  }

  private makePlayer(id: number, e: Entrant): Player {
    // Default drop: a random Titan (bigger ones more often).
    const weights = this.titans.map((t) => t.deck.hx * t.deck.hz);
    let pick = this.R() * weights.reduce((a, b) => a + b, 0);
    let dropOn = 0;
    for (let i = 0; i < weights.length; i++) if ((pick -= weights[i]) <= 0) {
      dropOn = i;
      break;
    }
    return {
      id,
      name: e.name,
      avatar: e.avatar,
      bot: e.bot,
      skill: e.skill ?? 0.5,
      team: e.team ?? -1,
      x: 0,
      y: 120,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      mode: 'wait',
      on: -1,
      hp: MAX_HP,
      shield: 0,
      alive: true,
      place: 0,
      kos: 0,
      damage: 0,
      crates: 0,
      heads: 0,
      slots: ['zapper', null, null],
      cur: 0,
      mag: [WEAPONS.zapper.mag, 0, 0],
      spare: [Infinity, 0, 0],
      fireCd: 0,
      reloadT: 0,
      meds: 1,
      juices: 0,
      useT: 0,
      using: null,
      cannonCd: 0,
      dropOn,
      lastHitBy: -1,
      comebacks: 0,
      drive: -1,
      steerX: 0,
      steerZ: 0,
      ski: -1,
      cmd: { ...IDLE },
    };
  }

  /* ---------------- helpers anyone can use ---------------- */

  alive(): Player[] {
    return this.players.filter((p) => p.alive);
  }
  /** Squad mates (can't hurt each other). */
  mates(a: number, b: number): boolean {
    const ta = this.players[a]?.team ?? -1;
    return ta >= 0 && a !== b && ta === this.players[b]?.team;
  }
  crateWorld(c: Crate): { x: number; y: number; z: number } {
    const t = this.titans[c.titan];
    const w = toWorld(t, c.x, c.z);
    return { x: w.x, y: c.y + titanLift(t, this.time), z: w.z };
  }
  lootWorld(l: Loot): { x: number; y: number; z: number } {
    if (l.titan < 0) return { x: l.x, y: SEA_Y + 0.3, z: l.z };
    const t = this.titans[l.titan];
    const w = toWorld(t, l.x, l.z);
    return { x: w.x, y: l.y + titanLift(t, this.time), z: w.z };
  }
  cannonWorld(ti: number, ci: number): { x: number; y: number; z: number } {
    const t = this.titans[ti];
    const c = t.deck.cannons[ci];
    const w = toWorld(t, c.x, c.z);
    return { x: w.x, y: c.y + titanLift(t, this.time), z: w.z };
  }
  /** The steering wheel on a Titan's back (world). */
  helmWorld(ti: number): { x: number; y: number; z: number } {
    const t = this.titans[ti];
    const h = t.deck.helm;
    const w = toWorld(t, h.x, h.z);
    return { x: w.x, y: h.y + titanLift(t, this.time), z: w.z };
  }
  /** Where the driver stands: just behind the wheel. */
  driveSpot(ti: number): { x: number; y: number; z: number } {
    const t = this.titans[ti];
    const h = t.deck.helm;
    const z = h.z - 1.05;
    const w = toWorld(t, h.x, z);
    return { x: w.x, y: deckAt(t.deck, h.x, z) + titanLift(t, this.time), z: w.z };
  }
  /** The Titan whose wheel this player could take right now, or -1. */
  canDrive(p: Player): number {
    if (!p.alive || p.mode !== 'walk' || p.on < 0 || p.drive >= 0) return -1;
    const t = this.titans[p.on];
    if (!t || (t.phase !== 'roam' && t.phase !== 'warn')) return -1;
    const w = this.helmWorld(p.on);
    if (Math.hypot(w.x - p.x, w.z - p.z) > HELM_REACH || Math.abs(w.y - p.y) > 1.6) return -1;
    if (this.driver(p.on) >= 0) return -1;
    return p.on;
  }
  /** The jet ski this player could hop on right now, or -1. */
  canRide(p: Player): number {
    if (!p.alive || p.ski >= 0 || p.drive >= 0) return -1;
    if (p.mode !== 'walk' && p.mode !== 'swim' && p.mode !== 'air' && p.mode !== 'glide') return -1;
    if (p.y - SEA_Y > 4.5) return -1;
    let best = -1;
    let bd = SKI_REACH;
    for (const k of this.skis) {
      if (k.rider >= 0) continue;
      const d = Math.hypot(k.x - p.x, k.z - p.z);
      if (d < bd) {
        bd = d;
        best = k.id;
      }
    }
    return best;
  }
  /** Who is at this Titan's wheel (-1 = nobody). */
  driver(ti: number): number {
    for (const q of this.players) if (q.alive && q.drive === ti) return q.id;
    return -1;
  }
  /**
   * Ground under a point: the land, a rock top, or a floor, step or roof. With `below`, only what's
   * no higher than that (so inside a house you stand on its floor, not on its roof).
   */
  support(x: number, z: number, below = Infinity): { h: number; titan: number } {
    const g = groundAt(this.titans, x, z, this.time);
    if (g.titan < 0) return g;
    const t = this.titans[g.titan];
    const l = toLocal(t, x, z);
    const lift = titanLift(t, this.time);
    let h = g.h;
    const cap = below - lift;
    for (const b of t.deck.buildings) {
      if (l.x < b.lo.x || l.x > b.hi.x || l.z < b.lo.z || l.z > b.hi.z) continue;
      for (const q of b.boxes) if (q.y1 <= cap && q.y1 + lift > h && l.x >= q.x0 && l.x <= q.x1 && l.z >= q.z0 && l.z <= q.z1) h = q.y1 + lift;
    }
    for (const o of t.deck.obstacles) {
      if (o.kind === 'rock') {
        const d = Math.hypot(l.x - o.x, l.z - o.z);
        if (d < o.r * 0.85) h = Math.max(h, o.y + o.h * Math.sqrt(1 - (d / o.r) ** 2) + lift);
      }
    }
    return { h, titan: g.titan };
  }
  /** Is this Titan safe to be on (not diving)? */
  safe(ti: number): boolean {
    const t = this.titans[ti];
    return t.phase === 'roam';
  }
  /** Seconds until the next dive warning or dive, for the HUD. */
  nextDive(): { titan: number; in: number; diving: boolean } | null {
    let best: { titan: number; in: number; diving: boolean } | null = null;
    for (const t of this.titans) {
      if (t.phase === 'gone' || !isFinite(t.diveAt)) continue;
      const left = t.diveAt - this.time;
      if (t.phase === 'dive') continue;
      if (!best || left < best.in) best = { titan: t.i, in: left, diving: t.phase === 'warn' };
    }
    return best;
  }

  /* ---------------- running the match ---------------- */

  step(dt: number) {
    if (this.phase === 'over') {
      this.time += dt;
      if (this.auth) moveTitans(this.titans, dt, this.time, this.R);
      else this.driftTitans(dt);
      this.stepRockets(dt);
      return;
    }
    this.time += dt;
    if (this.phase === 'pick' && this.time >= PICK) this.startDrop();
    this.stepTitans(dt);
    this.stepSkis(dt);
    if (this.phase !== 'play') return;
    if (this.bot) for (const p of this.players) if (p.alive && p.bot && this.owned[p.id]) this.bot(this, p, dt);
    for (const p of this.players) if (p.alive && this.owned[p.id]) this.stepPlayer(p, dt);
    this.separate();
    this.stepRockets(dt);
    this.pickups();
    if (this.auth) this.checkEnd();
  }

  /** Parked skis move with their Titan; loose ones drift to a stop; others' skis follow their riders. */
  private stepSkis(dt: number) {
    for (const k of this.skis) {
      if (k.rider >= 0) {
        const q = this.players[k.rider];
        if (!q || !q.alive || q.ski !== k.id) {
          k.rider = -1;
          continue;
        }
        if (!this.owned[q.id]) {
          k.x = q.x;
          k.z = q.z;
          k.v = Math.hypot(q.vx, q.vz);
          if (k.v > 0.6) k.yaw = Math.atan2(q.vx, q.vz);
        }
        continue;
      }
      if (k.dock >= 0) {
        const t = this.titans[k.dock];
        if (t.phase === 'dive' || t.phase === 'gone') k.dock = -1;
        else {
          const w = toWorld(t, k.lx, k.lz);
          k.x = w.x;
          k.z = w.z;
          k.yaw = t.yaw + k.lyaw;
          k.v = 0;
          continue;
        }
      }
      k.v *= Math.exp(-dt * 1.5);
      k.x += Math.sin(k.yaw) * k.v * dt;
      k.z += Math.cos(k.yaw) * k.v * dt;
      this.skiShore(k, dt);
    }
  }

  /** Keep a ski off the land: a Titan swimming into it pushes it away. True if it hit something. */
  private skiShore(k: Ski, dt: number): boolean {
    const r = Math.hypot(k.x, k.z);
    if (r > SEA_R - 1) {
      k.x *= (SEA_R - 1) / r;
      k.z *= (SEA_R - 1) / r;
    }
    const g = groundAt(this.titans, k.x, k.z, this.time);
    if (g.h === NO_LAND || g.h < SEA_Y) return false;
    const t = this.titans[g.titan];
    const ex = k.x - t.x;
    const ez = k.z - t.z;
    const d = Math.hypot(ex, ez) || 1;
    const push = Math.max(0.3, 6 * dt);
    k.x += (ex / d) * push;
    k.z += (ez / d) * push;
    return true;
  }

  /** Someone else got this ski first (online): get off it. */
  kickOffSki(p: Player) {
    if (p.ski >= 0) this.leaveSki(p);
  }

  /** Hop on a jet ski. */
  private mountSki(p: Player, id: number) {
    const k = this.skis[id];
    k.rider = p.id;
    k.dock = -1;
    p.ski = id;
    p.mode = 'ride';
    p.on = -1;
    p.using = null;
    p.drive = -1;
    p.x = k.x;
    p.z = k.z;
    p.y = SKI_SEAT;
    p.vy = 0;
    this.events.push({ t: 'ski', p: p.id, ski: id, on: true });
  }

  /** Get off a jet ski: hop up (and forward, with the ski's speed), or step onto a beach. */
  private leaveSki(p: Player, beach?: { x: number; z: number; h: number; titan: number }) {
    const k = this.skis[p.ski];
    if (k) {
      k.rider = -1;
      if (beach) k.v = 0;
    }
    p.ski = -1;
    if (beach) {
      p.x = beach.x;
      p.z = beach.z;
      p.y = beach.h;
      p.vx = p.vz = p.vy = 0;
      p.mode = 'walk';
      p.on = beach.titan;
    } else {
      p.mode = 'air';
      p.vy = JUMP;
      p.vx = k ? Math.sin(k.yaw) * k.v * 0.55 : 0;
      p.vz = k ? Math.cos(k.yaw) * k.v * 0.55 : 0;
      if (k) k.v *= 0.4;
      p.y = Math.max(p.y, SKI_SEAT + 0.2);
    }
    this.events.push({ t: 'ski', p: p.id, ski: k ? k.id : -1, on: false });
  }

  private startDrop() {
    this.phase = 'play';
    for (const p of this.players) {
      const t = this.titans[p.dropOn];
      const lx = (this.R() * 2 - 1) * t.deck.hx * 0.55;
      const lz = (this.R() * 2 - 1) * t.deck.hz * 0.55;
      const w = toWorld(t, lx, lz);
      p.x = w.x;
      p.z = w.z;
      p.y = 70 + this.R() * 20;
      p.mode = 'drop';
      p.yaw = p.cmd.yaw = Math.atan2(t.x - p.x, t.z - p.z);
    }
  }

  private stepTitans(dt: number) {
    // Remember where standing players are on their Titan, move the Titans, then put players back.
    const carried: { p: Player; t: Titan; x: number; z: number }[] = [];
    for (const p of this.players)
      if (p.alive && p.mode === 'walk' && p.on >= 0) {
        const t = this.titans[p.on];
        const l = toLocal(t, p.x, p.z);
        carried.push({ p, t, x: l.x, z: l.z });
      }
    const yaws = this.titans.map((t) => t.yaw);
    for (const t of this.titans) t.drive = null;
    for (const p of this.players)
      if (p.alive && p.drive >= 0) {
        const t = this.titans[p.drive];
        if (t && !t.drive) t.drive = { x: p.steerX, z: p.steerZ };
      }
    if (this.auth) moveTitans(this.titans, dt, this.time, this.R);
    else this.driftTitans(dt);
    for (const c of carried) {
      const w = toWorld(c.t, c.x, c.z);
      c.p.x = w.x;
      c.p.z = w.z;
      // Turn with the Titan, but keep aiming where you were aiming.
      const turn = c.t.yaw - yaws[c.t.i];
      c.p.yaw += turn;
    }
    for (const t of this.titans) {
      if (t.phase === 'roam' && this.time >= t.diveAt - WARN) {
        t.phase = 'warn';
        this.events.push({ t: 'warn', titan: t.i });
      }
      if (t.phase === 'warn' && this.time >= t.diveAt) {
        t.phase = 'dive';
        this.events.push({ t: 'dive', titan: t.i });
      }
      if (t.phase === 'dive') {
        t.sink += 2.4 * dt;
        if (t.sink > 34) t.phase = 'gone';
      }
      if (t.deck.kind.king && this.time >= KING_SINK_AT) {
        if (!this.kingSinking) {
          this.kingSinking = true;
          this.events.push({ t: 'kingSink' });
        }
        t.sink += KING_SINK_SPEED * dt;
      }
    }
  }

  /** Online, not the host: keep the Titans moving smoothly and gently pull them to where the host says. */
  private driftTitans(dt: number) {
    for (const t of this.titans) {
      const n = this.titanNet[t.i];
      if (!n || t.phase === 'gone') continue;
      t.vx = n.vx;
      t.vz = n.vz;
      t.x += n.vx * dt;
      t.z += n.vz * dt;
      t.yaw = wrapAngle(t.yaw + n.w * dt);
      const ahead = Math.max(0, Math.min(1, this.time - n.at));
      const ex = n.x + n.vx * ahead - t.x;
      const ez = n.z + n.vz * ahead - t.z;
      const ey = wrapAngle(n.yaw + n.w * ahead - t.yaw);
      if (Math.hypot(ex, ez) > 12) {
        t.x += ex;
        t.z += ez;
        t.yaw = wrapAngle(t.yaw + ey);
      } else {
        const k = Math.min(1, dt * 2.5);
        t.x += ex * k;
        t.z += ez * k;
        t.yaw = wrapAngle(t.yaw + ey * k);
      }
      if (Math.abs(n.sink - t.sink) > 0.4) t.sink += (n.sink - t.sink) * Math.min(1, dt * 2);
    }
  }

  private stepPlayer(p: Player, dt: number) {
    const c = p.cmd;
    p.fireCd = Math.max(0, p.fireCd - dt);
    p.cannonCd = Math.max(0, p.cannonCd - dt);
    p.pitch = Math.max(-1.35, Math.min(1.35, c.pitch));
    if (p.mode !== 'wait') p.yaw = c.yaw;

    // Weapons and items.
    const slot = c.slot;
    if (slot !== -1 && slot !== p.cur && p.slots[slot]) {
      p.cur = slot;
      p.reloadT = 0;
      p.fireCd = Math.max(p.fireCd, 0.25);
    }
    if (p.reloadT > 0) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) this.finishReload(p);
    } else if (c.reload) this.startReload(p);
    if (c.use && !p.using && p.mode !== 'swim') {
      if ((c.use === 'med' && p.meds > 0 && p.hp < MAX_HP) || (c.use === 'juice' && p.juices > 0 && p.shield < MAX_SHIELD)) {
        p.using = c.use;
        p.useT = c.use === 'med' ? 2.4 : 2;
      }
    }
    if (p.using) {
      if (c.fire || p.mode === 'swim') p.using = null;
      else {
        p.useT -= dt;
        if (p.useT <= 0) {
          if (p.using === 'med') {
            p.meds--;
            p.hp = Math.min(MAX_HP, p.hp + 45);
          } else {
            p.juices--;
            p.shield = Math.min(MAX_SHIELD, p.shield + 40);
          }
          this.events.push({ t: 'heal', p: p.id, item: p.using });
          p.using = null;
        }
      }
    }

    if (c.helm) {
      if (p.ski >= 0) this.leaveSki(p);
      else if (p.drive >= 0) p.drive = -1;
      else {
        const ti = this.canDrive(p);
        if (ti >= 0) {
          p.drive = ti;
          p.using = null;
          this.events.push({ t: 'helm', p: p.id, titan: ti });
        } else {
          const k = this.canRide(p);
          if (k >= 0) this.mountSki(p, k);
        }
      }
    }
    if (p.ski >= 0 && (p.mode !== 'ride' || this.skis[p.ski]?.rider !== p.id)) {
      if (this.skis[p.ski]?.rider === p.id) this.skis[p.ski].rider = -1;
      p.ski = -1;
      if (p.mode === 'ride') p.mode = 'swim';
    }
    if (p.drive >= 0) {
      const t = this.titans[p.drive];
      if (!t || t.phase === 'dive' || t.phase === 'gone' || p.mode !== 'walk') p.drive = -1;
    }
    this.move(p, dt);
    if (!p.alive) return;
    if (c.fire && !p.using && p.mode !== 'drop' && p.mode !== 'wait' && p.mode !== 'fly') this.fire(p);

    // The cold sea (on a jet ski you stay dry, until the very end).
    if (p.mode === 'swim' || (p.mode === 'ride' && this.time > RUSH_AT)) {
      const drain = this.time > RUSH_AT ? 14 : 5;
      this.hurt(p, drain * dt, p.lastHitBy, false, 'sea', null, true);
    }
  }

  private move(p: Player, dt: number) {
    const c = p.cmd;
    let len = Math.hypot(c.mx, c.mz);
    const mx = len > 1 ? c.mx / len : c.mx;
    const mz = len > 1 ? c.mz / len : c.mz;
    len = Math.min(1, len);
    const ease = (v: number, to: number, k: number) => v + (to - v) * Math.min(1, k * dt);
    let speed = RUN;
    if (c.sprint && len > 0.6 && !c.fire && !c.zoom) speed = SPRINT;
    if (p.using) speed *= 0.5;
    if (c.zoom) speed *= 0.6;

    if (p.drive >= 0 && p.mode === 'walk') {
      p.steerX = mx;
      p.steerZ = mz;
      if (c.jump) p.drive = -1;
      else {
        // Stand at the wheel: the stick steers the Titan instead of your feet.
        const w = this.driveSpot(p.drive);
        p.x = w.x;
        p.z = w.z;
        p.y = w.y;
        p.vx = p.vz = p.vy = 0;
        p.on = p.drive;
        return;
      }
    }
    if (p.mode === 'ride' && p.ski >= 0) {
      this.ride(p, mx, mz, len, dt);
      return;
    }
    switch (p.mode) {
      case 'wait':
        return;
      case 'drop':
        p.vx = ease(p.vx, mx * 13, 2);
        p.vz = ease(p.vz, mz * 13, 2);
        p.vy = -17;
        break;
      case 'glide':
        p.vx = ease(p.vx, mx * GLIDE_SPEED, 2.2);
        p.vz = ease(p.vz, mz * GLIDE_SPEED, 2.2);
        p.vy = ease(p.vy, -GLIDE_FALL, 4);
        break;
      case 'fly':
        p.vy -= GRAVITY * dt;
        p.vx += mx * 3 * dt;
        p.vz += mz * 3 * dt;
        break;
      case 'air':
        p.vy -= GRAVITY * dt;
        p.vx = ease(p.vx, mx * speed, 5);
        p.vz = ease(p.vz, mz * speed, 5);
        break;
      case 'walk':
        p.vx = ease(p.vx, mx * speed, 14);
        p.vz = ease(p.vz, mz * speed, 14);
        p.vy = 0;
        if (c.jump) {
          if (!this.tryCannon(p)) {
            p.vy = JUMP;
            p.mode = 'air';
            p.on = -1;
          }
        }
        break;
      case 'swim':
        p.vx = ease(p.vx, mx * SWIM, 4);
        p.vz = ease(p.vz, mz * SWIM, 4);
        p.vy = 0;
        break;
    }

    const ox = p.x;
    const oz = p.z;
    const oy = p.y;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y += p.vy * dt;
    if (p.vy > 0) this.ceiling(p, oy);
    // The edge of the sea.
    const r = Math.hypot(p.x, p.z);
    if (r > SEA_R) {
      p.x *= SEA_R / r;
      p.z *= SEA_R / r;
    }
    if (p.mode !== 'swim') this.collide(p);

    const g = this.support(p.x, p.z, Math.max(oy, p.y) + STEP_UP + 0.05);
    const land = g.h !== NO_LAND && g.h > SEA_Y;
    switch (p.mode) {
      case 'walk': {
        if (!land) {
          p.mode = 'air';
          p.on = -1;
        } else if (g.h < p.y - 0.7) {
          p.mode = 'air';
          p.on = -1;
          p.vy = 0;
        } else if (g.h > p.y + 1.0) {
          // Too high to step up (a wall or roof): stay where we were.
          p.x = ox;
          p.z = oz;
        } else {
          p.y = g.h;
          p.on = g.titan;
        }
        break;
      }
      case 'swim': {
        p.y = SEA_Y;
        if (land) {
          if (g.h < SEA_Y + 3.2) {
            p.mode = 'walk';
            p.y = g.h;
            p.on = g.titan;
          } else {
            // A Titan's high side is in the way (or swam into us): get pushed out from it.
            const t = this.titans[g.titan];
            const ex = p.x - t.x;
            const ez = p.z - t.z;
            const d = Math.hypot(ex, ez) || 1;
            p.x += (ex / d) * 0.6;
            p.z += (ez / d) * 0.6;
          }
        } else if (len > 0.1) {
          // Climb up a Titan's edge right in front of you.
          const ax = p.x + (mx / (len || 1)) * 0.9;
          const az = p.z + (mz / (len || 1)) * 0.9;
          const ahead = this.support(ax, az);
          if (ahead.h !== NO_LAND && ahead.h > SEA_Y && ahead.h < SEA_Y + 3.2) {
            p.x = ax;
            p.z = az;
            p.y = ahead.h;
            p.mode = 'walk';
            p.on = ahead.titan;
          }
        }
        break;
      }
      default: {
        // In the air: land on a Titan, or splash into the sea.
        if (land && p.y <= g.h) {
          if (p.mode !== 'air') this.events.push({ t: 'land', p: p.id });
          p.y = g.h;
          p.vy = 0;
          p.mode = 'walk';
          p.on = g.titan;
        } else if (p.y <= SEA_Y && (!land || g.h < SEA_Y)) {
          p.y = SEA_Y;
          p.vy = 0;
          p.mode = 'swim';
          p.on = -1;
          p.using = null;
          this.events.push({ t: 'splash', p: p.id });
        } else {
          const above = p.y - (land ? g.h : SEA_Y);
          if (p.mode === 'drop' && above < 26) p.mode = 'glide';
          // Jumping off a Titan's edge over the sea opens the glider (and so does a long fall).
          else if (p.mode === 'air' && p.vy < -2 && (above > 5 || (!land && p.y > 1.4))) p.mode = 'glide';
          else if (p.mode === 'fly' && p.vy < 0 && !land && p.y < 22) p.mode = 'glide';
        }
      }
    }
  }

  /** Riding a jet ski: the stick says where to go; it leans into turns, and runs up onto beaches. */
  private ride(p: Player, mx: number, mz: number, len: number, dt: number) {
    const k = this.skis[p.ski];
    if (p.cmd.jump) {
      this.leaveSki(p);
      return;
    }
    let target = 0;
    let dy = 0;
    if (len > 0.15) {
      const want = Math.atan2(mx, mz);
      dy = wrapAngle(want - k.yaw);
      const rate = SKI_TURN * (0.55 + 0.45 * Math.min(1, Math.abs(k.v) / 8));
      k.yaw = wrapAngle(k.yaw + Math.max(-rate * dt, Math.min(rate * dt, dy)));
      target = SKI_MAX * len * Math.max(0.3, Math.cos(Math.min(1.45, Math.abs(dy))));
    }
    const acc = target > k.v ? SKI_ACCEL : 7;
    k.v += Math.max(-acc * dt, Math.min(acc * dt, target - k.v));
    const fx = Math.sin(k.yaw);
    const fz = Math.cos(k.yaw);
    k.x += fx * k.v * dt;
    k.z += fz * k.v * dt;
    // The nose runs into land: a low beach you drive up onto (and hop off); a high side you bounce off.
    const nose = groundAt(this.titans, k.x + fx * 1.3, k.z + fz * 1.3, this.time);
    if (nose.h !== NO_LAND && nose.h > SEA_Y + 0.05) {
      if (nose.h < SEA_Y + 3.2 && len > 0.3 && Math.abs(dy) < 1.0) {
        const bx = k.x + fx * 1.9;
        const bz = k.z + fz * 1.9;
        const g = this.support(bx, bz, nose.h + 1.5);
        k.x -= fx * 0.8;
        k.z -= fz * 0.8;
        if (g.h !== NO_LAND && g.h > SEA_Y) {
          this.leaveSki(p, { x: bx, z: bz, h: g.h, titan: g.titan });
          return;
        }
      }
      k.x -= fx * k.v * dt * 1.5;
      k.z -= fz * k.v * dt * 1.5;
      k.v = -Math.abs(k.v) * 0.3;
    }
    if (this.skiShore(k, dt)) k.v *= 0.6;
    p.x = k.x;
    p.z = k.z;
    p.y = SKI_SEAT;
    p.vx = fx * k.v;
    p.vz = fz * k.v;
    p.vy = 0;
    p.on = -1;
  }

  /** Jumping up inside a building: bump your head on the ceiling. */
  private ceiling(p: Player, oy: number) {
    for (const t of this.titans) {
      if (t.phase === 'gone' || !t.deck.buildings.length) continue;
      const dx = p.x - t.x;
      const dz = p.z - t.z;
      if (dx * dx + dz * dz > (t.deck.reach + 2) ** 2) continue;
      const lift = titanLift(t, this.time);
      const l = toLocal(t, p.x, p.z);
      const head = p.y - lift + BODY_H;
      const was = oy - lift + BODY_H;
      for (const b of t.deck.buildings) {
        if (l.x < b.lo.x || l.x > b.hi.x || l.z < b.lo.z || l.z > b.hi.z) continue;
        for (const q of b.boxes) {
          if (q.y0 < was - 0.05 || q.y0 > head) continue;
          const r = BODY_R * 0.7;
          if (l.x < q.x0 - r || l.x > q.x1 + r || l.z < q.z0 - r || l.z > q.z1 + r) continue;
          p.y = q.y0 + lift - BODY_H;
          p.vy = Math.min(0, p.vy);
          return;
        }
      }
    }
  }

  /** Bump into trees, rocks and walls on the Titan you're on (or over). */
  private collide(p: Player) {
    for (const t of this.titans) {
      if (t.phase === 'gone') continue;
      const dx = p.x - t.x;
      const dz = p.z - t.z;
      if (dx * dx + dz * dz > (t.deck.reach + 2) ** 2) continue;
      const lift = titanLift(t, this.time);
      const l = toLocal(t, p.x, p.z);
      let lx = l.x;
      let lz = l.z;
      let moved = false;
      // Walls, steps and furniture: slide along them (low ones you just step onto).
      const feet = p.y - lift;
      for (const b of t.deck.buildings) {
        if (lx < b.lo.x - BODY_R || lx > b.hi.x + BODY_R || lz < b.lo.z - BODY_R || lz > b.hi.z + BODY_R) continue;
        if (feet > b.hi.y || feet + BODY_H < b.lo.y) continue;
        for (let pass = 0; pass < 2; pass++)
          for (const q of b.boxes) {
            if (q.y1 <= feet + STEP_UP || q.y0 >= feet + BODY_H - 0.05) continue;
            // Steps and floor edges: only your middle counts, so you can climb up onto them.
            const R = q.m === 'stair' || q.m === 'floor' || q.m === 'roof' ? 0.12 : BODY_R;
            const cx = Math.max(q.x0, Math.min(q.x1, lx));
            const cz = Math.max(q.z0, Math.min(q.z1, lz));
            const ex = lx - cx;
            const ez = lz - cz;
            const d2 = ex * ex + ez * ez;
            if (d2 >= R * R) continue;
            if (d2 > 1e-8) {
              const d = Math.sqrt(d2);
              lx = cx + (ex / d) * R;
              lz = cz + (ez / d) * R;
            } else {
              // Inside the box: out the nearest side.
              const px0 = lx - q.x0;
              const px1 = q.x1 - lx;
              const pz0 = lz - q.z0;
              const pz1 = q.z1 - lz;
              const m = Math.min(px0, px1, pz0, pz1);
              if (m === px0) lx = q.x0 - R;
              else if (m === px1) lx = q.x1 + R;
              else if (m === pz0) lz = q.z0 - R;
              else lz = q.z1 + R;
            }
            moved = true;
          }
      }
      for (const o of t.deck.obstacles) {
        if (o.kind === 'house' || o.kind === 'tower') continue;
        const top = o.y + o.h + lift;
        if (p.y >= top - 0.25 || p.y + BODY_H < o.y + lift) continue;
        if (o.r > 0) {
          const r = (o.kind === 'rock' ? o.r * 0.9 : o.r) + BODY_R;
          const ex = lx - o.x;
          const ez = lz - o.z;
          const d = Math.hypot(ex, ez);
          if (d < r && d > 1e-6) {
            lx = o.x + (ex / d) * r;
            lz = o.z + (ez / d) * r;
            moved = true;
          }
        } else {
          const hw = o.w / 2 + BODY_R;
          const hd = o.d / 2 + BODY_R;
          const ex = lx - o.x;
          const ez = lz - o.z;
          if (Math.abs(ex) < hw && Math.abs(ez) < hd) {
            const px = hw - Math.abs(ex);
            const pz = hd - Math.abs(ez);
            if (px < pz) lx = o.x + Math.sign(ex || 1) * hw;
            else lz = o.z + Math.sign(ez || 1) * hd;
            moved = true;
          }
        }
      }
      if (moved) {
        const w = toWorld(t, lx, lz);
        p.x = w.x;
        p.z = w.z;
      }
    }
  }

  private separate() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      if (!a.alive || a.mode === 'wait' || a.mode === 'ride') continue;
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        if (!b.alive || b.mode === 'wait' || b.mode === 'ride' || Math.abs(a.y - b.y) > 1.6) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < BODY_R * 2 && d > 1e-6) {
          // Only move players this device runs (the others are moved by their own device).
          const oa = this.owned[a.id];
          const ob = this.owned[b.id];
          if (!oa && !ob) continue;
          const push = BODY_R * 2 - d;
          const ka = oa ? (ob ? 0.5 : 1) : 0;
          const kb = ob ? (oa ? 0.5 : 1) : 0;
          a.x -= (dx / d) * push * ka;
          a.z -= (dz / d) * push * ka;
          b.x += (dx / d) * push * kb;
          b.z += (dz / d) * push * kb;
        }
      }
    }
  }

  /** Standing on a cannon and jumping fires you towards the Titan you're looking at. */
  private tryCannon(p: Player): boolean {
    if (p.on < 0 || p.cannonCd > 0) return false;
    const t = this.titans[p.on];
    for (let ci = 0; ci < t.deck.cannons.length; ci++) {
      const c = this.cannonWorld(p.on, ci);
      if (Math.hypot(c.x - p.x, c.z - p.z) > 2) continue;
      const to = this.cannonTarget(p);
      if (to < 0) return false;
      this.launch(p, to);
      return true;
    }
    return false;
  }

  /** The Titan you're looking at (or the nearest safe one). */
  cannonTarget(p: Player): number {
    let best = -1;
    let bestScore = Infinity;
    for (const t of this.titans) {
      if (t.i === p.on || t.phase === 'gone' || t.phase === 'dive') continue;
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      const ang = Math.abs(Math.atan2(Math.sin(Math.atan2(t.x - p.x, t.z - p.z) - p.cmd.yaw), Math.cos(Math.atan2(t.x - p.x, t.z - p.z) - p.cmd.yaw)));
      const score = ang * 120 + d * 0.2 + (t.phase === 'warn' ? 400 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = t.i;
      }
    }
    return best;
  }

  private launch(p: Player, to: number) {
    const t = this.titans[to];
    const lx = (this.R() * 2 - 1) * t.deck.hx * 0.3;
    const lz = (this.R() * 2 - 1) * t.deck.hz * 0.3;
    const d0 = Math.hypot(t.x - p.x, t.z - p.z);
    const T = Math.max(2.2, Math.min(5, d0 / 26));
    // Aim where the Titan will be when we arrive.
    const future = { ...t, x: t.x + t.vx * T, z: t.z + t.vz * T };
    const w = toWorld(future, lx, lz);
    const ty = deckAt(t.deck, lx, lz) + titanLift(t, this.time + T);
    p.vx = (w.x - p.x) / T;
    p.vz = (w.z - p.z) / T;
    p.vy = (ty - p.y) / T + 0.5 * GRAVITY * T;
    p.mode = 'fly';
    p.on = -1;
    p.cannonCd = 3;
    p.using = null;
    this.events.push({ t: 'cannon', p: p.id, to });
  }

  /* ---------------- shooting ---------------- */

  private startReload(p: Player) {
    const w = WEAPONS[p.slots[p.cur]!];
    if (p.mag[p.cur] >= w.mag || p.spare[p.cur] <= 0 || p.reloadT > 0) return;
    p.reloadT = w.reload;
    this.events.push({ t: 'reload', p: p.id });
  }
  private finishReload(p: Player) {
    const w = WEAPONS[p.slots[p.cur]!];
    const need = w.mag - p.mag[p.cur];
    const take = Math.min(need, p.spare[p.cur]);
    p.mag[p.cur] += take;
    if (isFinite(p.spare[p.cur])) p.spare[p.cur] -= take;
    p.reloadT = 0;
  }

  /** Direction you're aiming. */
  aimDir(p: Player): { x: number; y: number; z: number } {
    const cp = Math.cos(p.pitch);
    return { x: Math.sin(p.yaw) * cp, y: Math.sin(p.pitch), z: Math.cos(p.yaw) * cp };
  }

  private fire(p: Player) {
    if (p.fireCd > 0 || p.reloadT > 0) return;
    const w = WEAPONS[p.slots[p.cur]!];
    if (p.mag[p.cur] <= 0) {
      this.startReload(p);
      return;
    }
    p.mag[p.cur]--;
    p.fireCd = 1 / w.rate;
    const eye = { x: p.x, y: p.y + EYE, z: p.z };
    const d = this.aimDir(p);
    let spread = w.spread;
    if (Math.hypot(p.vx, p.vz) > 2) spread *= 1.35;
    if (p.mode !== 'walk' && p.mode !== 'swim') spread *= 1.6;
    if (p.cmd.zoom) spread *= w.scope ? 0.04 : 0.6;
    if (w.rocket) {
      const r: Rocket = { id: this.newId(), by: p.id, x: eye.x + d.x * 0.9, y: eye.y + d.y * 0.9, z: eye.z + d.z * 0.9, vx: d.x * 48, vy: d.y * 48, vz: d.z * 48, life: 4 };
      this.rockets.push(r);
      this.events.push({ t: 'shot', p: p.id, w: w.id, x0: eye.x, y0: eye.y, z0: eye.z, x1: eye.x + d.x * 3, y1: eye.y + d.y * 3, z1: eye.z + d.z * 3, hit: 0 });
      if (this.online) this.net.push({ k: 'shot', p: p.id, w: w.id, a: [eye.x, eye.y, eye.z, eye.x + d.x * 3, eye.y + d.y * 3, eye.z + d.z * 3].map(r2), hit: 0, r: [r.id, r.x, r.y, r.z, r.vx, r.vy, r.vz].map(r2) });
    } else {
      for (let k = 0; k < w.pellets; k++) {
        const dir = jitter(d, spread, this.R);
        const hit = this.cast(eye, dir, w.range, p.id);
        const end = hit ?? { t: w.range, x: eye.x + dir.x * w.range, y: eye.y + dir.y * w.range, z: eye.z + dir.z * w.range, player: -1, head: false };
        const kind = !hit ? 0 : hit.player >= 0 ? 2 : 1;
        this.events.push({ t: 'shot', p: p.id, w: w.id, x0: eye.x, y0: eye.y, z0: eye.z, x1: end.x, y1: end.y, z1: end.z, hit: kind });
        // Tell the others (one tracer per shotgun blast is plenty).
        if (this.online && k === 0) this.net.push({ k: 'shot', p: p.id, w: w.id, a: [eye.x, eye.y, eye.z, end.x, end.y, end.z].map(r2), hit: kind });
        if (hit && hit.player >= 0 && !this.mates(p.id, hit.player)) {
          const far = hit.t > w.range * 0.6 ? 0.75 : 1;
          this.hurt(this.players[hit.player], w.dmg * far * (hit.head ? w.head : 1), p.id, hit.head, 'shot', w.id);
        }
      }
    }
    if (p.mag[p.cur] === 0) this.startReload(p);
  }

  /**
   * A ray through the world: hits players (unless skipped), trees, rocks, houses and the Titans'
   * land. Returns the nearest hit, or null.
   */
  cast(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, max: number, skip: number, players = true, leaves = true): { t: number; x: number; y: number; z: number; player: number; head: boolean } | null {
    let best = max;
    let who = -1;
    let head = false;
    if (players)
      for (const q of this.players) {
        if (!q.alive || q.id === skip || q.mode === 'wait') continue;
        const t = rayCylinder(o, d, q.x, q.z, BODY_R, q.y, q.y + BODY_H);
        if (t !== null && t < best) {
          best = t;
          who = q.id;
          head = o.y + d.y * t > q.y + 1.42;
        }
      }
    for (const ti of this.titans) {
      if (ti.phase === 'gone') continue;
      // Skip Titans the ray can't reach.
      const cx = ti.x - o.x;
      const cz = ti.z - o.z;
      const along = cx * d.x + cz * d.z;
      const hl = Math.hypot(d.x, d.z) || 1;
      const perp = Math.abs(cx * d.z - cz * d.x) / hl;
      if (perp > ti.deck.reach + 6 || along < -ti.deck.reach - 6) continue;
      const lift = titanLift(ti, this.time);
      const lo = toLocal(ti, o.x, o.z);
      const ld = dirToLocal(ti, d.x, d.z);
      const O = { x: lo.x, y: o.y - lift, z: lo.z };
      const D = { x: ld.x, y: d.y, z: ld.z };
      for (const b of ti.deck.buildings) {
        const tb = rayBox(O, D, b.lo.x, b.lo.y, b.lo.z, b.hi.x, b.hi.y, b.hi.z);
        if (tb === null || tb >= best) continue;
        for (const q of b.boxes) {
          const t = rayBox(O, D, q.x0, q.y0, q.z0, q.x1, q.y1, q.z1);
          if (t !== null && t < best) {
            best = t;
            who = -1;
            head = false;
          }
        }
      }
      for (const ob of ti.deck.obstacles) {
        if (ob.kind === 'house' || ob.kind === 'tower') continue;
        let t: number | null;
        if (ob.r > 0) {
          const solidR = ob.kind === 'rock' ? ob.r : ob.kind === 'crystal' ? 0.8 : 0.45;
          const h = ob.kind === 'rock' ? ob.h : ob.kind === 'cactus' ? ob.h * 0.7 : ob.h * 0.55;
          t = rayCylinder(O, D, ob.x, ob.z, solidR, ob.y, ob.y + h);
          // Leafy tops stop bullets too.
          if (leaves && (ob.kind === 'tree' || ob.kind === 'pine' || ob.kind === 'palm')) {
            const t2 = rayCylinder(O, D, ob.x, ob.z, ob.kind === 'pine' ? 1.5 : 2, ob.y + ob.h * 0.45, ob.y + ob.h);
            if (t2 !== null && (t === null || t2 < t)) t = t2;
          }
        } else t = rayBox(O, D, ob.x - ob.w / 2, ob.y, ob.z - ob.d / 2, ob.x + ob.w / 2, ob.y + ob.h, ob.z + ob.d / 2);
        if (t !== null && t < best) {
          best = t;
          who = -1;
          head = false;
        }
      }
    }
    // The land itself (and the sea).
    const step = 0.9;
    for (let t = 0.6; t < best; t += step) {
      const x = o.x + d.x * t;
      const y = o.y + d.y * t;
      const z = o.z + d.z * t;
      if (y < SEA_Y - 0.2) {
        best = t;
        who = -1;
        break;
      }
      const g = groundAt(this.titans, x, z, this.time);
      if (g.h !== NO_LAND && y < g.h) {
        // Find the edge more exactly.
        let a = t - step;
        let b = t;
        for (let k = 0; k < 5; k++) {
          const m = (a + b) / 2;
          const gm = groundAt(this.titans, o.x + d.x * m, o.z + d.z * m, this.time);
          if (gm.h !== NO_LAND && o.y + d.y * m < gm.h) b = m;
          else a = m;
        }
        best = b;
        who = -1;
        break;
      }
    }
    if (best >= max && who < 0) return null;
    return { t: best, x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best, player: who, head };
  }

  /** Can a see b (no land or walls in between)? */
  canSee(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01) return true;
    const hit = this.cast(a, { x: dx / len, y: dy / len, z: dz / len }, len, -1, false);
    return !hit;
  }

  hurt(q: Player, dmg: number, by: number, head: boolean, how: KoHow, w: WeaponId | null, quiet = false) {
    if (!q.alive || dmg <= 0) return;
    if (!this.owned[q.id]) {
      // Someone run by another device: tell it, and show the hit here straight away.
      if (by >= 0 && by !== q.id && this.owned[by]) {
        this.players[by].damage += dmg;
        if (head) this.players[by].heads++;
      }
      if (!quiet) this.events.push({ t: 'hit', p: q.id, by, dmg: Math.round(dmg), head, shield: q.shield > 0 });
      this.net.push({ k: 'hit', p: q.id, by, dmg: Math.round(dmg * 10) / 10, head, how, w });
      return;
    }
    let shield = false;
    if (how !== 'sea' && q.shield > 0) {
      const s = Math.min(q.shield, dmg);
      q.shield -= s;
      dmg -= s;
      shield = true;
    }
    q.hp -= dmg;
    if (by >= 0 && by !== q.id) {
      q.lastHitBy = by;
      if (this.owned[by]) {
        this.players[by].damage += dmg;
        if (head) this.players[by].heads++;
      }
    }
    if (!quiet) this.events.push({ t: 'hit', p: q.id, by, dmg: Math.round(dmg + (shield ? 1 : 0)), head, shield });
    if (q.hp <= 0) this.knockOut(q, how === 'sea' ? q.lastHitBy : by, how, w);
  }

  private knockOut(q: Player, by: number, how: KoHow, w: WeaponId | null) {
    // Early on, a knock-out isn't the end: you drop your stuff and parachute back in (once).
    const back = how !== 'left' && this.phase === 'play' && this.time < SECOND_CHANCE && q.comebacks === 0;
    if (q.ski >= 0) {
      if (this.skis[q.ski]?.rider === q.id) this.skis[q.ski].rider = -1;
      q.ski = -1;
    }
    if (!back) {
      q.alive = false;
      q.hp = 0;
      q.using = null;
      q.drive = -1;
      q.place = this.alive().length + 1;
    }
    if (by >= 0 && by !== q.id && this.owned[by]) this.players[by].kos++;
    this.events.push({ t: 'ko', p: q.id, by, how, w, back, at: [q.x, q.y, q.z] });
    if (this.online) this.net.push({ k: 'ko', p: q.id, by, how, w, back });
    // Drop everything.
    const drops: What[] = [];
    for (let s = 1; s <= 2; s++) {
      const id = q.slots[s];
      if (id) drops.push({ w: id, ammo: Math.max(WEAPONS[id].mag, Math.min(WEAPONS[id].ammo, q.spare[s] + q.mag[s])) });
    }
    if (q.meds) drops.push({ item: 'med', n: q.meds });
    if (q.juices) drops.push({ item: 'juice', n: q.juices });
    drops.forEach((what, i) => {
      const a = (i / Math.max(1, drops.length)) * Math.PI * 2;
      this.dropLoot(q.x + Math.sin(a) * 0.9, q.z + Math.cos(a) * 0.9, what, -1, q.y);
    });
    if (back) this.comeBack(q);
  }

  /** Start again from the sky over a Titan that isn't about to dive, with just a pistol. */
  private comeBack(q: Player) {
    q.comebacks++;
    q.hp = MAX_HP;
    q.shield = 0;
    q.using = null;
    q.drive = -1;
    q.slots = ['zapper', null, null];
    q.cur = 0;
    q.mag = [WEAPONS.zapper.mag, 0, 0];
    q.spare = [Infinity, 0, 0];
    q.reloadT = 0;
    q.meds = 1;
    q.juices = 0;
    const ok = this.titans.filter((t) => t.phase === 'roam' && t.diveAt - this.time > 45);
    const t = ok.length ? ok[Math.floor(this.R() * ok.length)] : this.titans.find((t) => t.deck.kind.king)!;
    const w = toWorld(t, (this.R() * 2 - 1) * t.deck.hx * 0.5, (this.R() * 2 - 1) * t.deck.hz * 0.5);
    q.x = w.x;
    q.z = w.z;
    q.y = 75;
    q.vx = q.vy = q.vz = 0;
    q.mode = 'drop';
    q.on = -1;
    q.dropOn = t.i;
    q.brain = undefined;
  }

  private dropLoot(x: number, z: number, what: What, from: number, y = Infinity) {
    const g = this.support(x, z, y + 0.6);
    let l: Loot;
    if (g.titan < 0 || g.h < SEA_Y) l = { id: this.newId(), titan: -1, x, z, y: SEA_Y, what, taken: false, from, fromUntil: this.time + 2 };
    else {
      const t = this.titans[g.titan];
      const p = toLocal(t, x, z);
      l = { id: this.newId(), titan: g.titan, x: p.x, z: p.z, y: g.h - titanLift(t, this.time), what, taken: false, from, fromUntil: this.time + 2 };
    }
    this.loot.push(l);
    if (this.online) this.net.push({ k: 'drop', l: { ...l, x: r2(l.x), y: r2(l.y), z: r2(l.z) } });
  }

  private stepRockets(dt: number) {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      r.vy -= 3 * dt;
      const sp = Math.hypot(r.vx, r.vy, r.vz);
      const dir = { x: r.vx / sp, y: r.vy / sp, z: r.vz / sp };
      const hit = this.cast(r, dir, sp * dt, r.by);
      if (hit || r.life <= 0) {
        const at = hit ?? r;
        // Someone else's rocket: their device says where it blew up.
        if (this.owned[r.by]) this.explode(at.x, at.y, at.z, r.by, r.id);
        this.rockets.splice(i, 1);
        continue;
      }
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
    }
  }

  private explode(x: number, y: number, z: number, by: number, rid: number) {
    this.events.push({ t: 'boom', x, y, z });
    if (this.online && this.owned[by]) this.net.push({ k: 'boom', x: r2(x), y: r2(y), z: r2(z), by, r: rid });
    const R = 4.8;
    for (const q of this.players) {
      // Each device blasts only the players it runs.
      if (!q.alive || q.mode === 'wait' || !this.owned[q.id]) continue;
      const d = Math.hypot(q.x - x, q.y + 0.9 - y, q.z - z);
      if (d > R) continue;
      const k = Math.pow(1 - d / R, 0.7);
      // Knocked back (and up into the air).
      const hx = (q.x - x) / (d || 1);
      const hz = (q.z - z) / (d || 1);
      q.vx += hx * 9 * k;
      q.vz += hz * 9 * k;
      if (q.mode === 'walk') {
        q.mode = 'air';
        q.on = -1;
        q.vy = 7 * k;
      }
      if (q.id === by || this.mates(q.id, by)) continue; // your own (or a squad mate's) rocket only pushes you
      this.hurt(q, WEAPONS.boom.dmg * k, by, false, 'boom', 'boom');
    }
  }

  /* ---------------- loot ---------------- */

  private pickups() {
    for (const p of this.players) {
      if (!p.alive || (p.mode !== 'walk' && p.mode !== 'swim') || !this.owned[p.id]) continue;
      for (const c of this.crates) {
        if (c.open || this.titans[c.titan].phase === 'gone') continue;
        const w = this.crateWorld(c);
        if (Math.abs(w.x - p.x) > 1.7 || Math.abs(w.z - p.z) > 1.7 || Math.abs(w.y - p.y) > 2) continue;
        p.crates++;
        this.openCrate(c);
        if (this.online) this.net.push({ k: 'crate', id: c.id, by: p.id });
      }
      for (const l of this.loot) {
        if (l.taken) continue;
        if (l.titan >= 0 && this.titans[l.titan].phase === 'gone') {
          l.taken = true;
          continue;
        }
        const w = this.lootWorld(l);
        if (w.y < SEA_Y - 0.5) continue;
        if (Math.abs(w.x - p.x) > 1.5 || Math.abs(w.z - p.z) > 1.5 || Math.abs(w.y - p.y) > 2) continue;
        if (l.from === p.id && this.time < l.fromUntil) continue;
        if (this.take(p, l.what, w)) {
          l.taken = true;
          if (this.online) this.net.push({ k: 'take', id: l.id });
        }
      }
    }
    // Forget taken loot now and then.
    if (this.loot.length > 200) {
      const keep = this.loot.filter((l) => !l.taken);
      this.loot.length = 0;
      this.loot.push(...keep);
    }
  }

  /** Open a crate: its loot spills out around it (the same loot, with the same ids, on every device). */
  private openCrate(c: Crate) {
    c.open = true;
    this.events.push({ t: 'crate', id: c.id });
    c.what.forEach((what, i) => {
      const a = (i / c.what.length) * Math.PI * 2 + 0.5;
      this.loot.push({ id: 1_000_000 + c.id * 8 + i, titan: c.titan, x: c.x + Math.sin(a) * 0.6, z: c.z + Math.cos(a) * 0.6, y: c.y, what, taken: false, from: -1, fromUntil: 0 });
    });
  }

  /** Take something if it's useful. Returns true if it was taken. */
  take(p: Player, what: What, at: { x: number; z: number }): boolean {
    if ('w' in what) {
      const w = WEAPONS[what.w];
      const have = p.slots.indexOf(what.w);
      if (have >= 0) {
        if (have === 0) return false;
        p.spare[have] += what.ammo;
        this.events.push({ t: 'pick', p: p.id, text: `+${what.ammo} ${w.name} ammo` });
        return true;
      }
      let slot: 1 | 2 | 0 = p.slots[1] ? (p.slots[2] ? 0 : 2) : 1;
      if (slot === 0) {
        // Both full: swap out the weaker one if this one is better.
        const worse = WEAPONS[p.slots[1]!].tier <= WEAPONS[p.slots[2]!].tier ? 1 : 2;
        if (w.tier <= WEAPONS[p.slots[worse]!].tier) return false;
        const old = p.slots[worse]!;
        this.dropLoot(at.x + 0.6, at.z + 0.6, { w: old, ammo: Math.max(WEAPONS[old].mag, p.spare[worse] + p.mag[worse]) }, p.id, p.y);
        slot = worse;
      }
      p.slots[slot] = what.w;
      p.mag[slot] = w.mag;
      p.spare[slot] = Math.max(0, what.ammo - w.mag);
      if (p.cur === 0 || WEAPONS[p.slots[p.cur]!].tier < w.tier) {
        p.cur = slot;
        p.reloadT = 0;
      }
      this.events.push({ t: 'pick', p: p.id, text: `${w.icon} ${w.name}` });
      return true;
    }
    if ('item' in what) {
      if (what.item === 'med') {
        if (p.meds >= 5) return false;
        p.meds = Math.min(5, p.meds + what.n);
        this.events.push({ t: 'pick', p: p.id, text: '🩹 Med kit' });
      } else {
        if (p.juices >= 5) return false;
        p.juices = Math.min(5, p.juices + what.n);
        this.events.push({ t: 'pick', p: p.id, text: '🛡️ Shield juice' });
      }
      return true;
    }
    let any = false;
    for (let s = 1; s <= 2; s++) {
      const id = p.slots[s];
      if (id) {
        p.spare[s] += WEAPONS[id].mag * 2;
        any = true;
      }
    }
    if (any) this.events.push({ t: 'pick', p: p.id, text: '📦 Ammo' });
    return any;
  }

  private checkEnd() {
    const left = this.alive();
    // Over when one player is left, or everyone left is in the same squad.
    const team = left[0]?.team ?? -1;
    if (left.length > 1 && !(team >= 0 && left.every((p) => p.team === team))) return;
    const w = left[0] ?? [...this.players].sort((a, b) => a.place - b.place)[0];
    this.win(w.id);
    if (this.online) this.net.push({ k: 'win', p: w.id });
  }

  private win(id: number) {
    this.phase = 'over';
    this.winner = id;
    const w = this.players[id];
    // The whole squad wins together (even if some were knocked out).
    for (const p of this.players) if (p.id === id || (w.team >= 0 && p.team === w.team)) p.place = 1;
    this.events.push({ t: 'win', p: id });
  }

  /** A message from another device. */
  apply(e: Net) {
    switch (e.k) {
      case 'shot': {
        const [x0, y0, z0, x1, y1, z1] = e.a;
        if (!this.players[e.p] || this.owned[e.p]) return;
        this.events.push({ t: 'shot', p: e.p, w: e.w, x0, y0, z0, x1, y1, z1, hit: e.hit });
        if (e.r) {
          const [id, x, y, z, vx, vy, vz] = e.r;
          if (!this.rockets.some((r) => r.id === id)) this.rockets.push({ id, by: e.p, x, y, z, vx, vy, vz, life: 4 });
        }
        return;
      }
      case 'hit': {
        const q = this.players[e.p];
        // Only the device that runs this player changes their health.
        if (q && this.owned[q.id] && this.players[e.by] !== undefined) this.hurt(q, e.dmg, e.by, e.head, e.how, e.w);
        return;
      }
      case 'ko': {
        const q = this.players[e.p];
        if (!q || !q.alive || this.owned[q.id]) return;
        if (e.back) {
          // Knocked out early: they parachute back in (their own device moves them).
          if (e.by >= 0 && e.by !== e.p && this.owned[e.by]) this.players[e.by].kos++;
          this.events.push({ t: 'ko', p: e.p, by: e.by, how: e.how, w: e.w, back: true });
          return;
        }
        q.alive = false;
        q.hp = 0;
        q.using = null;
        q.place = this.alive().length + 1;
        if (e.by >= 0 && e.by !== e.p && this.owned[e.by]) this.players[e.by].kos++;
        this.events.push({ t: 'ko', p: e.p, by: e.by, how: e.how, w: e.w });
        return;
      }
      case 'boom': {
        const i = this.rockets.findIndex((r) => r.id === e.r);
        if (i >= 0) this.rockets.splice(i, 1);
        if (this.players[e.by]) this.explode(e.x, e.y, e.z, e.by, e.r);
        return;
      }
      case 'crate': {
        const c = this.crates.find((c) => c.id === e.id);
        if (c && !c.open) this.openCrate(c);
        return;
      }
      case 'take': {
        const l = this.loot.find((l) => l.id === e.id);
        if (l) l.taken = true;
        return;
      }
      case 'drop':
        if (!this.loot.some((l) => l.id === e.l.id)) this.loot.push({ ...e.l, fromUntil: this.time + 2 });
        return;
      case 'win': {
        if (this.phase === 'over' || !this.players[e.p]) return;
        this.win(e.p);
        return;
      }
    }
  }

  /** Take the events since last time. */
  drain(): Ev[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}

/* ---------------- maths ---------------- */

function r2(v: number) {
  return Math.round(v * 100) / 100;
}

function jitter(d: { x: number; y: number; z: number }, s: number, R: () => number) {
  if (s <= 0) return d;
  const g = () => (R() + R() + R() - 1.5) * 1.15;
  const x = d.x + g() * s;
  const y = d.y + g() * s;
  const z = d.z + g() * s;
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
}

/** Ray against an upright cylinder; returns the distance or null. */
export function rayCylinder(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, cx: number, cz: number, r: number, y0: number, y1: number): number | null {
  const ox = o.x - cx;
  const oz = o.z - cz;
  const a = d.x * d.x + d.z * d.z;
  if (a < 1e-9) {
    if (ox * ox + oz * oz > r * r) return null;
    const t = d.y > 0 ? y0 - o.y : o.y - y1;
    return t >= 0 ? t : null;
  }
  const b = ox * d.x + oz * d.z;
  const c = ox * ox + oz * oz - r * r;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  for (const t of [(-b - sq) / a, (-b + sq) / a]) {
    if (t < 0) continue;
    const y = o.y + d.y * t;
    if (y >= y0 && y <= y1) return t;
  }
  return null;
}

/** Ray against a box lined up with the axes; returns the distance or null. */
export function rayBox(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number | null {
  let tmin = 0;
  let tmax = Infinity;
  for (const [oo, dd, a, b] of [
    [o.x, d.x, x0, x1],
    [o.y, d.y, y0, y1],
    [o.z, d.z, z0, z1],
  ]) {
    if (Math.abs(dd) < 1e-9) {
      if (oo < a || oo > b) return null;
      continue;
    }
    let t1 = (a - oo) / dd;
    let t2 = (b - oo) / dd;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}

export { KINDS };
