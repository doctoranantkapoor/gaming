/**
 * A real-looking soldier: a proper human body (hips, spine, chest, neck, head, arms with elbows and
 * hands, legs with knees and boots) wearing camo, a plate vest with pouches, a backpack, a helmet or
 * cap, goggles or a mask. It is one skinned mesh with a skeleton, so it costs only a few draw calls.
 * The arms reach for the gun with two-bone IK, the legs walk and run, and there are poses for
 * jumping, sky-diving, the parachute, swimming, healing, falling when knocked out and celebrating.
 *
 * It faces +Z; its right side is -X.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Avatar } from '../game/avatar';
import { normalTex } from './assets';
import type { GunModel, Hold } from './guns';

/* ---------------- looks ---------------- */

type Camo = { name: string; base: string; spots: string[]; kind: 'blobs' | 'digital' | 'stripes' | 'plain' };
const CAMOS: Camo[] = [
  { name: 'woodland', base: '#4b5a36', spots: ['#2f3a22', '#6b6a43', '#1e221a'], kind: 'blobs' },
  { name: 'desert', base: '#b59f74', spots: ['#8c7652', '#d2bf94', '#6e5b3f'], kind: 'blobs' },
  { name: 'urban', base: '#6d7277', spots: ['#41454a', '#9aa0a5', '#2b2e31'], kind: 'digital' },
  { name: 'jungle', base: '#3d5233', spots: ['#25331f', '#5f7a45', '#14190f'], kind: 'stripes' },
  { name: 'grey', base: '#8a8f86', spots: ['#5d6259', '#a7ab9f', '#3f433c'], kind: 'digital' },
  { name: 'night', base: '#2a2f3a', spots: ['#1b1f27', '#3b4252', '#11141a'], kind: 'digital' },
  { name: 'olive', base: '#55603f', spots: [], kind: 'plain' },
  { name: 'black', base: '#24262a', spots: [], kind: 'plain' },
  { name: 'tiger', base: '#6f6a3e', spots: ['#2b2a1c', '#4b4a2a'], kind: 'stripes' },
  { name: 'sand', base: '#9c8a64', spots: ['#7a6a4a', '#b8a67e', '#5b4d34'], kind: 'digital' },
  { name: 'navy', base: '#2c3a55', spots: ['#1c2740', '#3e5075', '#121a2b'], kind: 'digital' },
];
const GEAR = ['#3b3f2c', '#5b5237', '#2a2c2e', '#4a4f55', '#6b5a3e', '#26302a'];
type Head = 'helmet' | 'cap' | 'beanie' | 'boonie';

export interface Look {
  camo: number;
  gear: string;
  head: Head;
  mask: boolean;
  goggles: boolean;
  skin: string;
  hair: string;
  long: boolean;
  backpack: boolean;
}

const SKINS = ['#e9bd98', '#d9a47c', '#c48a62', '#a86f4a', '#8a5638', '#6b4129'];
/** The nearest natural skin tone to an avatar's skin colour. */
function realSkin(c?: string) {
  if (!c) return SKINS[2];
  const a = new THREE.Color(c);
  let best = SKINS[2];
  let bd = 9;
  for (const s of SKINS) {
    const b = new THREE.Color(s);
    const d = Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Turn a player's avatar into soldier clothes (the same avatar always gives the same soldier). */
export function lookFor(a: Avatar): Look {
  const h = hashStr(`${a.body}|${a.pants ?? ''}|${a.hat}|${a.hatColor}|${a.hair ?? ''}`);
  const heads: Head[] = ['helmet', 'helmet', 'cap', 'beanie', 'helmet', 'helmet'];
  const head = a.hat === 'cap' ? 'cap' : heads[h % heads.length];
  return {
    camo: (h >>> 3) % CAMOS.length,
    gear: GEAR[(h >>> 7) % GEAR.length],
    head,
    mask: ((h >>> 11) & 3) === 0,
    goggles: head === 'helmet' && ((h >>> 13) & 1) === 1,
    skin: realSkin(a.skin),
    // Real hair colours only (no blue or pink soldiers).
    hair: ['#1b1b1b', '#2b1d14', '#4a2f1d', '#3a2a1a', '#8a5a2b', '#1b1b1b'][h % 6],
    long: a.figure === 'girl' || a.hair === 'long' || a.hair === 'ponytail',
    backpack: ((h >>> 15) & 3) !== 0,
  };
}

const camoTex = new Map<number, THREE.CanvasTexture>();
function camoTexture(i: number) {
  let t = camoTex.get(i);
  if (t) return t;
  const c = CAMOS[i];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d')!;
  g.fillStyle = c.base;
  g.fillRect(0, 0, 256, 256);
  let s = i * 7919 + 13;
  const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // Draw each shape wrapped around the edges so the picture tiles without seams.
  const wrap = (f: (dx: number, dy: number) => void) => {
    for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) f(dx, dy);
  };
  if (c.kind === 'blobs')
    for (const col of c.spots)
      for (let k = 0; k < 14; k++) {
        const x = R() * 256;
        const y = R() * 256;
        const rx = 10 + R() * 26;
        const ry = 6 + R() * 16;
        const a = R() * Math.PI;
        g.fillStyle = col;
        wrap((dx, dy) => {
          g.beginPath();
          g.ellipse(x + dx, y + dy, rx, ry, a, 0, Math.PI * 2);
          g.fill();
        });
      }
  else if (c.kind === 'digital')
    for (const col of c.spots)
      for (let k = 0; k < 70; k++) {
        const x = Math.floor(R() * 32) * 8;
        const y = Math.floor(R() * 32) * 8;
        g.fillStyle = col;
        wrap((dx, dy) => g.fillRect(x + dx, y + dy, 8 * (1 + Math.floor(R() * 3)), 8 * (1 + Math.floor(R() * 2))));
      }
  else if (c.kind === 'stripes')
    for (const col of c.spots)
      for (let k = 0; k < 9; k++) {
        const y = R() * 256;
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin(x / 30 + k) * 10 + (R() - 0.5) * 8);
        for (let x = 256; x >= 0; x -= 16) g.lineTo(x, y + 9 + Math.sin(x / 26 + k) * 8);
        g.fill();
      }
  // A little dirt and fabric noise so it does not look printed.
  const img = g.getImageData(0, 0, 256, 256);
  for (let p = 0; p < img.data.length; p += 4) {
    const n = (R() - 0.5) * 18;
    img.data[p] += n;
    img.data[p + 1] += n;
    img.data[p + 2] += n;
  }
  g.putImageData(img, 0, 0);
  t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  camoTex.set(i, t);
  return t;
}

/* ---------------- the skeleton ---------------- */

const B = {
  root: 0,
  hips: 1,
  spine: 2,
  chest: 3,
  neck: 4,
  head: 5,
  shL: 6,
  armL: 7,
  foreL: 8,
  handL: 9,
  shR: 10,
  armR: 11,
  foreR: 12,
  handR: 13,
  thighL: 14,
  shinL: 15,
  footL: 16,
  thighR: 17,
  shinR: 18,
  footR: 19,
} as const;
type BoneId = (typeof B)[keyof typeof B];

/** [parent, x, y, z] relative to the parent, standing straight. */
const SKELETON: [number, number, number, number][] = [
  [-1, 0, 0, 0],
  [0, 0, 0.98, 0],
  [1, 0, 0.12, 0],
  [2, 0, 0.2, 0],
  [3, 0, 0.24, 0],
  [4, 0, 0.065, 0.01],
  [3, 0.07, 0.17, -0.01],
  [6, 0.115, 0, 0],
  [7, 0, -0.29, 0],
  [8, 0, -0.26, 0],
  [3, -0.07, 0.17, -0.01],
  [10, -0.115, 0, 0],
  [11, 0, -0.29, 0],
  [12, 0, -0.26, 0],
  [1, 0.1, -0.05, 0],
  [14, 0, -0.44, 0],
  [15, 0, -0.43, 0],
  [1, -0.1, -0.05, 0],
  [17, 0, -0.44, 0],
  [18, 0, -0.43, 0],
];
const ARM_A = 0.29;
const ARM_B = 0.26;
/** The body is built 1.88 m tall; shrink it to the 1.8 m the match uses. */
const SCALE = 0.95;

/** Where each bone is when standing straight (model space). */
const REST: THREE.Vector3[] = [];
for (const [par, x, y, z] of SKELETON) REST.push(new THREE.Vector3(x, y, z).add(par >= 0 ? REST[par] : new THREE.Vector3()));

/* ---------------- the body mesh ---------------- */

type Slot = 0 | 1 | 2 | 3; // fabric, gear (vertex colours), skin, lens

class Body {
  private parts: THREE.BufferGeometry[][] = [[], [], [], []];
  add(slot: Slot, g: THREE.BufferGeometry, bone: BoneId, color = '#ffffff', at?: THREE.Vector3, rot?: THREE.Euler, scale?: THREE.Vector3) {
    if (scale) g.scale(scale.x, scale.y, scale.z);
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot));
    if (at) g.translate(at.x, at.y, at.z);
    let geo = g.index ? g.toNonIndexed() : g;
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo = new THREE.BufferGeometry().copy(geo);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    const n = geo.attributes.position.count;
    const c = new THREE.Color(color);
    const col = new Float32Array(n * 3);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      col.set([c.r, c.g, c.b], i * 3);
      si[i * 4] = bone;
      sw[i * 4] = 1;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    this.parts[slot].push(geo);
  }
  /** A rounded, tapered limb from a to b. */
  limb(slot: Slot, bone: BoneId, a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number, color = '#ffffff', squash = 1) {
    const len = a.distanceTo(b);
    const prof: THREE.Vector2[] = [];
    const N = 5;
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * (Math.PI / 2);
      prof.push(new THREE.Vector2(Math.sin(t) * r2, len + Math.cos(t) * r2 * 0.9));
    }
    for (let i = N; i >= 0; i--) {
      const t = (i / N) * (Math.PI / 2);
      prof.push(new THREE.Vector2(Math.sin(t) * r1, -Math.cos(t) * r1 * 0.9));
    }
    prof.reverse();
    const g = new THREE.LatheGeometry(prof, 10);
    g.scale(1, 1, squash);
    const dir = b.clone().sub(a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.applyQuaternion(q);
    g.translate(a.x, a.y, a.z);
    this.add(slot, g, bone, color);
  }
  box(slot: Slot, bone: BoneId, w: number, h: number, d: number, at: THREE.Vector3, color = '#ffffff', r = 0.012, rot?: THREE.Euler) {
    this.add(slot, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)), bone, color, at, rot);
  }
  build(): THREE.BufferGeometry {
    const per = this.parts.map((list) => (list.length ? mergeGeometries(list) : null));
    const used = per.map((g, i) => ({ g, i })).filter((x) => x.g) as { g: THREE.BufferGeometry; i: number }[];
    const all = mergeGeometries(
      used.map((x) => x.g),
      true,
    );
    // Groups follow the order of `used`; point each at its material slot.
    all.groups.forEach((gr, k) => (gr.materialIndex = used[k].i));
    all.computeBoundingSphere();
    return all;
  }
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function buildBody(L: Look): THREE.BufferGeometry {
  const b = new Body();
  const gear = L.gear;
  const dark = '#1c1d1f';
  const P = REST;
  // Legs: thighs, shins, knee pads, boots.
  for (const s of [1, -1]) {
    const th = s > 0 ? B.thighL : B.thighR;
    const sh = s > 0 ? B.shinL : B.shinR;
    const ft = s > 0 ? B.footL : B.footR;
    b.limb(0, th, P[th].clone().add(v(0, 0.02, 0)), P[sh], 0.105, 0.072, '#ffffff', 0.95);
    b.limb(0, sh, P[sh], P[ft].clone().add(v(0, 0.06, 0)), 0.07, 0.058, '#ffffff', 0.95);
    // Trouser cuff tucked into the boot.
    b.add(1, new THREE.CylinderGeometry(0.066, 0.06, 0.07, 10), sh, '#2b2621', P[ft].clone().add(v(0, 0.1, 0.0)));
    // Cargo pocket and knee pad.
    b.box(1, th, 0.035, 0.13, 0.11, P[th].clone().add(v(s * 0.1, -0.22, 0.0)), gear, 0.012);
    b.box(1, sh, 0.11, 0.12, 0.06, P[sh].clone().add(v(0, -0.03, 0.065)), dark, 0.025);
    // Boot with a sole.
    b.box(1, ft, 0.115, 0.13, 0.27, P[ft].clone().add(v(0, 0.005, 0.05)), '#2b2621', 0.035);
    b.box(1, ft, 0.12, 0.03, 0.285, P[ft].clone().add(v(0, -0.055, 0.055)), '#141414', 0.01);
  }
  // Hips, belt, holster.
  b.add(0, new THREE.SphereGeometry(0.165, 14, 10), B.hips, '#ffffff', P[B.hips].clone().add(v(0, 0.0, 0)), undefined, v(1.1, 0.85, 0.8));
  b.add(1, new THREE.TorusGeometry(0.17, 0.026, 6, 20), B.hips, dark, P[B.hips].clone().add(v(0, 0.08, 0)), new THREE.Euler(Math.PI / 2, 0, 0), v(1.05, 0.8, 1));
  b.box(1, B.hips, 0.055, 0.14, 0.1, P[B.hips].clone().add(v(-0.2, -0.06, 0.02)), dark, 0.014);
  for (const x of [-0.08, 0.08]) b.box(1, B.hips, 0.06, 0.07, 0.04, P[B.hips].clone().add(v(x, 0.06, 0.15)), gear, 0.01);
  // Torso: a shaped body under a plate vest with pouches.
  const torso = new THREE.LatheGeometry(
    [v(0.0, 0, 0), v(0.15, 0.0, 0), v(0.165, 0.1, 0), v(0.175, 0.2, 0), v(0.2, 0.32, 0), v(0.21, 0.4, 0), v(0.17, 0.46, 0), v(0.07, 0.5, 0), v(0, 0.5, 0)].map((p) => new THREE.Vector2(p.x, p.y)),
    14,
  );
  b.add(0, torso, B.spine, '#ffffff', P[B.spine].clone().add(v(0, -0.06, 0)), undefined, v(1, 1, 0.72));
  b.box(1, B.chest, 0.4, 0.33, 0.3, P[B.chest].clone().add(v(0, 0.05, 0.005)), gear, 0.06);
  b.box(1, B.chest, 0.3, 0.22, 0.035, P[B.chest].clone().add(v(0, 0.07, 0.155)), gear, 0.014);
  for (const x of [-0.095, 0, 0.095]) b.box(1, B.chest, 0.08, 0.11, 0.05, P[B.chest].clone().add(v(x, -0.02, 0.18)), gear, 0.012);
  b.box(1, B.chest, 0.06, 0.07, 0.045, P[B.chest].clone().add(v(0.11, 0.14, 0.18)), '#3a3d40', 0.01);
  b.box(1, B.chest, 0.05, 0.08, 0.03, P[B.chest].clone().add(v(-0.12, 0.13, 0.175)), '#2c2e30', 0.01);
  // Shoulder straps and collar.
  for (const s of [1, -1]) b.box(1, B.chest, 0.08, 0.04, 0.31, P[B.chest].clone().add(v(s * 0.12, 0.215, 0)), gear, 0.014);
  b.add(1, new THREE.TorusGeometry(0.075, 0.025, 6, 16), B.chest, gear, P[B.chest].clone().add(v(0, 0.23, 0.0)), new THREE.Euler(Math.PI / 2, 0, 0));
  if (L.backpack) {
    b.box(1, B.chest, 0.3, 0.38, 0.16, P[B.chest].clone().add(v(0, 0.03, -0.2)), gear, 0.04);
    b.box(1, B.chest, 0.24, 0.12, 0.05, P[B.chest].clone().add(v(0, -0.06, -0.29)), '#2f3134', 0.02);
    b.add(1, new THREE.CylinderGeometry(0.06, 0.06, 0.32, 10), B.chest, '#6b6145', P[B.chest].clone().add(v(0, 0.25, -0.2)), new THREE.Euler(0, 0, Math.PI / 2));
  }
  // Arms with sleeves, elbow pads and gloves.
  for (const s of [1, -1]) {
    const sh = s > 0 ? B.shL : B.shR;
    const ua = s > 0 ? B.armL : B.armR;
    const fa = s > 0 ? B.foreL : B.foreR;
    const hd = s > 0 ? B.handL : B.handR;
    b.add(0, new THREE.SphereGeometry(0.09, 10, 8), sh, '#ffffff', P[ua].clone().add(v(-s * 0.01, -0.005, 0)));
    b.limb(0, ua, P[ua], P[fa], 0.075, 0.058);
    b.limb(0, fa, P[fa], P[hd], 0.058, 0.045);
    // Rolled sleeve edge, elbow pad, glove cuff.
    b.add(1, new THREE.CylinderGeometry(0.062, 0.062, 0.035, 10), ua, gear, P[ua].clone().add(v(0, -0.08, 0)));
    b.box(1, fa, 0.085, 0.08, 0.095, P[fa].clone().add(v(0, -0.02, -0.012)), dark, 0.025);
    b.add(1, new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10), fa, dark, P[hd].clone().add(v(0, 0.02, 0)));
    b.box(1, hd, 0.08, 0.1, 0.045, P[hd].clone().add(v(0, -0.045, 0.0)), dark, 0.018);
    b.box(1, hd, 0.032, 0.055, 0.032, P[hd].clone().add(v(s * 0.032, -0.025, 0.03)), dark, 0.012);
  }
  // Neck and head.
  b.limb(2, B.neck, P[B.neck], P[B.head].clone().add(v(0, 0.03, 0)), 0.064, 0.058);
  const head = P[B.head].clone().add(v(0, 0.1, 0.012));
  b.add(2, new THREE.SphereGeometry(0.104, 18, 14), B.head, '#ffffff', head, undefined, v(0.93, 1.1, 1.03));
  // Jaw and chin.
  b.add(2, new THREE.SphereGeometry(0.07, 12, 8), B.head, '#ffffff', head.clone().add(v(0, -0.055, 0.03)), undefined, v(1.05, 0.8, 1));
  // Face: nose, brows, eyes.
  b.add(2, new THREE.ConeGeometry(0.018, 0.045, 6), B.head, '#ffffff', head.clone().add(v(0, -0.005, 0.105)), new THREE.Euler(Math.PI / 2 + 0.3, 0, 0));
  for (const s of [1, -1]) {
    b.add(1, new THREE.SphereGeometry(0.012, 8, 6), B.head, '#151515', head.clone().add(v(s * 0.036, 0.022, 0.092)));
    b.box(1, B.head, 0.035, 0.008, 0.012, head.clone().add(v(s * 0.036, 0.045, 0.098)), L.hair, 0.003);
    b.add(2, new THREE.SphereGeometry(0.022, 8, 6), B.head, '#ffffff', head.clone().add(v(s * 0.098, 0.0, -0.005)), undefined, v(0.5, 1, 0.8));
  }
  if (L.mask) {
    // A cloth mask over the mouth and nose.
    b.add(1, new THREE.SphereGeometry(0.104, 16, 8, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48), B.head, '#2a2b2d', head.clone().add(v(0, 0.012, 0.004)), undefined, v(1.0, 1.15, 1.1));
  }
  // Hair at the back (a ponytail for long hair).
  b.add(1, new THREE.SphereGeometry(0.104, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), B.head, L.hair, head.clone().add(v(0, 0.012, -0.012)), undefined, v(0.98, 1.1, 1.05));
  if (L.long) b.limb(1, B.head, head.clone().add(v(0, 0.02, -0.1)), head.clone().add(v(0, -0.17, -0.15)), 0.035, 0.02, L.hair);
  // Headgear.
  const hg = '#ffffff';
  if (L.head === 'helmet') {
    b.add(1, new THREE.SphereGeometry(0.135, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), B.head, gear, head.clone().add(v(0, 0.02, -0.005)), undefined, v(1, 0.95, 1.08));
    b.add(1, new THREE.TorusGeometry(0.132, 0.012, 6, 24), B.head, gear, head.clone().add(v(0, 0.0, -0.005)), new THREE.Euler(Math.PI / 2 - 0.12, 0, 0), v(1, 1.08, 1));
    b.box(1, B.head, 0.05, 0.035, 0.03, head.clone().add(v(0, 0.08, 0.125)), '#2d2f31', 0.008);
    for (const s of [1, -1]) b.box(1, B.head, 0.015, 0.03, 0.1, head.clone().add(v(s * 0.135, 0.02, 0)), '#2d2f31', 0.005);
    if (L.goggles) {
      b.add(3, new RoundedBoxGeometry(0.17, 0.05, 0.05, 2, 0.02), B.head, '#ffffff', head.clone().add(v(0, 0.065, 0.11)), new THREE.Euler(-0.3, 0, 0));
      b.add(1, new THREE.TorusGeometry(0.128, 0.008, 4, 24), B.head, '#1a1a1a', head.clone().add(v(0, 0.06, 0.0)), new THREE.Euler(Math.PI / 2 - 0.2, 0, 0), v(1, 1.1, 1));
    }
  } else if (L.head === 'cap') {
    b.add(1, new THREE.SphereGeometry(0.112, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), B.head, gear, head.clone().add(v(0, 0.03, -0.005)), undefined, v(1, 0.85, 1.05));
    b.box(1, B.head, 0.17, 0.012, 0.1, head.clone().add(v(0, 0.035, 0.14)), gear, 0.005, new THREE.Euler(0.12, 0, 0));
    b.add(3, new RoundedBoxGeometry(0.15, 0.03, 0.02, 2, 0.008), B.head, hg, head.clone().add(v(0, 0.02, 0.106)));
  } else if (L.head === 'beanie') {
    b.add(1, new THREE.SphereGeometry(0.11, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), B.head, '#2e3133', head.clone().add(v(0, 0.035, -0.005)), undefined, v(1, 1.08, 1.05));
    b.add(1, new THREE.TorusGeometry(0.104, 0.016, 6, 20), B.head, '#2e3133', head.clone().add(v(0, 0.02, -0.005)), new THREE.Euler(Math.PI / 2 - 0.1, 0, 0), v(1, 1.1, 1));
  } else {
    b.add(1, new THREE.SphereGeometry(0.11, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), B.head, gear, head.clone().add(v(0, 0.03, -0.005)), undefined, v(1, 0.85, 1.05));
    b.add(1, new THREE.CylinderGeometry(0.19, 0.2, 0.012, 20), B.head, gear, head.clone().add(v(0, 0.035, 0)));
  }
  return b.build();
}

const bodies = new Map<string, THREE.BufferGeometry>();
const matSets = new Map<string, THREE.Material[]>();

function materialsFor(L: Look): THREE.Material[] {
  const key = `${L.camo}|${L.skin}`;
  let m = matSets.get(key);
  if (!m) {
    const weave = normalTex('fabric', 10);
    m = [
      new THREE.MeshStandardMaterial({ map: camoTexture(L.camo), normalMap: weave, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92, metalness: 0 }),
      new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: weave, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.78, metalness: 0.05 }),
      new THREE.MeshStandardMaterial({ color: L.skin, roughness: 0.58, metalness: 0 }),
      new THREE.MeshStandardMaterial({ color: 0x0d1117, roughness: 0.08, metalness: 0.7, emissive: 0x1a2b3a, emissiveIntensity: 0.25 }),
    ];
    matSets.set(key, m);
  }
  return m;
}

/* ---------------- one soldier on screen ---------------- */

export type SoldierMode = 'walk' | 'air' | 'swim' | 'glide' | 'drop' | 'fly' | 'dead' | 'win';

export interface SoldierPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  mode: SoldierMode;
  /** 0..1 how much the gun is up at the eyes (aiming / shooting). */
  aim: number;
  /** Seconds since the last shot (for recoil). */
  shotT: number;
  reload: boolean;
  using: boolean;
  /** Seconds since knocked out (mode 'dead'). */
  deadT: number;
  /** Driving a Titan: where the two hands hold the wheel (world). The gun is put away unless aiming. */
  grips?: [THREE.Vector3, THREE.Vector3] | null;
}

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0);

export class SoldierView {
  readonly group = new THREE.Group();
  private mesh: THREE.SkinnedMesh;
  private bones: THREE.Bone[] = [];
  /** Holds the gun: it sits at the shoulders and turns with your aim. */
  private gunMount = new THREE.Group();
  private gunTilt = new THREE.Group();
  private gun: GunModel | null = null;
  private chute: THREE.Group;
  private phase = 0;
  private hurtT = 0;
  private lean = 0;
  readonly muzzle = new THREE.Object3D();

  constructor(readonly look: Look, chuteColor: string) {
    const key = JSON.stringify(look);
    let geo = bodies.get(key);
    if (!geo) {
      geo = buildBody(look);
      bodies.set(key, geo);
    }
    const bones = SKELETON.map(([, x, y, z]) => {
      const bn = new THREE.Bone();
      bn.position.set(x, y, z);
      return bn;
    });
    SKELETON.forEach(([par], i) => {
      if (par >= 0) bones[par].add(bones[i]);
    });
    this.bones = bones;
    this.mesh = new THREE.SkinnedMesh(geo, materialsFor(look));
    this.mesh.add(bones[0]);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(bones));
    this.mesh.frustumCulled = false;
    this.mesh.scale.setScalar(SCALE);
    this.mesh.castShadow = true;
    this.group.add(this.mesh);
    this.gunMount.add(this.gunTilt);
    this.group.add(this.gunMount);
    this.chute = makeChute(chuteColor);
    this.chute.visible = false;
    this.group.add(this.chute);
  }

  setGun(g: GunModel | null) {
    if (this.gun) this.gunTilt.remove(this.gun.obj);
    this.gun = g;
    if (g) {
      this.gunTilt.add(g.obj);
      g.obj.add(this.muzzle);
      this.muzzle.position.copy(g.muzzle);
    }
  }

  setShadow(on: boolean) {
    this.mesh.castShadow = on;
  }

  hurt() {
    this.hurtT = 0.18;
  }

  /** Where the gun's barrel ends, in the world (for muzzle flashes). */
  muzzleWorld(out: THREE.Vector3) {
    return this.muzzle.getWorldPosition(out);
  }

  private rot(b: BoneId, x: number, y = 0, z = 0) {
    this.bones[b].rotation.set(x, y, z);
  }

  update(p: SoldierPose, dt: number, time: number) {
    const bn = this.bones;
    const g = this.group;
    g.position.set(p.x, p.y, p.z);
    g.rotation.set(0, p.yaw, 0);
    for (const b of bn) b.rotation.set(0, 0, 0);
    bn[B.root].position.set(0, 0, 0);
    bn[B.hips].position.set(0, 0.98, 0);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.chute.visible = p.mode === 'glide';
    let holdGun = p.mode === 'walk' || p.mode === 'air' || p.mode === 'win';
    if (p.using) holdGun = false;
    const driving = !!p.grips && p.aim < 0.5 && p.mode === 'walk';
    if (driving) holdGun = false;

    // Movement relative to where you face.
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    const fwd = p.vx * s + p.vz * c;
    const side = p.vx * c - p.vz * s;
    const speed = Math.hypot(p.vx, p.vz);
    const sprint = speed > 9 && p.aim < 0.3;

    switch (p.mode) {
      case 'walk':
      case 'win': {
        if (speed > 0.4) {
          this.phase += dt * (4.2 + speed * 0.95);
          const k = Math.min(1, speed / 6.6);
          const sw = Math.sin(this.phase);
          const dirF = fwd >= -0.3 ? 1 : -1;
          const fr = Math.abs(fwd) / (speed || 1);
          const sr = side / (speed || 1);
          const amp = (sprint ? 0.85 : 0.6) * k;
          for (const [th, sh, ft, ph] of [
            [B.thighL, B.shinL, B.footL, 0],
            [B.thighR, B.shinR, B.footR, Math.PI],
          ] as const) {
            const w = Math.sin(this.phase + ph);
            const lift = Math.max(0, Math.sin(this.phase + ph + Math.PI / 2));
            this.rot(th, -w * amp * fr * dirF, 0, w * amp * 0.5 * sr * -1);
            this.rot(sh, lift * (sprint ? 1.3 : 0.9) * k);
            this.rot(ft, -lift * 0.3 * k + w * 0.15 * k);
          }
          bn[B.hips].position.y = 0.98 - Math.abs(sw) * 0.035 * k - (sprint ? 0.03 : 0);
          this.lean += ((sprint ? 0.28 : 0.08 * Math.sign(fwd)) - this.lean) * Math.min(1, dt * 8);
          bn[B.hips].rotation.y = Math.sin(this.phase) * 0.12 * k;
        } else {
          this.lean += (0 - this.lean) * Math.min(1, dt * 8);
          // Standing ready: feet apart, knees soft, breathing.
          const br = Math.sin(time * 1.7) * 0.012;
          this.rot(B.thighL, -0.05, 0, 0.06);
          this.rot(B.thighR, 0.12, 0, -0.06);
          this.rot(B.shinL, 0.12);
          this.rot(B.shinR, 0.08);
          bn[B.hips].position.y = 0.96 + br * 0.4;
          bn[B.hips].rotation.y = -0.35;
          this.rot(B.spine, br, 0.15);
        }
        if (p.mode === 'win') {
          bn[B.hips].position.y += Math.abs(Math.sin(time * 6)) * 0.06;
        }
        break;
      }
      case 'air': {
        this.rot(B.thighL, -0.7);
        this.rot(B.thighR, -0.2);
        this.rot(B.shinL, 1.2);
        this.rot(B.shinR, 0.6);
        break;
      }
      case 'drop':
      case 'fly': {
        // Sky-diving: belly down, arms and legs spread.
        bn[B.root].rotation.x = p.mode === 'fly' ? 1.35 : 1.2;
        bn[B.root].position.y = 0.9;
        bn[B.root].position.z = -0.5;
        const fl = Math.sin(time * 9) * 0.05;
        if (p.mode === 'fly') {
          this.rot(B.shL, 0, 0, 0);
          this.rot(B.armL, -(Math.PI - 0.2), 0, 0.15);
          this.rot(B.armR, -(Math.PI - 0.2), 0, -0.15);
          this.rot(B.thighL, 0.1);
          this.rot(B.thighR, 0.1);
        } else {
          this.rot(B.armL, 0.3, 0, 1.9 + fl);
          this.rot(B.armR, 0.3, 0, -1.9 - fl);
          this.rot(B.foreL, 0, 0, 0.5);
          this.rot(B.foreR, 0, 0, -0.5);
          this.rot(B.thighL, 0.25, 0, 0.35);
          this.rot(B.thighR, 0.25, 0, -0.35);
          this.rot(B.shinL, 0.9 + fl);
          this.rot(B.shinR, 0.9 - fl);
        }
        this.rot(B.neck, -0.9);
        break;
      }
      case 'glide': {
        // Hanging under the parachute, hands up on the steering lines.
        const sway = Math.sin(time * 1.6) * 0.06;
        this.rot(B.armL, -(Math.PI - 0.5), 0, 0.35);
        this.rot(B.armR, -(Math.PI - 0.5), 0, -0.35);
        this.rot(B.foreL, -0.4);
        this.rot(B.foreR, -0.4);
        this.rot(B.thighL, -0.35 + sway);
        this.rot(B.thighR, -0.25 - sway);
        this.rot(B.shinL, 0.5);
        this.rot(B.shinR, 0.4);
        this.chute.rotation.z = sway * 0.6;
        break;
      }
      case 'swim': {
        bn[B.root].rotation.x = 0.85;
        bn[B.root].position.y = 0.55;
        const st = time * 3.2;
        this.rot(B.armL, -Math.PI * 0.5 + Math.sin(st) * 1.1, 0, 0.3);
        this.rot(B.armR, -Math.PI * 0.5 + Math.sin(st + Math.PI) * 1.1, 0, -0.3);
        this.rot(B.thighL, Math.sin(st * 1.5) * 0.35);
        this.rot(B.thighR, Math.sin(st * 1.5 + Math.PI) * 0.35);
        this.rot(B.shinL, 0.3);
        this.rot(B.shinR, 0.3);
        this.rot(B.neck, -0.7);
        break;
      }
      case 'dead': {
        // Knocked out: fall backwards to the ground.
        const k = Math.min(1, p.deadT / 0.55);
        const e = k * k * (3 - 2 * k);
        bn[B.root].rotation.x = -e * 1.5;
        bn[B.root].position.y = e * 0.12;
        bn[B.root].position.z = -e * 0.1;
        this.rot(B.thighL, -e * 0.5, 0, e * 0.2);
        this.rot(B.thighR, -e * 0.2, 0, -e * 0.25);
        this.rot(B.shinL, e * 0.6);
        this.rot(B.armL, e * 0.4, 0, e * 1.1);
        this.rot(B.armR, e * 0.2, 0, -e * 1.3);
        this.rot(B.neck, -e * 0.3, e * 0.4);
        holdGun = false;
        break;
      }
    }

    // Upper body: lean, follow the aim up and down, flinch when hit.
    const flinch = this.hurtT > 0 ? Math.sin((this.hurtT / 0.18) * Math.PI) * 0.18 : 0;
    if (p.mode === 'walk' || p.mode === 'air' || p.mode === 'win') {
      const pitch = Math.max(-1.1, Math.min(1.1, p.pitch));
      bn[B.spine].rotation.x += this.lean - pitch * 0.25 - flinch;
      bn[B.chest].rotation.x += -pitch * 0.3;
      bn[B.neck].rotation.x += -pitch * 0.35;
      if (speed > 0.4) bn[B.spine].rotation.y -= bn[B.hips].rotation.y;
    }
    if (p.using) {
      // Healing: crouch a little, hands together at the chest.
      bn[B.hips].position.y -= 0.12;
      this.rot(B.thighL, -0.6);
      this.rot(B.thighR, -0.2);
      this.rot(B.shinL, 1.0);
      this.rot(B.shinR, 0.7);
      this.rot(B.armL, -0.9, 0, -0.4);
      this.rot(B.armR, -0.9, 0, 0.4);
      this.rot(B.foreL, -1.4);
      this.rot(B.foreR, -1.4);
      bn[B.neck].rotation.x = 0.5;
    }

    // The gun: at the right shoulder, pointing where you aim; arms reach for it.
    this.gunMount.visible = !!this.gun && holdGun;
    if (this.gun && holdGun) {
      g.updateMatrixWorld(true);
      const hold: Hold = this.gun.hold;
      const aimK = sprint ? 0 : Math.max(p.aim, 0.75);
      const pitch = Math.max(-1.1, Math.min(1.1, p.pitch));
      // Base the mount on the chest so it follows the body.
      const chest = bn[B.chest];
      chest.getWorldPosition(tmpV);
      g.worldToLocal(tmpV);
      const mount = this.gunMount;
      if (hold === 'pistol') mount.position.set(tmpV.x - 0.05, tmpV.y + 0.1, tmpV.z + 0.05);
      else if (hold === 'launcher') mount.position.set(tmpV.x - 0.15, tmpV.y + 0.12, tmpV.z + 0.0);
      else mount.position.set(tmpV.x - 0.11, tmpV.y + 0.1, tmpV.z + 0.02);
      // Low-ready when sprinting; up at the eye when aiming.
      const low = 1 - aimK;
      mount.rotation.set(-pitch * (0.4 + aimK * 0.6) + low * 0.75, low * 0.3, low * 0.3, 'YXZ');
      const kick = p.shotT < 0.12 ? (1 - p.shotT / 0.12) : 0;
      const reach = hold === 'pistol' ? 0.4 : hold === 'launcher' ? 0.12 : 0.3;
      this.gunTilt.position.set(0, 0, reach - kick * 0.05);
      this.gunTilt.rotation.set(-kick * 0.12 + (p.reload ? 0.5 : 0), 0, p.reload ? -0.5 : 0);
      g.updateMatrixWorld(true);
      // Right hand to the grip, left hand to the front (or to the magazine while reloading).
      const gunObj = this.gun.obj;
      const grip = gunObj.localToWorld(tmpV.set(0, 0, 0));
      this.reach(B.shR, B.armR, B.foreR, B.handR, grip, -1);
      const foreLocal = p.reload ? tmpV2.set(0.02, -0.08, 0.14) : tmpV2.copy(this.gun.fore);
      const fore = gunObj.localToWorld(foreLocal);
      this.reach(B.shL, B.armL, B.foreL, B.handL, fore, 1);
    } else if (driving && p.grips) {
      // Both hands on the Titan's wheel.
      g.updateMatrixWorld(true);
      this.reach(B.shR, B.armR, B.foreR, B.handR, tmpV.copy(p.grips[1]), -1);
      this.reach(B.shL, B.armL, B.foreL, B.handL, tmpV2.copy(p.grips[0]), 1);
    } else if (p.mode === 'walk' && !p.using) {
      // No gun: arms swing.
      const sw = Math.sin(this.phase) * Math.min(1, speed / 6) * 0.6;
      this.rot(B.armL, sw, 0, 0.12);
      this.rot(B.armR, -sw, 0, -0.12);
      this.rot(B.foreL, -0.3);
      this.rot(B.foreR, -0.3);
    }
  }

  /** Two-bone IK: bend the arm so the hand reaches `target` (world), elbow pointing out and down. */
  private reach(shB: BoneId, uaB: BoneId, faB: BoneId, hdB: BoneId, target: THREE.Vector3, side: number) {
    const bn = this.bones;
    const ua = bn[uaB];
    const fa = bn[faB];
    bn[shB].updateMatrixWorld(true);
    const S = ua.getWorldPosition(new THREE.Vector3());
    const T = target.clone();
    const A = ARM_A * SCALE;
    const Bl = ARM_B * SCALE;
    let d = S.distanceTo(T);
    const maxD = A + Bl - 0.005;
    if (d > maxD) {
      T.sub(S).setLength(maxD).add(S);
      d = maxD;
    }
    d = Math.max(0.05, d);
    const dir = T.clone().sub(S).normalize();
    const cosA = (A * A + d * d - Bl * Bl) / (2 * A * d);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    // Elbow points down and outwards (side: +1 = left arm, -1 = right arm, in the soldier's frame).
    const pole = new THREE.Vector3(side * 0.6, -1, -0.2).applyQuaternion(this.group.quaternion);
    const bend = pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const E = S.clone().addScaledVector(dir, A * cosA).addScaledVector(bend, A * sinA);
    // Upper arm: point its -Y at the elbow (in its parent's frame).
    bn[shB].getWorldQuaternion(tmpQ);
    const upDir = E.clone().sub(S).normalize().applyQuaternion(tmpQ.clone().invert());
    ua.quaternion.setFromUnitVectors(DOWN, upDir);
    ua.updateMatrixWorld(true);
    ua.getWorldQuaternion(tmpQ2);
    const loDir = T.clone().sub(E).normalize().applyQuaternion(tmpQ2.clone().invert());
    fa.quaternion.setFromUnitVectors(DOWN, loDir);
    fa.updateMatrixWorld(true);
    // Hand lines up with the gun.
    const hd = bn[hdB];
    fa.getWorldQuaternion(tmpQ);
    this.gunTilt.getWorldQuaternion(tmpQ2);
    const want = tmpQ2.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)));
    hd.quaternion.copy(tmpQ.invert().multiply(want));
  }

  dispose() {
    this.mesh.skeleton.dispose();
  }
}

/** A square parachute canopy with lines down to the shoulders. */
function makeChute(color: string) {
  const g = new THREE.Group();
  const cells = 7;
  const geo = new THREE.CylinderGeometry(2.6, 2.6, 2.4, 28, 1, true, Math.PI - Math.PI * 0.32, Math.PI * 0.64);
  geo.rotateX(Math.PI / 2);
  geo.scale(1, 0.45, 1);
  const tex = document.createElement('canvas');
  tex.width = 256;
  tex.height = 32;
  const c2 = tex.getContext('2d')!;
  for (let i = 0; i < cells; i++) {
    c2.fillStyle = i % 2 ? color : '#f1f3f5';
    c2.fillRect((i / cells) * 256, 0, 256 / cells + 1, 32);
  }
  const t = new THREE.CanvasTexture(tex);
  t.colorSpace = THREE.SRGBColorSpace;
  const canopy = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.7 }));
  canopy.position.y = 3.1;
  canopy.castShadow = true;
  g.add(canopy);
  const pts: number[] = [];
  for (let i = 0; i <= 6; i++) {
    const a = -Math.PI * 0.3 + (i / 6) * Math.PI * 0.6;
    for (const z of [-1, 1]) pts.push(Math.sin(a) * 2.6, 3.1 + Math.cos(a) * 1.17, z, 0, 1.55, z * 0.06);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x333333, transparent: true, opacity: 0.6 })));
  return g;
}

/** Forget cached bodies and materials (when the match view is thrown away). */
export function disposeSoldiers() {
  for (const g of bodies.values()) g.dispose();
  bodies.clear();
  for (const ms of matSets.values()) for (const m of ms) m.dispose();
  matSets.clear();
  for (const t of camoTex.values()) t.dispose();
  camoTex.clear();
}
