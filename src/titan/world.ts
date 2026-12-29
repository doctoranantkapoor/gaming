/**
 * The Titans: giant living creatures that swim through the sea with land on their backs. The land
 * on each one (hills, trees, houses, loot crates, cannons) is built from a seed, so every device
 * builds the very same Titans. Units are metres; y is up; the sea is at y = 0.
 *
 * Each Titan has its own "local" frame: x to its right, z towards its head. A Titan moves and turns
 * through the sea, and everything on its back moves with it.
 */

export const SEA_R = 260; // the sea is a circle this big; nobody goes further

/* ---------------- random numbers and noise ---------------- */

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm(x: number, y: number, seed: number) {
  return noise(x, y, seed) * 0.6 + noise(x * 2.1, y * 2.1, seed + 7) * 0.28 + noise(x * 4.3, y * 4.3, seed + 13) * 0.12;
}
export const smooth = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
export const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/* ---------------- the six Titans ---------------- */

export type TitanId = 'turtle' | 'whale' | 'crab' | 'serpent' | 'mammoth' | 'king';
export type Flora = 'tree' | 'pine' | 'cactus' | 'crystal' | 'palm';

export interface Kind {
  id: TitanId;
  name: string;
  icon: string;
  /** Length (head to tail) and width of the land on its back. */
  L: number;
  W: number;
  /** Height of the middle of its back above the sea, and how hilly it is. */
  top: number;
  hill: number;
  ridge: number;
  speed: number;
  king?: boolean;
  colors: { top: number; top2: number; rock: number; rim: number; body: number; belly: number; glow: number };
  flora: Flora;
  floraN: number;
  houses: number;
  rocks: number;
  crates: number;
  cannons: number;
}

export const KINDS: Kind[] = [
  { id: 'turtle', name: 'Forest Turtle', icon: '🐢', L: 74, W: 60, top: 11, hill: 5, ridge: 0, speed: 2.6, colors: { top: 0x5cb83e, top2: 0x3f9130, rock: 0x7d8a6a, rim: 0x6b4f2a, body: 0x4f7d3a, belly: 0xd8c38a, glow: 0x9dff6a }, flora: 'tree', floraN: 30, houses: 2, rocks: 7, crates: 12, cannons: 2 },
  { id: 'whale', name: 'Snow Whale', icon: '🐋', L: 96, W: 40, top: 10, hill: 4, ridge: 3, speed: 3, colors: { top: 0xf4f7fb, top2: 0xd6e2ee, rock: 0x9aa7b5, rim: 0x3e566f, body: 0x35506d, belly: 0xe3ebf3, glow: 0x7fdcff }, flora: 'pine', floraN: 22, houses: 3, rocks: 6, crates: 11, cannons: 2 },
  { id: 'crab', name: 'Desert Crab', icon: '🦀', L: 58, W: 72, top: 9, hill: 4, ridge: 0, speed: 2.2, colors: { top: 0xeac46e, top2: 0xd8a952, rock: 0xb66a2a, rim: 0xa63d2a, body: 0xd1462f, belly: 0xf4a261, glow: 0xffc15e }, flora: 'cactus', floraN: 16, houses: 2, rocks: 13, crates: 11, cannons: 2 },
  { id: 'serpent', name: 'Lava Serpent', icon: '🐉', L: 94, W: 34, top: 12, hill: 5, ridge: 4, speed: 3.2, colors: { top: 0x434352, top2: 0x2f2f3b, rock: 0x5c4b51, rim: 0x1d1d24, body: 0x6d1f2f, belly: 0xff7b00, glow: 0xff5a1f }, flora: 'crystal', floraN: 18, houses: 2, rocks: 11, crates: 9, cannons: 2 },
  { id: 'mammoth', name: 'Jungle Mammoth', icon: '🐘', L: 72, W: 52, top: 13, hill: 5, ridge: 1, speed: 2.4, colors: { top: 0x2f9d4e, top2: 0x5aab34, rock: 0x6c757d, rim: 0x5e503f, body: 0x8d6e63, belly: 0xb39b8f, glow: 0xb8ff5e }, flora: 'palm', floraN: 28, houses: 3, rocks: 6, crates: 11, cannons: 2 },
  { id: 'king', name: 'King Titan', icon: '👑', L: 124, W: 92, top: 15, hill: 7, ridge: 2, speed: 1.5, king: true, colors: { top: 0x69c24a, top2: 0x4ea83a, rock: 0x9c8f7a, rim: 0x6e5a2e, body: 0x6c5b2f, belly: 0xe9c46a, glow: 0xffd43b }, flora: 'tree', floraN: 46, houses: 7, rocks: 12, crates: 30, cannons: 4 },
];

export type ObstacleKind = Flora | 'rock' | 'house' | 'tower';

/** Something solid on a Titan's back, in that Titan's local frame. Round ones use r; boxes use w × d. */
export interface Obstacle {
  kind: ObstacleKind;
  x: number;
  z: number;
  y: number;
  r: number;
  h: number;
  w: number;
  d: number;
  color: number;
}

export interface Spot {
  x: number;
  z: number;
  y: number;
}

/** The land on one Titan's back (local frame, never changes during a match). */
export interface Deck {
  kind: Kind;
  hx: number;
  hz: number;
  nx: number;
  nz: number;
  /** Heights on a 1 m grid; NO_LAND outside the back. */
  h: Float32Array;
  obstacles: Obstacle[];
  crates: Spot[];
  cannons: Spot[];
  /** The steering wheel near the head: whoever stands at it can drive the Titan. */
  helm: Spot;
  /** Houses (and the King's tower) you can walk into. */
  buildings: Building[];
  /** Where jet skis are parked in the water at the edge (and which way they point: out to sea). */
  docks: { x: number; z: number; yaw: number }[];
  /** Roughly how far from its middle the land reaches (for quick checks). */
  reach: number;
}

export const NO_LAND = -100;
/** Where the steering wheel stands, as a share of the half-length towards the head. */
export const HELM_Z = 0.68;
const RIM = 1.1;

/* ---------------- buildings you can walk into ---------------- */

export type BoxMat = 'wall' | 'floor' | 'roof' | 'parapet' | 'stair' | 'brick' | 'furn';
export type Furn = 'bed' | 'cupboard' | 'tank';
/** A solid box in a Titan's local frame: walls, floors, steps, furniture. */
export interface Box {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  m: BoxMat;
  f?: Furn;
}
/** A doorway or window (for drawing frames): centre on the wall's outer face and the way it faces. */
export interface Hole {
  x: number;
  z: number;
  nx: number;
  nz: number;
  y0: number;
  y1: number;
  w: number;
  door: boolean;
}
export interface Room {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y: number;
}
export interface Building {
  kind: 'house' | 'tower';
  x: number;
  z: number;
  /** Lowest ground under it, the ground-floor top and the roof top. */
  y: number;
  floor: number;
  top: number;
  /** Which wall colour (houses). */
  tint: number;
  boxes: Box[];
  holes: Hole[];
  /** Front and back doors: the middle of the doorway and the way out. */
  doors: { x: number; z: number; nx: number; nz: number; room: number }[];
  rooms: Room[];
  /** Doorways between rooms (the way from the first room into the second). */
  gaps: { x: number; z: number; nx: number; nz: number }[];
  /** The house itself and its outside stairs (to walk round). */
  core: { x0: number; z0: number; x1: number; z1: number };
  /** The way up, step by step: from outside on the ground to the top (for computer players). */
  path: Spot[];
  /** Outside stairs up to the roof: in front of the first step, the top step, and on the roof. */
  stairs: { foot: { x: number; z: number }; top: { x: number; z: number }; roof: { x: number; z: number } } | null;
  lo: { x: number; y: number; z: number };
  hi: { x: number; y: number; z: number };
}

/** How high a step you can walk up without jumping. */
export const STEP_UP = 0.55;
const WALL = 0.25;
const STOREY = 3.1;
const SLAB = 0.3;
const PARAPET = 0.95;
const RISE = 0.42;

type Opening = { c: number; w: number; y0: number; y1: number };

/** Cut doorways and windows out of a straight wall from a0 to a1 (along the wall), y from yb to yt. */
function wallRun(a0: number, a1: number, yb: number, yt: number, holes: Opening[], put: (s0: number, s1: number, y0: number, y1: number) => void) {
  let at = a0;
  for (const o of [...holes].sort((p, q) => p.c - q.c)) {
    const s0 = o.c - o.w / 2;
    const s1 = o.c + o.w / 2;
    if (s0 > at + 0.01) put(at, s0, yb, yt);
    if (o.y0 > yb + 0.01) put(s0, s1, yb, o.y0);
    if (o.y1 < yt - 0.01) put(s0, s1, o.y1, yt);
    at = s1;
  }
  if (a1 > at + 0.01) put(at, a1, yb, yt);
}

function finish(b: Omit<Building, 'lo' | 'hi'>): Building {
  const lo = { x: Infinity, y: Infinity, z: Infinity };
  const hi = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const q of b.boxes) {
    lo.x = Math.min(lo.x, q.x0);
    lo.y = Math.min(lo.y, q.y0);
    lo.z = Math.min(lo.z, q.z0);
    hi.x = Math.max(hi.x, q.x1);
    hi.y = Math.max(hi.y, q.y1);
    hi.z = Math.max(hi.z, q.z1);
  }
  return { ...b, lo, hi };
}

/**
 * A flat-roofed house: two rooms (front and back door, a doorway between), windows, a bed or a
 * cupboard in each room, outside stairs up to a roof with a low wall round it and a water tank.
 * `alongX`: the long side runs along x. Returns the building and the loot crate spots inside it.
 */
export function makeHouse(cx: number, cz: number, long: number, short: number, alongX: boolean, R: () => number, at: (x: number, z: number) => number): { b: Building; crates: Spot[] } {
  const L2 = long / 2;
  const S2 = short / 2;
  // House frame: u along the long side, v across it.
  const P = (u: number, v: number) => (alongX ? { x: cx + u, z: cz + v } : { x: cx + v, z: cz + u });
  const N = (nu: number, nv: number) => (alongX ? { nx: nu, nz: nv } : { nx: nv, nz: nu });
  const boxes: Box[] = [];
  const B = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, m: BoxMat, f?: Furn) => {
    const a = P(u0, v0);
    const c = P(u1, v1);
    boxes.push({ x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z), y0, y1, m, ...(f ? { f } : {}) });
  };
  const ground = (u: number, v: number) => {
    const p = P(u, v);
    return at(p.x, p.z);
  };
  let top = -Infinity;
  let low = Infinity;
  for (let u = -L2; u <= L2 + 0.01; u += 0.5)
    for (let v = -S2; v <= S2 + 0.01; v += 0.5) {
      const h = ground(Math.min(u, L2), Math.min(v, S2));
      top = Math.max(top, h);
      low = Math.min(low, h);
    }
  for (let u = -L2 - 1.5; u <= L2 + 1.5; u += 0.75)
    for (const v of [-S2, 0, S2 + 0.6, S2 + 1.2]) low = Math.min(low, ground(u, v));
  const floor = top + 0.15;
  const base = low - 0.4;
  const ceil = floor + STOREY;
  const roof = ceil + SLAB;

  // Two rooms if it's long enough (a thin wall with a doorway between them).
  const split = long >= 7.4;
  const pu = split ? (R() - 0.5) * 0.8 : 0;
  const pv = (R() * 2 - 1) * (S2 - WALL - 0.9);
  const rooms: [number, number][] = split
    ? [
        [-L2 + WALL, pu - 0.08],
        [pu + 0.08, L2 - WALL],
      ]
    : [[-L2 + WALL, L2 - WALL]];
  const dvF = (R() * 2 - 1) * (S2 - WALL - 0.95);
  const dvB = (R() * 2 - 1) * (S2 - WALL - 0.95);
  const DW = 1.4;
  const DH = 2.3;
  const holes: Hole[] = [];
  const hole = (u: number, v: number, nu: number, nv: number, o: Opening, door: boolean) => {
    const p = P(u, v);
    holes.push({ ...p, ...N(nu, nv), y0: o.y0, y1: o.y1, w: o.w, door });
  };
  const win = (c: number): Opening => ({ c, w: 1.2, y0: floor + 1.0, y1: floor + 2.1 });

  // Short walls (doors), across v.
  for (const [s, dv] of [
    [1, dvF],
    [-1, dvB],
  ] as const) {
    const ops: Opening[] = [{ c: dv, w: DW, y0: floor, y1: floor + DH }];
    const wv = -Math.sign(dv || 1) * (S2 - WALL - 1.0);
    if (Math.abs(wv - dv) > DW / 2 + 0.6 + 0.3) ops.push(win(wv));
    const u0 = s > 0 ? L2 - WALL : -L2;
    wallRun(-S2 + WALL, S2 - WALL, floor, ceil, ops, (a, b, y0, y1) => B(u0, u0 + WALL, a, b, y0, y1, 'wall'));
    for (const o of ops) hole(s * L2, o.c, s, 0, o, o.y0 === floor);
  }
  // Long walls: windows on one side (one per room); the stairs run up the other side.
  {
    const ops = rooms.map(([a, b]) => win((a + b) / 2));
    wallRun(-L2, L2, floor, ceil, ops, (a, b, y0, y1) => B(a, b, -S2, -S2 + WALL, y0, y1, 'wall'));
    for (const o of ops) hole(o.c, -S2, 0, -1, o, false);
    wallRun(-L2, L2, floor, ceil, [], (a, b, y0, y1) => B(a, b, S2 - WALL, S2, y0, y1, 'wall'));
  }
  const gaps: { x: number; z: number; nx: number; nz: number }[] = [];
  if (split) {
    wallRun(-S2 + WALL, S2 - WALL, floor, ceil, [{ c: pv, w: 1.3, y0: floor, y1: floor + 2.2 }], (a, b, y0, y1) => B(pu - 0.08, pu + 0.08, a, b, y0, y1, 'wall'));
    gaps.push({ ...P(pu, pv), ...N(1, 0) });
  }
  // Floor, roof, and the low wall round the roof.
  B(-L2, L2, -S2, S2, base, floor, 'floor');
  B(-L2, L2, -S2, S2, ceil, roof, 'roof');
  const pt = 0.2;
  const ptop = roof + PARAPET;
  B(-L2, L2, -S2, -S2 + pt, roof, ptop, 'parapet');
  B(L2 - pt, L2, -S2 + pt, S2 - pt, roof, ptop, 'parapet');
  B(-L2, -L2 + pt, -S2 + pt, S2 - pt, roof, ptop, 'parapet');

  // Outside stairs along the long side, up to a gap in the roof wall.
  const dir = R() < 0.5 ? 1 : -1;
  const uf = -dir * (L2 - 0.35);
  const g0 = ground(uf - dir * 0.5, S2 + 0.55);
  const n = Math.max(2, Math.ceil((roof - g0) / RISE));
  const r = (roof - g0) / n;
  const run = 0.42;
  let landA = 0;
  let landB = 0;
  for (let i = 0; i < n; i++) {
    const a = uf + dir * i * run;
    const b = i === n - 1 ? uf + dir * (i * run + 1.45) : uf + dir * (i + 1) * run;
    B(Math.min(a, b), Math.max(a, b), S2, S2 + 1.1, base, g0 + (i + 1) * r, 'stair');
    if (i === n - 1) {
      landA = Math.min(a, b);
      landB = Math.max(a, b);
    }
  }
  if (landA > -L2 + 0.01) B(-L2, landA, S2 - pt, S2, roof, ptop, 'parapet');
  if (landB < L2 - 0.01) B(landB, L2, S2 - pt, S2, roof, ptop, 'parapet');
  const landC = (landA + landB) / 2;
  const stairs = { foot: P(uf - dir * 1.25, S2 + 0.55), top: P(landC, S2 + 0.55), roof: P(landC, S2 - 1.2) };
  const path: Spot[] = [
    { ...stairs.foot, y: ground(uf - dir * 1.25, S2 + 0.55) },
    { ...stairs.top, y: roof },
    { ...stairs.roof, y: roof },
  ];
  const c0 = P(-L2, -S2);
  const c1 = P(L2, S2 + 1.1);
  const core = { x0: Math.min(c0.x, c1.x), x1: Math.max(c0.x, c1.x), z0: Math.min(c0.z, c1.z), z1: Math.max(c0.z, c1.z) };

  // Steps down from each door when the ground outside is lower.
  for (const [s, dv] of [
    [1, dvF],
    [-1, dvB],
  ] as const) {
    const drop = floor - ground(s * (L2 + 0.7), dv);
    if (drop <= 0.4) continue;
    const k = Math.ceil(drop / 0.4) - 1;
    const rr = drop / (k + 1);
    for (let i = 0; i < k; i++) {
      const a = s * (L2 + i * 0.45);
      const b = s * (L2 + (i + 1) * 0.45);
      B(Math.min(a, b), Math.max(a, b), dv - 0.85, dv + 0.85, base, floor - (i + 1) * rr, 'stair');
    }
  }

  // Furniture: a bed (or a cupboard) against a wall in each room, away from its door.
  const doorsOf = (i: number) => (split ? [i === 1 ? dvF : dvB] : [dvF, dvB]);
  const crates: Spot[] = [];
  rooms.forEach(([a, b], i) => {
    const uc = (a + b) / 2;
    const dvAvg = doorsOf(i).reduce((s, v) => s + v, 0) / doorsOf(i).length;
    const side = dvAvg > 0 ? -1 : 1;
    const inner = side * (S2 - WALL);
    const cupboard = side > 0 && R() < 0.5;
    if (cupboard) B(uc - 0.6, uc + 0.6, Math.min(inner, inner - side * 0.55), Math.max(inner, inner - side * 0.55), floor, floor + 1.9, 'furn', 'cupboard');
    else B(uc - 0.95, uc + 0.95, Math.min(inner, inner - side * 1.0), Math.max(inner, inner - side * 1.0), floor, floor + 0.5, 'furn', 'bed');
    const c = P(uc, -side * 0.45);
    crates.push({ x: c.x, z: c.z, y: floor });
  });
  // A water tank on the roof (cover up there), at the far end from the stairs.
  const tu = -dir * (L2 - 1.0);
  B(tu - 0.55, tu + 0.55, -S2 + 0.45, -S2 + 1.55, roof, roof + 1.25, 'furn', 'tank');
  if (R() < 0.5) {
    const c = P(dir * 0.6, -0.3);
    crates.push({ x: c.x, z: c.z, y: roof });
  }

  const doors = [
    { ...P(L2 - WALL / 2, dvF), ...N(1, 0), room: split ? 1 : 0 },
    { ...P(-L2 + WALL / 2, dvB), ...N(-1, 0), room: 0 },
  ];
  const roomBoxes = rooms.map(([a, b]) => {
    const p = P(a, -S2 + WALL);
    const q = P(b, S2 - WALL);
    return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z), y: floor };
  });
  const b = finish({ kind: 'house', x: cx, z: cz, y: base, floor, top: roof, tint: Math.floor(R() * 7), boxes, holes, doors, rooms: roomBoxes, gaps, stairs, core, path });
  return { b, crates };
}

/**
 * The King's brick watchtower: a door, stairs inside up to a second floor and on to the roof, slit
 * windows on both floors, and a battlement round the top.
 */
export function makeTower(cx: number, cz: number, at: (x: number, z: number) => number): { b: Building; crates: Spot[] } {
  const H = 3;
  const T = 0.35;
  const I = H - T;
  const boxes: Box[] = [];
  const B = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, m: BoxMat) => boxes.push({ x0: cx + x0, x1: cx + x1, z0: cz + z0, z1: cz + z1, y0, y1, m });
  let top = -Infinity;
  let low = Infinity;
  for (let x = -H; x <= H + 0.01; x += 0.5)
    for (let z = -H - 1.5; z <= H + 0.01; z += 0.5) {
      const h = at(cx + x, cz + z);
      if (z >= -H) top = Math.max(top, h);
      low = Math.min(low, h);
    }
  const F0 = top + 0.15;
  const F1 = F0 + 4.2;
  const F2 = F1 + 4.2;
  const base = low - 0.5;
  const yt = F2 + 1.1;
  const holes: Hole[] = [];
  const op = (c: number, w: number, y0: number, y1: number): Opening => ({ c, w, y0, y1 });
  const walls: { ops: Opening[]; put: (a: number, b: number, y0: number, y1: number) => void; hole: (c: number) => { x: number; z: number; nx: number; nz: number } }[] = [
    { ops: [op(0.7, 1.4, F0, F0 + 2.4), op(-1.0, 0.9, F1 + 1.0, F1 + 2.0)], put: (a, b, y0, y1) => B(a, b, -H, -I, y0, y1, 'brick'), hole: (c) => ({ x: cx + c, z: cz - H, nx: 0, nz: -1 }) },
    { ops: [op(0.5, 0.9, F0 + 1.0, F0 + 2.0), op(-1.2, 0.9, F1 + 1.0, F1 + 2.0)], put: (a, b, y0, y1) => B(a, b, I, H, y0, y1, 'brick'), hole: (c) => ({ x: cx + c, z: cz + H, nx: 0, nz: 1 }) },
    { ops: [op(0, 0.9, F0 + 1.0, F0 + 2.0), op(-2.0, 0.8, F1 + 1.0, F1 + 2.0)], put: (a, b, y0, y1) => B(I, H, a, b, y0, y1, 'brick'), hole: (c) => ({ x: cx + H, z: cz + c, nx: 1, nz: 0 }) },
    { ops: [op(2.05, 0.8, F1 + 1.0, F1 + 2.0)], put: (a, b, y0, y1) => B(-H, -I, a, b, y0, y1, 'brick'), hole: (c) => ({ x: cx - H, z: cz + c, nx: -1, nz: 0 }) },
  ];
  walls.forEach((w, i) => {
    // The x walls run the full width; the z walls fit between them.
    const [a0, a1] = i < 2 ? [-H, H] : [-I, I];
    wallRun(a0, a1, F0, yt, w.ops, w.put);
    for (const o of w.ops) holes.push({ ...w.hole(o.c), y0: o.y0, y1: o.y1, w: o.w, door: o.y0 === F0 && o.y1 - o.y0 > 2 });
  });
  B(-H, H, -H, H, base, F0, 'floor');
  // Stairs up the west wall to the first floor, then up the east wall to the roof.
  const z0 = -2.3;
  const zTop1 = z0 + 9 * RISE;
  for (let k = 1; k <= 9; k++) B(-I, -1.55, z0 + (k - 1) * RISE, z0 + k * RISE, base, F0 + k * RISE, 'stair');
  B(-1.55, I, -I, I, F1 - SLAB, F1, 'floor');
  B(-I, -1.55, zTop1, I, F1 - SLAB, F1, 'floor');
  const z2 = 2.3;
  const zTop2 = z2 - 9 * RISE;
  for (let k = 1; k <= 9; k++) B(1.55, I, z2 - k * RISE, z2 - (k - 1) * RISE, F1 - SLAB, F1 + k * RISE, 'stair');
  B(-I, 1.55, -I, I, F2 - SLAB, F2, 'roof');
  B(1.55, I, -I, zTop2, F2 - SLAB, F2, 'roof');
  // Steps down from the door when the ground outside is lower.
  const drop = F0 - at(cx + 0.7, cz - H - 0.7);
  if (drop > 0.4) {
    const k = Math.ceil(drop / 0.4) - 1;
    const rr = drop / (k + 1);
    for (let i = 0; i < k; i++) B(-0.2, 1.6, -H - (i + 1) * 0.45, -H - i * 0.45, base, F0 - (i + 1) * rr, 'stair');
  }
  const crates: Spot[] = [
    { x: cx + 0.6, z: cz + 0.7, y: F0 },
    { x: cx + 0.1, z: cz - 0.2, y: F1 },
    { x: cx - 0.6, z: cz + 0.4, y: F2 },
  ];
  const b = finish({
    kind: 'tower',
    x: cx,
    z: cz,
    y: base,
    floor: F0,
    top: F2,
    tint: 0,
    boxes,
    holes,
    doors: [{ x: cx + 0.7, z: cz - H + T / 2, nx: 0, nz: -1, room: 0 }],
    rooms: [{ x0: cx - I, z0: cz - I, x1: cx + I, z1: cz + I, y: F0 }],
    gaps: [],
    stairs: null,
    core: { x0: cx - H, z0: cz - H, x1: cx + H, z1: cz + H },
    path: [
      { x: cx + 0.7, z: cz - H - 1.4, y: at(cx + 0.7, cz - H - 1.4) },
      { x: cx + 0.7, z: cz - 1.8, y: F0 },
      { x: cx - 2.1, z: cz - 2.5, y: F0 },
      { x: cx - 2.1, z: cz + 2.15, y: F1 },
      { x: cx + 0.5, z: cz + 2.0, y: F1 },
      { x: cx + 2.1, z: cz + 2.5, y: F1 },
      { x: cx + 2.1, z: cz - 2.2, y: F2 },
      { x: cx - 0.6, z: cz + 0.2, y: F2 },
    ],
  });
  return { b, crates };
}

/** The building whose rooms contain this local point at about this height (-1 if none). */
export function buildingAt(d: Deck, x: number, z: number, y: number): { b: number; room: number } {
  for (let i = 0; i < d.buildings.length; i++) {
    const b = d.buildings[i];
    if (x < b.lo.x || x > b.hi.x || z < b.lo.z || z > b.hi.z) continue;
    for (let r = 0; r < b.rooms.length; r++) {
      const q = b.rooms[r];
      if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && y > q.y - 1 && y < b.top - 1) return { b: i, room: r };
    }
  }
  return { b: -1, room: -1 };
}

function deckHeight(k: Kind, x: number, z: number, seed: number) {
  const hx = k.W / 2;
  const hz = k.L / 2;
  const e = (x / hx) ** 2 + (z / hz) ** 2;
  if (e >= 1) return NO_LAND;
  const inner = 1 - e;
  const hills = Math.max(0, fbm(x / 21, z / 21, seed)) * k.hill * Math.min(1, inner * 1.6) + fbm(x / 8, z / 8, seed + 3) * 0.5 * inner;
  const ridge = k.ridge * Math.max(0, 1 - Math.abs(x) / hx) ** 2 * inner;
  const top = k.top + hills + ridge;
  const f = smooth(1, 0.62, e);
  return RIM + (top - RIM) * f;
}

export function makeDeck(k: Kind, seed: number): Deck {
  const R = rng(seed);
  const hx = k.W / 2;
  const hz = k.L / 2;
  const nx = Math.ceil(k.W) + 1;
  const nz = Math.ceil(k.L) + 1;
  const h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = deckHeight(k, -hx + i, -hz + j, seed);
  const deck: Deck = { kind: k, hx, hz, nx, nz, h, obstacles: [], crates: [], cannons: [], helm: { x: 0, z: 0, y: 0 }, buildings: [], docks: [], reach: Math.max(hx, hz) };
  const at = (x: number, z: number) => deckAt(deck, x, z);
  deck.helm = { x: 0, z: hz * HELM_Z, y: at(0, hz * HELM_Z) };
  const ell = (x: number, z: number) => (x / hx) ** 2 + (z / hz) ** 2;
  const slope = (x: number, z: number, s: number) =>
    Math.max(Math.abs(at(x + s, z) - at(x - s, z)), Math.abs(at(x, z + s) - at(x, z - s)));
  const obs = deck.obstacles;
  const free = (x: number, z: number, r: number) =>
    !obs.some((o) => (o.r > 0 ? Math.hypot(o.x - x, o.z - z) < r + o.r : Math.abs(o.x - x) < r + o.w / 2 && Math.abs(o.z - z) < r + o.d / 2)) &&
    !deck.cannons.some((c) => Math.hypot(c.x - x, c.z - z) < r + 3) &&
    Math.hypot(deck.helm.x - x, deck.helm.z - z) > r + 4 &&
    !deck.crates.some((c) => Math.hypot(c.x - x, c.z - z) < r + 1.5);
  const randIn = (maxE: number) => {
    for (let t = 0; t < 50; t++) {
      const x = (R() * 2 - 1) * hx;
      const z = (R() * 2 - 1) * hz;
      if (ell(x, z) < maxE) return { x, z };
    }
    return { x: 0, z: 0 };
  };

  // Cannons sit on flat spots around the middle, pointing outwards.
  for (let i = 0; i < k.cannons; i++) {
    const a = (i / k.cannons) * Math.PI * 2 + Math.PI / 2 + (R() - 0.5) * 0.3;
    let best = { x: 0, z: 0, s: 99 };
    for (const rr of [0.42, 0.48, 0.36, 0.54]) {
      const x = Math.cos(a) * hx * rr;
      const z = Math.sin(a) * hz * rr;
      const s = slope(x, z, 1.5);
      if (s < best.s) best = { x, z, s };
    }
    deck.cannons.push({ x: best.x, z: best.z, y: at(best.x, best.z) });
  }
  // The King's watchtower in the middle, then houses (each with loot inside).
  const houseCrates: Spot[] = [];
  const addBuilding = (b: Building, kind: 'house' | 'tower', crates: Spot[]) => {
    deck.buildings.push(b);
    obs.push({ kind, x: (b.lo.x + b.hi.x) / 2, z: (b.lo.z + b.hi.z) / 2, y: b.y, r: 0, h: b.hi.y - b.y, w: b.hi.x - b.lo.x, d: b.hi.z - b.lo.z, color: b.tint });
    houseCrates.push(...crates);
  };
  if (k.king) {
    const t = makeTower(0, 0, at);
    addBuilding(t.b, 'tower', t.crates);
  }
  for (let i = 0, t = 0; i < k.houses && t < 400; t++) {
    const p = randIn(0.45);
    const alongX = R() < 0.5;
    const long = 7.2 + R() * 1.8;
    const short = 5.2 + R() * 1.4;
    const hw = (alongX ? long : short) / 2 + 1.6;
    const hd = (alongX ? short : long) / 2 + 1.6;
    if (!free(p.x, p.z, Math.max(hw, hd) + 1.5)) continue;
    if ([[-1, -1], [1, -1], [-1, 1], [1, 1]].some(([sx, sz]) => ell(p.x + sx * hw, p.z + sz * hd) > 0.72)) continue;
    let lo = Infinity;
    let hi = -Infinity;
    for (let x = -hw; x <= hw; x += 1)
      for (let z = -hd; z <= hd; z += 1) {
        const h = at(p.x + x, p.z + z);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    if (hi - lo > 1.4) continue;
    const h = makeHouse(p.x, p.z, long, short, alongX, R, at);
    addBuilding(h.b, 'house', h.crates);
    i++;
  }
  for (let i = 0, t = 0; i < k.rocks && t < 200; t++) {
    const p = randIn(0.82);
    const r = 0.9 + R() * 1.5;
    if (!free(p.x, p.z, r + 1)) continue;
    obs.push({ kind: 'rock', x: p.x, z: p.z, y: at(p.x, p.z) - 0.3, r, h: r * 1.4, w: 0, d: 0, color: k.colors.rock });
    i++;
  }
  for (let i = 0, t = 0; i < k.floraN && t < 400; t++) {
    const p = randIn(0.84);
    if (!free(p.x, p.z, 2)) continue;
    obs.push({ kind: k.flora, x: p.x, z: p.z, y: at(p.x, p.z) - 0.2, r: k.flora === 'crystal' ? 0.8 : 0.5, h: 4.5 + R() * 3, w: 0, d: 0, color: 0 });
    i++;
  }
  // Loot crates: inside the buildings, and the rest anywhere.
  deck.crates.push(...houseCrates);
  for (let t = 0; deck.crates.length < k.crates && t < 400; t++) {
    const p = randIn(0.8);
    if (free(p.x, p.z, 1) && slope(p.x, p.z, 1) < 2) deck.crates.push({ x: p.x, z: p.z, y: at(p.x, p.z) });
  }
  // Jet skis in the water off the low edges: by the tail on both sides, and one up front.
  const want = k.king ? [0.62, 1.38, 0.88, 1.12].map((f) => f * Math.PI) : [0.75 * Math.PI, 1.25 * Math.PI, 1.82 * Math.PI];
  for (const a of want) {
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    let lr = 0;
    const big = Math.max(hx, hz);
    for (let r = 0; r < big * 1.2; r += 0.25) {
      const v = at((dx * r * hx) / big, (dz * r * hz) / big);
      if (v === NO_LAND || v < -0.6) break;
      lr = r;
    }
    const ex = (dx * lr * hx) / big;
    const ez = (dz * lr * hz) / big;
    // Straight out from the shore (the ellipse's normal there), a couple of metres into the water.
    const nx = ex / (hx * hx);
    const nz = ez / (hz * hz);
    const nl = Math.hypot(nx, nz) || 1;
    deck.docks.push({ x: ex + (nx / nl) * 2.6, z: ez + (nz / nl) * 2.6, yaw: Math.atan2(nx, nz) });
  }
  return deck;
}

/** Land height on a Titan's back at a local point (NO_LAND off its back). */
export function deckAt(d: Deck, x: number, z: number): number {
  const fx = x + d.hx;
  const fz = z + d.hz;
  if (fx < 0 || fz < 0 || fx > d.nx - 1 || fz > d.nz - 1) return NO_LAND;
  const i = Math.min(d.nx - 2, Math.floor(fx));
  const j = Math.min(d.nz - 2, Math.floor(fz));
  const u = fx - i;
  const v = fz - j;
  const a = d.h[j * d.nx + i];
  const b = d.h[j * d.nx + i + 1];
  const c = d.h[(j + 1) * d.nx + i];
  const e = d.h[(j + 1) * d.nx + i + 1];
  if (a === NO_LAND || b === NO_LAND || c === NO_LAND || e === NO_LAND) {
    // At the very edge: only count it if the nearest sample is land.
    const n = d.h[(v < 0.5 ? j : j + 1) * d.nx + (u < 0.5 ? i : i + 1)];
    return n === NO_LAND ? NO_LAND : n;
  }
  return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
}

/* ---------------- a Titan swimming in the sea ---------------- */

export type TitanPhase = 'roam' | 'warn' | 'dive' | 'gone';

export interface Titan {
  i: number;
  deck: Deck;
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  turn: number;
  /** How far it has sunk (0 = floating normally). */
  sink: number;
  phase: TitanPhase;
  /** When it starts to dive (seconds into the match), or Infinity. */
  diveAt: number;
  wx: number;
  wz: number;
  waypointT: number;
  /** Swimming speed right now (speeds up and slows down smoothly). */
  sp: number;
  /** Someone at the wheel: the way they push the stick (world direction, length up to 1), or null. */
  drive: { x: number; z: number } | null;
}

/** Local point → world point. */
export function toWorld(t: Titan, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(t.yaw);
  const s = Math.sin(t.yaw);
  return { x: t.x + lx * c + lz * s, z: t.z - lx * s + lz * c };
}
/** World point → local point. */
export function toLocal(t: Titan, x: number, z: number): { x: number; z: number } {
  const dx = x - t.x;
  const dz = z - t.z;
  const c = Math.cos(t.yaw);
  const s = Math.sin(t.yaw);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
/** World direction → local direction (no moving, just turning). */
export function dirToLocal(t: Titan, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(t.yaw);
  const s = Math.sin(t.yaw);
  return { x: x * c - z * s, z: x * s + z * c };
}
export function dirToWorld(t: Titan, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(t.yaw);
  const s = Math.sin(t.yaw);
  return { x: x * c + z * s, z: -x * s + z * c };
}

/** How high a Titan's back sits right now (it bobs a little as it swims). */
export function titanLift(t: Titan, time: number): number {
  return -t.sink + Math.sin(time * 0.7 + t.i * 1.7) * 0.12;
}

export interface GroundHit {
  h: number;
  titan: number;
}

/** The ground under a world point: the highest Titan back there, or the sea. */
export function groundAt(titans: Titan[], x: number, z: number, time: number): GroundHit {
  let best: GroundHit = { h: NO_LAND, titan: -1 };
  for (const t of titans) {
    if (t.phase === 'gone') continue;
    const dx = x - t.x;
    const dz = z - t.z;
    const r = t.deck.reach + 1;
    if (dx * dx + dz * dz > r * r) continue;
    const l = toLocal(t, x, z);
    const h = deckAt(t.deck, l.x, l.z);
    if (h === NO_LAND) continue;
    const y = h + titanLift(t, time);
    if (y > best.h) best = { h: y, titan: t.i };
  }
  return best;
}

export function makeTitans(seed: number): Titan[] {
  const R = rng(seed ^ 0x51f15e);
  const order = KINDS.map((k, i) => ({ k, i }));
  return order.map(({ k, i }) => {
    const deck = makeDeck(k, seed + i * 101);
    // The King starts in the middle; the others in a ring around it.
    const a = (i / (KINDS.length - 1)) * Math.PI * 2 + R() * 0.4;
    const rad = k.king ? 0 : 128 + R() * 20;
    const x = Math.sin(a) * rad;
    const z = Math.cos(a) * rad;
    const yaw = Math.atan2(-x, -z) + (R() - 0.5) * 1.6;
    return { i, deck, x, z, yaw, vx: 0, vz: 0, turn: 0.1, sink: 0, phase: 'roam' as TitanPhase, diveAt: Infinity, wx: x, wz: z, waypointT: 0, sp: k.speed, drive: null };
  });
}

/** How much faster than its own pace a Titan swims with someone at the wheel pushing hard. */
export const DRIVE_BOOST = 1.7;
/** Top speed with someone at the wheel (metres a second). */
export const DRIVE_MAX = 8.5;

/** Rough size for keeping Titans apart. */
export const titanRadius = (t: Titan) => (t.deck.hx + t.deck.hz) / 2;

/**
 * Move every Titan for dt seconds. They wander towards waypoints, keep a little apart (but pass
 * close enough to jump between), and drift towards the middle as the match goes on.
 */
export function moveTitans(titans: Titan[], dt: number, time: number, R: () => number) {
  const spread = Math.max(70, 150 - time * 0.3);
  for (const t of titans) {
    if (t.phase === 'gone') continue;
    const k = t.deck.kind;
    t.waypointT -= dt;
    const toWp = Math.hypot(t.wx - t.x, t.wz - t.z);
    if (toWp < 18 || t.waypointT <= 0) {
      if (k.king) {
        const a = R() * Math.PI * 2;
        t.wx = Math.sin(a) * 30;
        t.wz = Math.cos(a) * 30;
      } else {
        // Usually somewhere in the ring, sometimes right next to another Titan (so players can jump across).
        const other = titans[Math.floor(R() * titans.length)];
        if (R() < 0.35 && other !== t && other.phase !== 'gone') {
          t.wx = other.x + (R() - 0.5) * 30;
          t.wz = other.z + (R() - 0.5) * 30;
        } else {
          const a = R() * Math.PI * 2;
          const rad = spread * (0.45 + R() * 0.55);
          t.wx = Math.sin(a) * rad;
          t.wz = Math.cos(a) * rad;
        }
      }
      t.waypointT = 35 + R() * 25;
    }
    let want = Math.atan2(t.wx - t.x, t.wz - t.z);
    let turn = t.turn;
    let speed = k.speed;
    const d = t.drive;
    if (d && t.phase !== 'dive') {
      // A player at the wheel: head where they push, fast; ease off when they let go.
      const push = Math.min(1, Math.hypot(d.x, d.z));
      if (push > 0.15) {
        want = Math.atan2(d.x, d.z);
        speed = Math.min(DRIVE_MAX, k.speed * (1.3 + DRIVE_BOOST * push));
      } else {
        want = t.yaw;
        speed = k.speed * 0.5;
      }
      turn = t.turn * 3.2;
    } else {
      // Steer away from Titans that are too close.
      for (const o of titans) {
        if (o === t || o.phase === 'gone') continue;
        const dd = Math.hypot(o.x - t.x, o.z - t.z);
        const min = titanRadius(t) + titanRadius(o) + 4;
        if (dd < min + 14) {
          const away = Math.atan2(t.x - o.x, t.z - o.z);
          const k2 = Math.min(1, (min + 14 - dd) / 14);
          want = want + wrapAngle(away - want) * k2 * 0.8;
        }
      }
    }
    if (t.phase === 'dive') speed = k.speed * 0.4;
    t.sp += (speed - t.sp) * Math.min(1, dt * 0.9);
    const diff = wrapAngle(want - t.yaw);
    t.yaw = wrapAngle(t.yaw + Math.max(-turn * dt, Math.min(turn * dt, diff)));
    const sp = t.sp;
    t.vx = Math.sin(t.yaw) * sp;
    t.vz = Math.cos(t.yaw) * sp;
    t.x += t.vx * dt;
    t.z += t.vz * dt;
    // Hard push apart if they still overlap, and stay in the sea.
    for (const o of titans) {
      if (o === t || o.phase === 'gone') continue;
      const dx = t.x - o.x;
      const dz = t.z - o.z;
      const d = Math.hypot(dx, dz) || 1;
      const min = titanRadius(t) + titanRadius(o) - 6;
      if (d < min) {
        t.x += (dx / d) * (min - d) * 0.5;
        t.z += (dz / d) * (min - d) * 0.5;
      }
    }
    const r = Math.hypot(t.x, t.z);
    const maxR = SEA_R - t.deck.reach - 20;
    if (r > maxR) {
      t.x *= maxR / r;
      t.z *= maxR / r;
    }
  }
}
