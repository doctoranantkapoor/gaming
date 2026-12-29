/**
 * Real-looking guns, built in code from many small parts (receivers, barrels, magazines, stocks,
 * sights) in gun-metal, black polymer and tan. Each gun's frame: +Z is where the barrel points,
 * +Y is up, and (0, 0, 0) is where the right hand holds the grip.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WeaponId } from './sim';

export type Hold = 'rifle' | 'pistol' | 'launcher';

export interface GunModel {
  obj: THREE.Group;
  /** Where the left hand holds it (gun frame). */
  fore: THREE.Vector3;
  /** Tip of the barrel (gun frame). */
  muzzle: THREE.Vector3;
  hold: Hold;
}

type MatId = 'metal' | 'poly' | 'tan' | 'steel' | 'glass' | 'dot' | 'olive';

let mats: Record<MatId, THREE.MeshStandardMaterial> | null = null;
function materials() {
  if (!mats)
    mats = {
      metal: new THREE.MeshStandardMaterial({ color: 0x2a2d31, metalness: 0.85, roughness: 0.38 }),
      poly: new THREE.MeshStandardMaterial({ color: 0x1a1b1d, metalness: 0.15, roughness: 0.62 }),
      tan: new THREE.MeshStandardMaterial({ color: 0x8c7a58, metalness: 0.05, roughness: 0.72 }),
      steel: new THREE.MeshStandardMaterial({ color: 0x6a6e74, metalness: 0.95, roughness: 0.28 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x0b1420, metalness: 0.6, roughness: 0.05, emissive: 0x0a2a44, emissiveIntensity: 0.4 }),
      dot: new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }) as unknown as THREE.MeshStandardMaterial,
      olive: new THREE.MeshStandardMaterial({ color: 0x4a5236, metalness: 0.1, roughness: 0.7 }),
    };
  return mats;
}

/** Collects parts per material, then merges them so each gun is only a few draw calls. */
class Parts {
  private by = new Map<MatId, THREE.BufferGeometry[]>();
  add(m: MatId, g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    g.rotateX(rx);
    g.rotateY(ry);
    g.rotateZ(rz);
    g.translate(x, y, z);
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute('uv');
    if (!this.by.has(m)) this.by.set(m, []);
    this.by.get(m)!.push(geo);
  }
  box(m: MatId, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, r = 0.006) {
    const rr = Math.min(r, w / 2.2, h / 2.2, d / 2.2);
    this.add(m, rr > 0.001 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  }
  /** A cylinder along Z (radius, length, centre). */
  tube(m: MatId, r: number, len: number, x: number, y: number, z: number, seg = 14, r2 = r) {
    this.add(m, new THREE.CylinderGeometry(r2, r, len, seg), x, y, z, Math.PI / 2);
  }
  build(): THREE.Group {
    const g = new THREE.Group();
    const M = materials();
    for (const [m, list] of this.by) {
      const mesh = new THREE.Mesh(mergeGeometries(list), M[m]);
      mesh.castShadow = true;
      g.add(mesh);
    }
    return g;
  }
}

function pistol(p: Parts): Omit<GunModel, 'obj'> {
  p.box('metal', 0.032, 0.036, 0.2, 0, 0.078, 0.075);
  for (let i = 0; i < 6; i++) p.box('steel', 0.034, 0.024, 0.004, 0, 0.08, -0.012 + i * 0.008, 0, 0, 0, 0);
  p.box('poly', 0.03, 0.026, 0.15, 0, 0.052, 0.07);
  p.box('poly', 0.031, 0.115, 0.046, 0, 0.0, -0.008, -0.22);
  p.add('poly', new THREE.TorusGeometry(0.022, 0.004, 6, 12, Math.PI), 0, 0.04, 0.04, 0, Math.PI / 2, Math.PI);
  p.tube('steel', 0.008, 0.02, 0, 0.078, 0.18);
  p.box('steel', 0.006, 0.008, 0.008, 0, 0.1, 0.16);
  p.box('steel', 0.018, 0.008, 0.008, 0, 0.1, -0.015);
  return { fore: new THREE.Vector3(0.028, -0.02, 0.01), muzzle: new THREE.Vector3(0, 0.078, 0.19), hold: 'pistol' };
}

function smg(p: Parts): Omit<GunModel, 'obj'> {
  p.box('poly', 0.052, 0.072, 0.29, 0, 0.065, 0.08);
  p.box('metal', 0.046, 0.03, 0.27, 0, 0.11, 0.08);
  p.tube('metal', 0.02, 0.13, 0, 0.075, 0.29, 12);
  for (let i = 0; i < 4; i++) p.add('steel', new THREE.TorusGeometry(0.021, 0.003, 5, 12), 0, 0.075, 0.25 + i * 0.025);
  p.tube('steel', 0.01, 0.06, 0, 0.075, 0.38, 10);
  p.box('poly', 0.03, 0.17, 0.042, 0, -0.045, 0.13, 0.12);
  p.box('poly', 0.03, 0.105, 0.045, 0, -0.01, -0.005, -0.25);
  p.box('poly', 0.026, 0.085, 0.032, 0, -0.008, 0.19);
  // Folding stock: two rods and a pad.
  p.tube('steel', 0.006, 0.2, 0.016, 0.07, -0.16, 6);
  p.tube('steel', 0.006, 0.2, -0.016, 0.07, -0.16, 6);
  p.box('poly', 0.045, 0.09, 0.022, 0, 0.055, -0.27);
  // Red-dot sight.
  p.box('metal', 0.03, 0.02, 0.05, 0, 0.135, 0.1);
  p.tube('metal', 0.016, 0.05, 0, 0.16, 0.1, 12);
  p.tube('glass', 0.012, 0.052, 0, 0.16, 0.1, 12);
  p.box('dot', 0.004, 0.004, 0.002, 0, 0.16, 0.074, 0, 0, 0, 0);
  return { fore: new THREE.Vector3(0, -0.035, 0.19), muzzle: new THREE.Vector3(0, 0.075, 0.41), hold: 'rifle' };
}

function rifle(p: Parts): Omit<GunModel, 'obj'> {
  p.box('metal', 0.042, 0.052, 0.23, 0, 0.035, 0.05);
  p.box('metal', 0.046, 0.05, 0.31, 0, 0.085, 0.1);
  // Ribbed handguard with a rail on top.
  p.box('poly', 0.056, 0.058, 0.32, 0, 0.08, 0.4);
  for (let i = 0; i < 9; i++) p.box('metal', 0.03, 0.008, 0.016, 0, 0.113, 0.26 + i * 0.033, 0, 0, 0, 0);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) p.box('metal', 0.004, 0.022, 0.03, s * 0.029, 0.08, 0.29 + i * 0.055, 0, 0, 0, 0);
  p.tube('steel', 0.011, 0.2, 0, 0.083, 0.65, 10);
  p.tube('metal', 0.017, 0.065, 0, 0.083, 0.775, 10);
  // Curved magazine.
  p.box('metal', 0.028, 0.1, 0.06, 0, -0.03, 0.13, -0.15);
  p.box('metal', 0.028, 0.09, 0.058, 0, -0.115, 0.155, -0.4);
  p.box('poly', 0.03, 0.105, 0.045, 0, -0.02, -0.01, -0.28);
  p.add('poly', new THREE.TorusGeometry(0.024, 0.004, 6, 12, Math.PI), 0, 0.012, 0.035, 0, Math.PI / 2, Math.PI);
  // Buffer tube and stock.
  p.tube('metal', 0.016, 0.16, 0, 0.075, -0.13, 10);
  p.box('poly', 0.046, 0.1, 0.17, 0, 0.055, -0.26);
  p.box('poly', 0.048, 0.12, 0.02, 0, 0.05, -0.35);
  // Holographic sight.
  p.box('metal', 0.034, 0.016, 0.07, 0, 0.12, 0.13);
  p.box('metal', 0.04, 0.05, 0.006, 0, 0.15, 0.1);
  p.box('metal', 0.04, 0.05, 0.006, 0, 0.15, 0.16);
  p.box('metal', 0.006, 0.05, 0.066, 0.017, 0.15, 0.13, 0, 0, 0, 0);
  p.box('metal', 0.006, 0.05, 0.066, -0.017, 0.15, 0.13, 0, 0, 0, 0);
  p.box('glass', 0.03, 0.04, 0.003, 0, 0.15, 0.158, 0, 0, 0, 0);
  p.box('dot', 0.005, 0.005, 0.002, 0, 0.152, 0.098, 0, 0, 0, 0);
  // Front sight post and charging handle.
  p.box('metal', 0.012, 0.035, 0.012, 0, 0.13, 0.54);
  p.box('metal', 0.03, 0.01, 0.02, 0, 0.11, -0.04);
  return { fore: new THREE.Vector3(0, 0.04, 0.42), muzzle: new THREE.Vector3(0, 0.083, 0.81), hold: 'rifle' };
}

function shotgun(p: Parts): Omit<GunModel, 'obj'> {
  p.box('metal', 0.05, 0.072, 0.23, 0, 0.058, 0.05);
  p.tube('metal', 0.014, 0.52, 0, 0.088, 0.42, 12);
  p.tube('metal', 0.013, 0.44, 0, 0.056, 0.38, 12);
  p.box('tan', 0.056, 0.052, 0.17, 0, 0.056, 0.34);
  for (let i = 0; i < 6; i++) p.box('poly', 0.058, 0.004, 0.008, 0, 0.03, 0.27 + i * 0.026, 0, 0, 0, 0);
  p.box('tan', 0.034, 0.1, 0.05, 0, -0.01, -0.02, -0.3);
  p.box('tan', 0.044, 0.085, 0.26, 0, 0.035, -0.2, 0.08);
  p.box('poly', 0.046, 0.11, 0.02, 0, 0.02, -0.33, 0.08);
  p.add('poly', new THREE.TorusGeometry(0.024, 0.004, 6, 12, Math.PI), 0, 0.02, 0.03, 0, Math.PI / 2, Math.PI);
  p.box('steel', 0.008, 0.012, 0.01, 0, 0.105, 0.66);
  // Spare shells on the side.
  for (let i = 0; i < 4; i++) p.tube('tan', 0.009, 0.05, -0.03, 0.06, -0.02 + i * 0.022, 8);
  return { fore: new THREE.Vector3(0, 0.035, 0.34), muzzle: new THREE.Vector3(0, 0.088, 0.69), hold: 'rifle' };
}

function sniper(p: Parts): Omit<GunModel, 'obj'> {
  p.box('metal', 0.05, 0.062, 0.33, 0, 0.068, 0.08);
  p.tube('metal', 0.014, 0.62, 0, 0.074, 0.55, 12);
  p.tube('steel', 0.022, 0.08, 0, 0.074, 0.89, 10);
  for (let i = 0; i < 3; i++) p.box('poly', 0.05, 0.006, 0.012, 0, 0.074, 0.87 + i * 0.02, 0, 0, 0, 0);
  // Scope with big lenses at both ends.
  p.tube('poly', 0.021, 0.3, 0, 0.15, 0.1, 16);
  p.tube('poly', 0.03, 0.07, 0, 0.15, 0.27, 16, 0.022);
  p.tube('poly', 0.027, 0.06, 0, 0.15, -0.07, 16, 0.021);
  p.tube('glass', 0.027, 0.004, 0, 0.15, 0.306, 16);
  p.tube('glass', 0.024, 0.004, 0, 0.15, -0.1, 16);
  p.add('poly', new THREE.CylinderGeometry(0.012, 0.012, 0.025, 10), 0, 0.18, 0.1);
  p.add('poly', new THREE.CylinderGeometry(0.012, 0.012, 0.025, 10), 0.024, 0.15, 0.1, 0, 0, Math.PI / 2);
  for (const z of [0.0, 0.2]) p.box('metal', 0.03, 0.05, 0.022, 0, 0.115, z);
  // Bolt handle.
  p.tube('steel', 0.005, 0.05, -0.04, 0.07, -0.02, 8);
  p.add('steel', new THREE.SphereGeometry(0.011, 10, 8), -0.064, 0.07, -0.02);
  p.box('metal', 0.03, 0.06, 0.07, 0, 0.01, 0.12);
  // Tan stock with a cheek rest, and a folded bipod.
  p.box('tan', 0.034, 0.1, 0.05, 0, -0.01, -0.02, -0.3);
  p.box('tan', 0.05, 0.09, 0.3, 0, 0.04, -0.22);
  p.box('tan', 0.044, 0.04, 0.17, 0, 0.1, -0.22);
  p.box('poly', 0.052, 0.12, 0.02, 0, 0.035, -0.38);
  p.box('tan', 0.05, 0.05, 0.22, 0, 0.03, 0.32);
  for (const s of [-1, 1]) p.tube('steel', 0.005, 0.18, s * 0.012, 0.035, 0.52, 6);
  return { fore: new THREE.Vector3(0, 0.0, 0.32), muzzle: new THREE.Vector3(0, 0.074, 0.93), hold: 'rifle' };
}

function launcher(p: Parts): Omit<GunModel, 'obj'> {
  p.tube('olive', 0.055, 1.0, 0, 0.13, 0.15, 18);
  p.tube('olive', 0.075, 0.18, 0, 0.13, -0.42, 18, 0.056);
  p.tube('poly', 0.06, 0.04, 0, 0.13, 0.2, 18);
  p.tube('poly', 0.06, 0.04, 0, 0.13, -0.1, 18);
  // Warhead poking out of the front.
  p.tube('olive', 0.045, 0.12, 0, 0.13, 0.71, 14, 0.05);
  p.add('olive', new THREE.ConeGeometry(0.045, 0.18, 14), 0, 0.13, 0.86, Math.PI / 2);
  p.box('poly', 0.03, 0.11, 0.05, 0, 0.03, 0.0, -0.2);
  p.box('poly', 0.03, 0.1, 0.045, 0, 0.03, 0.36, -0.1);
  p.box('metal', 0.03, 0.06, 0.09, 0.07, 0.17, 0.12);
  p.box('glass', 0.004, 0.03, 0.03, 0.087, 0.18, 0.15, 0, 0, 0, 0);
  return { fore: new THREE.Vector3(0, -0.02, 0.36), muzzle: new THREE.Vector3(0, 0.13, 0.95), hold: 'launcher' };
}

const BUILD: Record<WeaponId, (p: Parts) => Omit<GunModel, 'obj'>> = {
  zapper: pistol,
  buzz: smg,
  storm: rifle,
  thunder: shotgun,
  sky: sniper,
  boom: launcher,
};

const made = new Map<WeaponId, GunModel>();

/** A copy of a gun model (meshes share geometry and materials). */
export function gunModel(id: WeaponId): GunModel {
  let g = made.get(id);
  if (!g) {
    const p = new Parts();
    const info = BUILD[id](p);
    g = { obj: p.build(), ...info };
    made.set(id, g);
  }
  return { obj: g.obj.clone(), fore: g.fore.clone(), muzzle: g.muzzle.clone(), hold: g.hold };
}

/** Forget built guns (when the match view is thrown away). */
export function disposeGuns() {
  for (const g of made.values())
    g.obj.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
    });
  made.clear();
  if (mats) for (const m of Object.values(mats)) m.dispose();
  mats = null;
}
