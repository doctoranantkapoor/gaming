/**
 * Drawing the Titans match with three.js: the sea, the sky, the six living Titans (with heads,
 * flippers, claws and tails that move), everything on their backs, the players, bullets and booms.
 * It only reads the match; it never changes it.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Particles } from '../three/world';
import { pbr, setAnisotropy } from './assets';
import { gunModel } from './guns';
import {
  HAZE,
  SUN_DIR,
  buildingView,
  crateParts,
  deckGeometry,
  grassField,
  groundMaterial,
  makeEnvironment,
  makeOcean,
  makeSkyDome,
  rockGeometry,
  rockMaterial,
  skinMaterial,
  treeParts,
} from './scenery';
import { EYE, MAX_HP, MAX_SHIELD, WEAPONS, type Ev, type Match, type Player, type What } from './sim';
import { lookFor, SoldierView, type SoldierMode } from './soldier';
import { NO_LAND, SEA_R, titanLift, wrapAngle, type Deck, type Kind, type Titan } from './world';

export type Quality = 'high' | 'low';

const TRACER = new THREE.Color('#ffcf73');
const CHUTES = ['#c0392b', '#2e6da4', '#3d8b40', '#7d4ea0', '#d9822b'];

/* ---------------- small helpers ---------------- */

function std(color: number | string, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.02, ...extra });
}
function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function textSprite(text: string, color: string, size = 1) {
  const t = canvasTexture(256, 96, (g) => {
    g.font = '900 64px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(0,0,0,0.75)';
    g.strokeText(text, 128, 50);
    g.fillStyle = color;
    g.fillText(text, 128, 50);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }));
  s.scale.set(2.4 * size, 0.9 * size, 1);
  s.renderOrder = 20;
  return s;
}
const lootMats = new Map<string, THREE.Material>();
function lmat<T extends THREE.Material>(key: string, make: () => T): T {
  let m = lootMats.get(key) as T | undefined;
  if (!m) {
    m = make();
    lootMats.set(key, m);
  }
  return m;
}
function glowDisc(color: string) {
  return lmat(`disc-${color}`, () => {
    const tex = canvasTexture(64, 64, (g) => {
      const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
      grd.addColorStop(0, 'rgba(255,255,255,0.9)');
      grd.addColorStop(0.5, 'rgba(255,255,255,0.35)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
    });
    return new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  });
}
function labelMat(key: string, draw: (g: CanvasRenderingContext2D) => void, extra: THREE.MeshStandardMaterialParameters = {}) {
  return lmat(key, () => new THREE.MeshStandardMaterial({ map: canvasTexture(128, 64, draw), roughness: 0.5, ...extra }));
}

/** What a pick-up looks like on the ground: the real gun, a first-aid kit, a drink, an ammo box. */
function lootModel(w: What): THREE.Group {
  const root = new THREE.Group();
  const spin = new THREE.Group();
  root.add(spin);
  let ring = '#9fd0ff';
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    spin.add(m);
    return m;
  };
  if ('w' in w) {
    const wp = WEAPONS[w.w];
    ring = wp.tier >= 3 ? '#ffc400' : wp.tier === 2 ? '#c08cff' : '#8cc8ff';
    const g = gunModel(w.w).obj;
    g.scale.setScalar(1.3);
    const box = new THREE.Box3().setFromObject(g);
    const c = box.getCenter(new THREE.Vector3());
    g.position.set(-c.x, -c.y, -c.z);
    g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    spin.add(g);
  } else if ('item' in w) {
    if (w.item === 'med') {
      ring = '#8ce99a';
      add(new THREE.BoxGeometry(0.46, 0.3, 0.16), lmat('med', () => new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.45 })));
      const red = lmat('medred', () => new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.5 }));
      for (const z of [-1, 1]) {
        add(new THREE.BoxGeometry(0.2, 0.06, 0.01), red, 0, 0, z * 0.082);
        add(new THREE.BoxGeometry(0.06, 0.2, 0.01), red, 0, 0, z * 0.082);
      }
      add(new THREE.BoxGeometry(0.16, 0.04, 0.04), lmat('medh', () => new THREE.MeshStandardMaterial({ color: 0x333333 })), 0, 0.17, 0);
    } else {
      ring = '#74c0fc';
      const label = labelMat('juice', (g) => {
        const grd = g.createLinearGradient(0, 0, 128, 0);
        grd.addColorStop(0, '#0b5fa5');
        grd.addColorStop(1, '#1ba1e2');
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 64);
        g.fillStyle = '#f2f6f8';
        g.font = '900 26px system-ui, sans-serif';
        g.fillText('ENERGY', 12, 42);
      }, { metalness: 0.6, roughness: 0.3 });
      const top = lmat('can', () => new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 0.9, roughness: 0.25 }));
      for (const x of [-0.09, 0.09]) {
        add(new THREE.CylinderGeometry(0.085, 0.085, 0.3, 18), label, x, 0, 0);
        add(new THREE.CylinderGeometry(0.07, 0.085, 0.03, 18), top, x, 0.165, 0);
      }
    }
  } else {
    ring = '#ffe066';
    add(new THREE.BoxGeometry(0.42, 0.22, 0.2), lmat('ammo', () => new THREE.MeshStandardMaterial({ color: 0x4d5a2e, roughness: 0.6, metalness: 0.3 })));
    add(new THREE.BoxGeometry(0.425, 0.04, 0.205), lmat('ammob', () => new THREE.MeshStandardMaterial({ color: 0xe0b000, roughness: 0.5 })), 0, 0.03, 0);
    add(new THREE.BoxGeometry(0.18, 0.03, 0.05), lmat('medh', () => new THREE.MeshStandardMaterial({ color: 0x333333 })), 0, 0.125, 0);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24).rotateX(-Math.PI / 2), glowDisc(ring));
  disc.position.y = 0.04;
  disc.renderOrder = 2;
  root.add(disc);
  return root;
}

/** A rocket in flight, with a flame at the back. */
function rocketModel(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 10).rotateX(Math.PI / 2), lmat('rk', () => new THREE.MeshStandardMaterial({ color: 0x55603a, roughness: 0.5, metalness: 0.3 })));
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 10).rotateX(Math.PI / 2), lmat('rkn', () => new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.4, metalness: 0.5 })));
  nose.position.z = 0.36;
  g.add(body, nose);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.12, 0.1), lmat('rkn', () => new THREE.MeshStandardMaterial({ color: 0x2b2b2b })));
    fin.position.set(Math.sin((i * Math.PI) / 2) * 0.07, Math.cos((i * Math.PI) / 2) * 0.07, -0.22);
    fin.rotation.z = (i * Math.PI) / 2;
    g.add(fin);
  }
  const flame = new THREE.Sprite(muzzleFlashMaterial());
  flame.scale.setScalar(0.55);
  flame.position.z = -0.38;
  g.add(flame);
  return g;
}

/* ---------------- one Titan ---------------- */

interface Part {
  obj: THREE.Object3D;
  kind: 'flipper' | 'tail' | 'fluke' | 'claw' | 'leg' | 'head' | 'ear' | 'trunk' | 'hump' | 'stalk';
  side: number;
  phase: number;
  base: THREE.Euler;
  baseY: number;
}

export class TitanView {
  readonly group = new THREE.Group();
  readonly deckMat: THREE.MeshStandardMaterial;
  private parts: Part[] = [];
  private crateMesh: THREE.InstancedMesh;
  private crateIds: number[] = [];
  private cannonRings: THREE.Mesh[] = [];
  private warnSign: THREE.Sprite;
  private foam: THREE.Mesh;
  /** The steering wheel (spins as the driver turns), its glowing ring, and the STEER sign over it. */
  private wheel = new THREE.Group();
  private wheelAngle = 0;
  private helmRing: THREE.Mesh;
  readonly helmSign: THREE.Sprite;
  private glowMats: THREE.MeshStandardMaterial[] = [];
  /** Tufts of grass (hidden when the device is struggling). */
  grass: THREE.InstancedMesh | null = null;

  constructor(
    readonly t: Titan,
    m: Match,
    q: Quality,
  ) {
    const d = t.deck;
    const k = d.kind;
    this.deckMat = groundMaterial(k);
    const deck = new THREE.Mesh(deckGeometry(d), this.deckMat);
    deck.receiveShadow = true;
    deck.castShadow = false;
    this.group.add(deck);

    // The creature's body under the land.
    const bodyMat = skinMaterial(k.colors.body);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), bodyMat);
    shell.scale.set(d.hx, k.top * 1.3, d.hz);
    shell.position.y = 0.95;
    this.group.add(shell);
    // A thick lip all round the edge of the land.
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 8, 72), std(k.colors.rim, { roughness: 0.5 }));
    lip.rotation.x = Math.PI / 2;
    lip.scale.set(d.hx, d.hz, 30);
    lip.position.y = 1;
    this.group.add(lip);

    this.buildCreature(k, d, bodyMat);
    this.buildObstacles(d, q);

    // Loot crates.
    const crates = m.crates.filter((c) => c.titan === t.i);
    this.crateIds = crates.map((c) => c.id);
    const cp = crateParts();
    this.crateMesh = new THREE.InstancedMesh(cp.geo, cp.mats, Math.max(1, crates.length));
    const mtx = new THREE.Matrix4();
    crates.forEach((c, i) => {
      mtx.makeRotationY((c.x * 7 + c.z) % 3);
      mtx.setPosition(c.x, c.y, c.z);
      this.crateMesh.setMatrixAt(i, mtx);
    });
    this.crateMesh.count = crates.length;
    this.crateMesh.castShadow = true;
    this.crateMesh.receiveShadow = true;
    this.group.add(this.crateMesh);

    // Cannons.
    const metal = std(0x3e4448, { metalness: 0.85, roughness: 0.38 });
    const accent = std(k.colors.glow, { emissive: k.colors.glow, emissiveIntensity: 0.9 });
    this.glowMats.push(accent);
    for (const c of d.cannons) {
      const g = new THREE.Group();
      g.position.set(c.x, c.y, c.z);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 0.7, 16), metal);
      base.position.y = 0.35;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 3, 16), metal);
      barrel.position.set(0, 1.6, 0);
      barrel.rotation.x = -0.5;
      const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.14, 8, 18), accent);
      mouth.position.set(0, 2.85, 0.75);
      mouth.rotation.x = Math.PI / 2 - 0.5;
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 32), new THREE.MeshBasicMaterial({ color: k.colors.glow, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      this.cannonRings.push(ring);
      base.castShadow = barrel.castShadow = true;
      g.add(base, barrel, mouth, ring);
      // Point the barrel outwards from the middle.
      g.rotation.y = Math.atan2(c.x, c.z);
      this.group.add(g);
    }

    // The steering wheel near the head: a wooden ship's wheel on a post.
    {
      const h = d.helm;
      const g = new THREE.Group();
      g.position.set(h.x, h.y, h.z);
      const wood = pbr('wood', { repeat: 0.5, tint: 0xb07a48, rough: 0.6 });
      const dark = pbr('wood', { repeat: 0.5, tint: 0x6a4428, rough: 0.7 });
      const brass = std(0xd0a040, { metalness: 0.9, roughness: 0.28 });
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.22, 20), dark);
      plate.position.y = 0.11;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.15, 0.34), wood);
      post.position.y = 0.72;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.5), dark);
      cap.position.set(0, 1.32, -0.04);
      this.wheel.position.set(0, 1.42, -0.32);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.045, 10, 40), wood);
      const rim2 = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 24), dark);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 14), brass);
      hub.rotation.x = Math.PI / 2;
      this.wheel.add(rim, rim2, hub);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const spoke = new THREE.Group();
        spoke.rotation.z = a;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.5, 8), wood);
        bar.position.y = 0.25;
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.2, 8), dark);
        grip.position.y = 0.62;
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), brass);
        knob.position.y = 0.73;
        spoke.add(bar, grip, knob);
        this.wheel.add(spoke);
      }
      for (const o of [plate, post, cap, rim]) o.castShadow = true;
      g.add(plate, post, cap, this.wheel);
      this.helmRing = new THREE.Mesh(
        new THREE.RingGeometry(1.9, 2.4, 40),
        new THREE.MeshBasicMaterial({ color: 0xffc94a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
      );
      this.helmRing.rotation.x = -Math.PI / 2;
      this.helmRing.position.y = 0.09;
      g.add(this.helmRing);
      this.helmSign = textSprite('STEER', '#ffd166', 2.2);
      this.helmSign.position.set(0, 3.6, 0);
      this.helmSign.visible = false;
      g.add(this.helmSign);
      this.group.add(g);
    }

    // White foam where the Titan meets the sea.
    this.foam = new THREE.Mesh(
      new THREE.RingGeometry(0.96, 1.12, 64),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.foam.rotation.x = -Math.PI / 2;
    this.foam.scale.set(d.hx * 1.04, d.hz * 1.04, 1);

    this.warnSign = textSprite('⚠ DIVING', '#ff5d5d', 6);
    this.warnSign.position.set(0, k.top + 22, 0);
    this.warnSign.visible = false;
    this.group.add(this.warnSign);
  }

  get foamMesh() {
    return this.foam;
  }

  /** Where a driver's left and right hands hold the wheel (world). */
  grips(out: [THREE.Vector3, THREE.Vector3]) {
    this.wheel.updateWorldMatrix(true, false);
    this.wheel.localToWorld(out[0].set(0.47, 0.12, -0.03));
    this.wheel.localToWorld(out[1].set(-0.47, 0.12, -0.03));
    return out;
  }

  private add(obj: THREE.Object3D, kind: Part['kind'], side = 0, phase = 0) {
    this.group.add(obj);
    this.parts.push({ obj, kind, side, phase, base: obj.rotation.clone(), baseY: obj.position.y });
    return obj;
  }

  private eyes(x: number, y: number, z: number, r: number, turn = 0, glow?: number) {
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      const white = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), glow !== undefined ? std(glow, { emissive: glow, emissiveIntensity: 1.4 }) : std(0xffffff, { roughness: 0.25 }));
      g.add(white);
      if (glow === undefined) {
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 16, 12), std(0x111111, { roughness: 0.2 }));
        pupil.position.set(0, 0, r * 0.6);
        const shine = new THREE.Mesh(new THREE.SphereGeometry(r * 0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        shine.position.set(r * 0.2, r * 0.25, r * 1.05);
        g.add(pupil, shine);
      }
      g.position.set(s * x, y, z);
      g.rotation.y = s * turn;
      this.group.add(g);
    }
  }

  private buildCreature(k: Kind, d: Deck, bodyMat: THREE.MeshStandardMaterial) {
    const belly = std(k.colors.belly, { roughness: 0.55 });
    const glow = std(k.colors.glow, { emissive: k.colors.glow, emissiveIntensity: 1.1 });
    this.glowMats.push(glow);
    const ell = (rx: number, ry: number, rz: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), mat);
      m.scale.set(rx, ry, rz);
      return m;
    };
    const { hx, hz } = d;
    switch (k.id) {
      case 'turtle':
      case 'king': {
        const big = k.id === 'king' ? 1.5 : 1;
        const head = new THREE.Group();
        const skull = ell(7 * big, 6 * big, 8 * big, bodyMat);
        const jaw = ell(6 * big, 2.6 * big, 7 * big, belly);
        jaw.position.set(0, -2.6 * big, 1 * big);
        head.add(skull, jaw);
        head.position.set(0, 3 * big, hz + 6 * big);
        this.add(head, 'head');
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(4.5 * big, 5.5 * big, 10 * big, 18), bodyMat);
        neck.rotation.x = Math.PI / 2 - 0.25;
        neck.position.set(0, 1, hz - 1);
        this.group.add(neck);
        this.eyes(3.8 * big, 5.5 * big, hz + 11 * big, 1.6 * big, 0.35);
        if (k.id === 'king') {
          // A golden crown.
          const gold = std(0xffcc33, { metalness: 0.8, roughness: 0.25, emissive: 0x553300, emissiveIntensity: 0.4 });
          const band = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.6, 2.4, 20, 1, true), gold);
          band.position.set(0, 9.5 * big - 4, hz + 5 * big);
          this.group.add(band);
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2;
            const spike = new THREE.Mesh(new THREE.ConeGeometry(1, 3.6, 8), gold);
            spike.position.set(Math.sin(a) * 6.2, 9.5 * big - 1.4, hz + 5 * big + Math.cos(a) * 6.2);
            this.group.add(spike);
            const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.7), std([0xff3366, 0x33ddff, 0x66ff66][i % 3], { emissive: [0xff3366, 0x33ddff, 0x66ff66][i % 3], emissiveIntensity: 0.8 }));
            gem.position.set(Math.sin(a) * 6.7, 9.5 * big - 4, hz + 5 * big + Math.cos(a) * 6.7);
            this.group.add(gem);
          }
        }
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            const f = ell(11 * big, 1.6 * big, 5 * big, bodyMat);
            f.position.set(sx * (hx + 3 * big), -0.2, sz * hz * 0.5);
            f.rotation.y = sx * sz * -0.5;
            this.add(f, 'flipper', sx, sz > 0 ? 0 : Math.PI);
          }
        const tail = new THREE.Mesh(new THREE.ConeGeometry(3 * big, 9 * big, 12), bodyMat);
        tail.rotation.x = -Math.PI / 2;
        tail.position.set(0, 0, -hz - 3 * big);
        this.add(tail, 'tail');
        break;
      }
      case 'whale': {
        const head = ell(hx * 0.92, 7.5, 16, bodyMat);
        head.position.set(0, -0.5, hz + 2);
        this.group.add(head);
        const chin = ell(hx * 0.85, 3, 14, belly);
        chin.position.set(0, -4, hz + 3);
        this.group.add(chin);
        this.eyes(hx * 0.83, 0.5, hz + 8, 1.5, 1.2);
        for (const sx of [-1, 1]) {
          const fin = ell(9, 1.2, 4, bodyMat);
          fin.position.set(sx * (hx + 4), -0.8, hz * 0.35);
          fin.rotation.y = sx * -0.6;
          this.add(fin, 'flipper', sx, 0);
        }
        const stock = new THREE.Group();
        const cone = new THREE.Mesh(new THREE.ConeGeometry(7, 20, 16), bodyMat);
        cone.rotation.x = -Math.PI / 2;
        cone.position.z = -9;
        const fluke = ell(13, 0.9, 4.5, bodyMat);
        fluke.position.z = -19;
        stock.add(cone, fluke);
        stock.position.set(0, -0.5, -hz + 2);
        this.add(stock, 'fluke');
        break;
      }
      case 'crab': {
        for (const sx of [-1, 1]) {
          const stalk = new THREE.Group();
          const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 7, 10), bodyMat);
          stick.position.y = 3.5;
          const eye = new THREE.Mesh(new THREE.SphereGeometry(1.8, 18, 12), std(0x111111, { roughness: 0.15 }));
          eye.position.y = 7.6;
          const shine = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
          shine.position.set(0.6, 8.3, 1.4);
          stalk.add(stick, eye, shine);
          stalk.position.set(sx * 7, 2, hz - 1);
          this.add(stalk, 'stalk', sx, sx);
          // Big claw on an arm.
          const claw = new THREE.Group();
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 12, 12), bodyMat);
          arm.rotation.x = Math.PI / 2;
          arm.position.z = 6;
          const palm = ell(5.5, 4, 6, bodyMat);
          palm.position.z = 14;
          const top = new THREE.Mesh(new THREE.ConeGeometry(2.6, 9, 10), bodyMat);
          top.rotation.x = Math.PI / 2;
          top.position.set(0, 2, 20);
          const bottom = new THREE.Mesh(new THREE.ConeGeometry(2.2, 8, 10), belly);
          bottom.rotation.x = Math.PI / 2;
          bottom.position.set(0, -2, 19.5);
          claw.add(arm, palm, top, bottom);
          claw.position.set(sx * hx * 0.62, 0.5, hz - 4);
          claw.rotation.y = sx * 0.25;
          this.add(claw, 'claw', sx, sx > 0 ? 0 : 1.3);
          for (let i = 0; i < 3; i++) {
            const leg = new THREE.Group();
            const upper = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 12, 10), bodyMat);
            upper.rotation.z = Math.PI / 2;
            upper.position.x = sx * 6;
            const lower = new THREE.Mesh(new THREE.ConeGeometry(1.1, 10, 10), bodyMat);
            lower.position.set(sx * 12, -4, 0);
            lower.rotation.z = sx * -0.4 + Math.PI;
            leg.add(upper, lower);
            leg.position.set(sx * (hx - 3), 0.5, -12 + i * 11);
            this.add(leg, 'leg', sx, i * 1.9 + (sx > 0 ? 0 : 0.9));
          }
        }
        break;
      }
      case 'serpent': {
        const head = new THREE.Group();
        const skull = ell(9, 6.5, 13, bodyMat);
        const snout = ell(6.5, 4, 8, bodyMat);
        snout.position.set(0, -1, 10);
        head.add(skull, snout);
        for (const sx of [-1, 1]) {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(1.3, 8, 10), std(0x2a2a2a, { roughness: 0.4 }));
          horn.position.set(sx * 4.5, 6, -4);
          horn.rotation.x = -0.9;
          horn.rotation.z = sx * -0.35;
          head.add(horn);
          const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), glow);
          nostril.position.set(sx * 2.2, 0.8, 17.5);
          head.add(nostril);
        }
        head.position.set(0, 2.5, hz + 7);
        this.add(head, 'head');
        this.eyes(5.5, 5.5, hz + 13, 1.7, 0.6, k.colors.glow);
        for (let i = 0; i < 6; i++) {
          const r = 9 - i * 1.1;
          const hump = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.42, 10, 24, Math.PI), i % 2 ? bodyMat : belly);
          hump.rotation.y = Math.PI / 2;
          hump.position.set(0, -2, -hz - 6 - i * 13);
          this.add(hump, 'hump', 0, i * 0.9);
        }
        break;
      }
      case 'mammoth': {
        const head = new THREE.Group();
        const skull = ell(13, 12, 11, bodyMat);
        head.add(skull);
        for (const sx of [-1, 1]) {
          const tusk = new THREE.Mesh(new THREE.TorusGeometry(7, 1, 8, 16, Math.PI * 0.7), std(0xfff6e0, { roughness: 0.3 }));
          tusk.position.set(sx * 5, -6, 8);
          tusk.rotation.set(0, Math.PI / 2, Math.PI * 1.1);
          head.add(tusk);
        }
        head.position.set(0, 3, hz + 6);
        this.add(head, 'head');
        this.eyes(6.5, 7, hz + 14, 1.6, 0.5);
        for (const sx of [-1, 1]) {
          const ear = ell(1, 9, 8, bodyMat);
          ear.position.set(sx * 13, 4, hz + 3);
          this.add(ear, 'ear', sx, sx);
        }
        // A trunk made of rings that curls down into the sea.
        const trunk = new THREE.Group();
        let y = 0;
        let z = 0;
        for (let i = 0; i < 8; i++) {
          const seg = new THREE.Mesh(new THREE.SphereGeometry(3.2 - i * 0.28, 14, 10), bodyMat);
          seg.position.set(0, y, z);
          trunk.add(seg);
          z += 2.4 - i * 0.15;
          y -= 1.5 + i * 0.25;
        }
        trunk.position.set(0, 0, hz + 15);
        this.add(trunk, 'trunk');
        break;
      }
    }
  }

  private buildObstacles(d: Deck, q: Quality) {
    const k = d.kind;
    const byKind = new Map<string, typeof d.obstacles>();
    for (const o of d.obstacles) byKind.set(o.kind, [...(byKind.get(o.kind) ?? []), o]);
    const mtx = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const inst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material | THREE.Material[],
      list: typeof d.obstacles,
      place: (o: (typeof d.obstacles)[0], i: number) => [number, number, number, number, number, number, number],
    ) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((o, i) => {
        const [x, y, z, sx, sy, sz, ry] = place(o, i);
        quat.setFromAxisAngle(up, ry);
        mtx.compose(p.set(x, y, z), quat, s.set(sx, sy, sz));
        im.setMatrixAt(i, mtx);
      });
      im.castShadow = true;
      im.receiveShadow = true;
      this.group.add(im);
    };
    const rot = (o: { x: number; z: number }) => (o.x * 13.1 + o.z * 7.7) % 6.28;
    const seed = this.t.i * 977 + 13;
    for (const [kind, list] of byKind) {
      switch (kind) {
        case 'tree':
        case 'pine':
        case 'palm':
        case 'cactus':
          for (const part of treeParts(kind, k, seed)) inst(part.geo, part.mat, list, part.place);
          break;
        case 'crystal': {
          const mat = std(k.colors.glow, { emissive: k.colors.glow, emissiveIntensity: 1.2, roughness: 0.2, metalness: 0.2, flatShading: true });
          this.glowMats.push(mat);
          inst(new THREE.OctahedronGeometry(1), mat, list, (o) => [o.x, o.y + o.h * 0.4, o.z, 0.9, o.h * 0.45, 0.9, rot(o)]);
          inst(new THREE.OctahedronGeometry(1), mat, list, (o) => [o.x + 0.8, o.y + o.h * 0.2, o.z + 0.4, 0.5, o.h * 0.22, 0.5, rot(o) + 1]);
          break;
        }
        case 'rock':
          inst(rockGeometry(this.t.i), rockMaterial(k), list, (o) => [o.x, o.y + o.h * 0.32, o.z, o.r * 0.9, o.h * 0.68, o.r * 0.82, rot(o)]);
          break;
        case 'house':
        case 'tower':
          break;
      }
    }
    for (const b of d.buildings) this.group.add(buildingView(b, true));
    const grass = grassField(d, seed + 5, q === 'high' ? 1 : 0.5);
    if (grass) {
      this.grass = grass;
      this.group.add(grass);
    }
  }

  openCrate(id: number) {
    const i = this.crateIds.indexOf(id);
    if (i < 0) return;
    const mtx = new THREE.Matrix4().makeScale(0, 0, 0);
    this.crateMesh.setMatrixAt(i, mtx);
    this.crateMesh.instanceMatrix.needsUpdate = true;
  }

  update(time: number, dt: number) {
    const t = this.t;
    this.group.position.set(t.x, titanLift(t, time), t.z);
    this.group.rotation.y = t.yaw;
    this.group.visible = t.phase !== 'gone';
    this.foam.visible = this.group.visible && t.sink < 20;
    this.foam.position.set(t.x, 0.05, t.z);
    this.foam.rotation.z = t.yaw;
    (this.foam.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(time * 2 + t.i) * 0.15;
    for (const p of this.parts) {
      const o = p.obj;
      const w = time * 1.6 + p.phase;
      switch (p.kind) {
        case 'flipper':
          o.rotation.z = p.base.z + Math.sin(w) * 0.35 * p.side;
          o.rotation.y = p.base.y + Math.cos(w) * 0.3 * p.side;
          break;
        case 'tail':
          o.rotation.y = p.base.y + Math.sin(time * 1.2) * 0.4;
          break;
        case 'fluke':
          o.rotation.x = p.base.x + Math.sin(time * 1.1) * 0.22;
          break;
        case 'head':
          o.position.y = p.baseY + Math.sin(time * 0.8) * 0.6;
          o.rotation.y = p.base.y + Math.sin(time * 0.33) * 0.15;
          break;
        case 'claw':
          o.rotation.x = p.base.x + Math.sin(time * 0.9 + p.phase) * 0.2 - 0.1;
          break;
        case 'leg':
          o.rotation.y = p.base.y + Math.sin(time * 2.4 + p.phase) * 0.35;
          o.rotation.z = p.base.z + Math.cos(time * 2.4 + p.phase) * 0.15 * p.side;
          break;
        case 'ear':
          o.rotation.y = p.base.y + (Math.sin(time * 1.3 + p.phase) * 0.35 - 0.1) * p.side;
          break;
        case 'trunk':
          o.rotation.y = Math.sin(time * 0.9) * 0.35;
          o.rotation.x = Math.sin(time * 0.6) * 0.15;
          break;
        case 'hump':
          o.position.y = p.baseY + Math.sin(time * 1.5 - p.phase) * 1.6;
          o.position.x = Math.sin(time * 0.9 - p.phase) * 3;
          break;
        case 'stalk':
          o.rotation.z = Math.sin(time * 1.1 + p.phase) * 0.12;
          o.rotation.x = Math.cos(time * 0.8 + p.phase) * 0.08;
          break;
      }
    }
    for (const r of this.cannonRings) {
      const s = 1 + Math.sin(time * 4) * 0.08;
      r.scale.set(s, s, s);
    }
    // The wheel turns the way the driver steers; the ring glows while nobody holds it.
    let want = 0;
    const dr = t.drive;
    if (dr && Math.hypot(dr.x, dr.z) > 0.15) want = Math.max(-1.3, Math.min(1.3, wrapAngle(Math.atan2(dr.x, dr.z) - t.yaw))) * 2.4;
    this.wheelAngle += (want - this.wheelAngle) * Math.min(1, dt * 3);
    this.wheel.rotation.z = -this.wheelAngle;
    this.helmRing.visible = !dr && (t.phase === 'roam' || t.phase === 'warn');
    if (this.helmRing.visible) {
      const s = 1 + Math.sin(time * 3.5) * 0.1;
      this.helmRing.scale.set(s, s, s);
    }
    this.helmSign.position.y = 3.6 + Math.sin(time * 3) * 0.25;
    for (const g of this.glowMats) g.emissiveIntensity = 0.9 + Math.sin(time * 2.2 + t.i) * 0.3;
    // Warning: the land flashes red and a sign appears.
    const warn = t.phase === 'warn' || t.phase === 'dive';
    this.warnSign.visible = warn && t.phase !== 'dive';
    if (warn) {
      this.warnSign.position.y = t.deck.kind.top + 22 + Math.sin(time * 4) * 0.8;
      this.deckMat.emissive.setRGB(1, 0.15, 0.1);
      this.deckMat.emissiveIntensity = (Math.sin(time * 7) * 0.5 + 0.5) * 0.28;
    } else this.deckMat.emissiveIntensity = 0;
    void dt;
  }
}

/** A tall glowing wall at the edge of the sea. */
function makeWall() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: { time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */ `
      uniform float time; varying vec2 vUv;
      void main() {
        float bands = 0.5 + 0.5 * sin(vUv.x * 300.0 + vUv.y * 20.0 - time * 3.0);
        float a = pow(1.0 - vUv.y, 2.0) * 0.22 * (0.6 + 0.4 * bands);
        gl_FragColor = vec4(mix(vec3(0.6, 0.3, 1.0), vec3(1.0, 0.4, 0.9), bands), a);
      }`,
  });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(SEA_R + 2, SEA_R + 2, 90, 96, 1, true), mat);
  m.position.y = 44;
  return m;
}

function makeClouds() {
  const tex = canvasTexture(128, 128, (g) => {
    for (let i = 0; i < 7; i++) {
      const x = 30 + Math.random() * 68;
      const y = 50 + Math.random() * 28;
      const r = 22 + Math.random() * 18;
      const grd = g.createRadialGradient(x, y, 2, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.9)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  });
  const group = new THREE.Group();
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.85, fog: false });
  for (let i = 0; i < 46; i++) {
    const s = new THREE.Sprite(mat);
    const a = Math.random() * Math.PI * 2;
    const r = 40 + Math.random() * 420;
    s.position.set(Math.sin(a) * r, 55 + Math.random() * 55, Math.cos(a) * r);
    const sz = 40 + Math.random() * 60;
    s.scale.set(sz, sz * 0.5, 1);
    group.add(s);
  }
  return group;
}

/* ---------------- players' extras ---------------- */

let flashMat: THREE.SpriteMaterial | null = null;
function muzzleFlashMaterial() {
  if (flashMat) return flashMat;
  const tex = canvasTexture(128, 128, (g) => {
    const grd = g.createRadialGradient(64, 64, 2, 64, 64, 60);
    grd.addColorStop(0, 'rgba(255,255,235,1)');
    grd.addColorStop(0.25, 'rgba(255,214,120,0.95)');
    grd.addColorStop(0.6, 'rgba(255,140,40,0.35)');
    grd.addColorStop(1, 'rgba(255,120,20,0)');
    g.fillStyle = grd;
    g.translate(64, 64);
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3);
      g.beginPath();
      g.moveTo(-9, 0);
      g.lineTo(0, -62);
      g.lineTo(9, 0);
      g.fill();
    }
    g.beginPath();
    g.arc(0, 0, 30, 0, Math.PI * 2);
    g.fill();
  });
  flashMat = new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
  return flashMat;
}

/** A small health bar over someone who was just hit. */
class HpBar {
  readonly sprite: THREE.Sprite;
  private c = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private last = '';
  constructor() {
    this.c.width = 128;
    this.c.height = 20;
    this.tex = new THREE.CanvasTexture(this.c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }));
    this.sprite.scale.set(1.1, 0.17, 1);
    this.sprite.renderOrder = 19;
  }
  set(hp: number, shield: number) {
    const key = `${Math.round(hp)}|${Math.round(shield)}`;
    if (key === this.last) return;
    this.last = key;
    const g = this.c.getContext('2d')!;
    g.clearRect(0, 0, 128, 20);
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(0, 0, 128, 20);
    g.fillStyle = '#f1f3f5';
    g.fillRect(3, 3, (122 * Math.max(0, hp)) / MAX_HP, 9);
    g.fillStyle = '#4dabf7';
    g.fillRect(3, 14, (122 * Math.max(0, shield)) / MAX_SHIELD, 4);
    this.tex.needsUpdate = true;
  }
  dispose() {
    this.tex.dispose();
    this.sprite.material.dispose();
  }
}

interface Who {
  s: SoldierView;
  gunId: string | null;
  /** Seconds the gun stays up at the eyes after a shot. */
  aim: number;
  shotT: number;
  hurtT: number;
  /** Seconds since knocked out (-1 while alive). */
  deadT: number;
  dead: { x: number; y: number; z: number; yaw: number } | null;
  flash: THREE.Sprite;
  flashT: number;
  tag: THREE.Sprite | null;
  bar: HpBar | null;
}

interface Tracer {
  a: THREE.Vector3;
  b: THREE.Vector3;
  len: number;
  /** Seconds since fired. */
  t: number;
  /** Bullet speed (m/s) for drawing the streak. */
  v: number;
}

/* ---------------- the whole view ---------------- */

export class TitanView3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 1400);
  private composer: EffectComposer | null = null;
  private sea = makeOcean();
  private sky = makeSkyDome();
  private wall = makeWall();
  private clouds = makeClouds();
  private sun = new THREE.DirectionalLight('#fff1dc', 2.3);
  /** A flash of light for booms and nearby gunfire. */
  private flashLight = new THREE.PointLight('#ffb35c', 0, 26, 1.6);
  private titans: TitanView[] = [];
  private who = new Map<number, Who>();
  private lootObjs = new Map<number, THREE.Object3D>();
  private rocketMeshes = new Map<number, THREE.Object3D>();
  private tracers: Tracer[] = [];
  private tracerLines: THREE.LineSegments;
  private floaters: { s: THREE.Sprite; t: number; vy: number }[] = [];
  readonly particles = new Particles(1400);
  private shakeAmt = 0;
  private time = 0;

  constructor(
    canvas: HTMLCanvasElement,
    readonly m: Match,
    readonly me: number,
    readonly quality: Quality,
  ) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 1.75 : 1.3));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    setAnisotropy(r, quality === 'high');
    this.scene.fog = new THREE.Fog(HAZE, 140, 820);
    this.scene.environment = makeEnvironment(r);
    this.scene.environmentIntensity = 0.5;
    this.scene.add(new THREE.HemisphereLight('#cfe6ff', '#4a4a32', 0.35));
    this.sun.position.copy(SUN_DIR).multiplyScalar(100);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -45;
    sc.right = sc.top = 45;
    sc.near = 1;
    sc.far = 220;
    this.scene.add(this.sun, this.sun.target, this.flashLight, this.sky, this.sea, this.wall, this.clouds, this.particles.points);
    for (const t of m.titans) {
      const v = new TitanView(t, m, quality);
      this.titans.push(v);
      this.scene.add(v.group, v.foamMesh);
    }
    this.tracerLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
    );
    this.tracerLines.frustumCulled = false;
    this.scene.add(this.tracerLines);
    for (const p of m.players) this.ensure(p);

    if (quality === 'high') {
      this.composer = new EffectComposer(r);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.35, 0.95));
      this.composer.addPass(new OutputPass());
    }
  }

  private qStep = 0;
  private pr = 1;
  /**
   * Make drawing cheaper when the device is struggling: bloom off, then shadows off, then no grass,
   * then fewer pixels. Returns false when there is nothing left to lower.
   */
  lowerQuality(): boolean {
    const r = this.renderer;
    this.qStep++;
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      return true;
    }
    if (r.shadowMap.enabled) {
      r.shadowMap.enabled = false;
      this.sun.castShadow = false;
      this.scene.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (mat) mat.needsUpdate = true;
      });
      return true;
    }
    if (this.titans.some((t) => t.grass?.visible)) {
      for (const t of this.titans) if (t.grass) t.grass.visible = false;
      return true;
    }
    const now = r.getPixelRatio();
    if (now > 0.65) {
      this.pr = Math.max(0.6, now * 0.8);
      r.setPixelRatio(this.pr);
      const c = r.domElement;
      this.resize(c.clientWidth, c.clientHeight);
      return true;
    }
    return false;
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
  }

  private ensure(p: Player): Who {
    let w = this.who.get(p.id);
    if (!w) {
      const s = new SoldierView(lookFor(p.avatar), p.id === this.me ? '#d9a400' : CHUTES[p.id % CHUTES.length]);
      this.scene.add(s.group);
      const flash = new THREE.Sprite(muzzleFlashMaterial());
      flash.visible = false;
      flash.renderOrder = 18;
      this.scene.add(flash);
      let tag: THREE.Sprite | null = null;
      if (this.m.mates(this.me, p.id)) {
        tag = textSprite(p.name.slice(0, 12), '#8ce99a', 0.5);
        this.scene.add(tag);
      }
      w = { s, gunId: null, aim: 0, shotT: 9, hurtT: 0, deadT: -1, dead: null, flash, flashT: 0, tag, bar: null };
      this.who.set(p.id, w);
    }
    return w;
  }

  shake(a: number) {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  /** React to what happened in the match this frame. */
  events(evs: Ev[]) {
    for (const e of evs) {
      switch (e.t) {
        case 'shot': {
          const w = WEAPONS[e.w];
          const shooter = this.who.get(e.p);
          const a = new THREE.Vector3(e.x0, e.y0 - 0.25, e.z0);
          const b = new THREE.Vector3(e.x1, e.y1, e.z1);
          const dir = b.clone().sub(a).normalize();
          a.addScaledVector(dir, 0.7);
          if (shooter) {
            shooter.aim = 1.2;
            shooter.shotT = 0;
            shooter.flashT = w.rocket ? 0.09 : 0.05;
            if (shooter.s.group.visible && shooter.gunId) shooter.s.muzzleWorld(a);
          }
          const cam = this.camera.position;
          const near = Math.hypot(a.x - cam.x, a.y - cam.y, a.z - cam.z);
          if (!w.rocket) {
            const len = a.distanceTo(b);
            this.tracers.push({ a, b, len, t: 0, v: w.id === 'sky' ? 600 : 380 });
            // Brass shells flying out of the gun (only close by: they are tiny).
            if (near < 25 && shooter) {
              const yaw = this.m.players[e.p].yaw;
              this.particles.burst(a.x - Math.cos(yaw) * 0.5, a.y, a.z + Math.sin(yaw) * 0.5, '#c9a24a', 1, 2.2, 0.45, 12, 0.6);
            }
          } else this.particles.burst(a.x, a.y, a.z, '#d8d8d8', 14, 3, 1.1, -1, 0.3);
          if (near < 30) {
            this.flashLight.position.copy(a);
            this.flashLight.intensity = Math.max(this.flashLight.intensity, w.rocket ? 30 : 9);
          }
          if (e.hit === 1) {
            // Bullet hits the ground or a wall: a puff of dust and a few sparks.
            this.particles.burst(e.x1, e.y1, e.z1, '#a8987c', 7, 1.6, 0.7, 2, 0.6);
            this.particles.burst(e.x1, e.y1, e.z1, '#ffd98a', 4, 5, 0.18, 6, 0.4);
          }
          if (e.hit === 2) this.particles.burst(e.x1, e.y1, e.z1, '#ffb347', 9, 4.5, 0.25, 4, 0.3);
          if (e.p === this.me) this.shake(w.id === 'sky' || w.id === 'thunder' ? 0.12 : 0.03);
          break;
        }
        case 'hit': {
          const p = this.m.players[e.p];
          const w = this.who.get(e.p);
          if (w) {
            w.s.hurt();
            w.hurtT = 3;
          }
          if (e.by === this.me || e.p === this.me) {
            const color = e.p === this.me ? '#ff6b6b' : e.head ? '#ffd43b' : e.shield ? '#74c0fc' : '#ffffff';
            const s = textSprite(String(e.dmg), color, e.head ? 1.35 : 1);
            s.position.set(p.x + (Math.random() - 0.5) * 0.6, p.y + 2.3, p.z + (Math.random() - 0.5) * 0.6);
            this.scene.add(s);
            this.floaters.push({ s, t: 0.9, vy: 1.8 });
          }
          if (e.p === this.me) this.shake(0.18);
          break;
        }
        case 'ko': {
          const p = this.m.players[e.p];
          const [kx, ky, kz] = e.at ?? [p.x, p.y, p.z];
          this.particles.burst(kx, ky + 1, kz, '#ffd98a', 18, 4, 0.5, 6, 0.6);
          this.particles.burst(kx, ky + 0.3, kz, '#9c907a', 16, 1.5, 1.2, 0.5, 0.4);
          if (e.back) break;
          const w = this.who.get(e.p);
          if (w && w.deadT < 0) {
            w.deadT = 0;
            w.dead = { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
          }
          break;
        }
        case 'boom':
          this.particles.burst(e.x, e.y, e.z, '#ff8a1f', 70, 11, 0.7, 3, 0.5);
          this.particles.burst(e.x, e.y, e.z, '#fff3bf', 40, 7, 0.4, 1, 0.5);
          this.particles.burst(e.x, e.y, e.z, '#5f5a54', 50, 3.5, 2.2, -1.2, 0.9);
          this.particles.burst(e.x, e.y, e.z, '#8a7a62', 30, 6, 1.4, 9, 1.4);
          this.flashLight.position.set(e.x, e.y + 1, e.z);
          this.flashLight.intensity = 120;
          {
            const p = this.m.players[this.me];
            const d = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z);
            this.shake(Math.max(0, 0.9 - d / 40));
          }
          break;
        case 'crate': {
          const c = this.m.crates.find((c) => c.id === e.id);
          if (c) {
            this.titans[c.titan].openCrate(c.id);
            const w = this.m.crateWorld(c);
            this.particles.burst(w.x, w.y + 0.6, w.z, '#ffd43b', 18, 4, 0.7, 6, 0.9);
            this.particles.burst(w.x, w.y + 0.5, w.z, '#8a7350', 22, 3, 0.9, 7, 1.0);
          }
          break;
        }
        case 'cannon': {
          const p = this.m.players[e.p];
          this.particles.burst(p.x, p.y + 1, p.z, '#ffffff', 40, 9, 0.8, -2, 1);
          this.particles.burst(p.x, p.y + 1, p.z, '#ffa94d', 30, 7, 0.6, 0, 1);
          if (e.p === this.me) this.shake(0.5);
          break;
        }
        case 'splash': {
          const p = this.m.players[e.p];
          this.particles.burst(p.x, 0.2, p.z, '#e7f5ff', 40, 6, 0.9, 12, 1.2);
          break;
        }
        case 'land': {
          const p = this.m.players[e.p];
          this.particles.burst(p.x, p.y + 0.1, p.z, '#f1f3f5', 14, 3, 0.5, 2, 0.2);
          break;
        }
        case 'heal': {
          const p = this.m.players[e.p];
          this.particles.burst(p.x, p.y + 1, p.z, e.item === 'med' ? '#69db7c' : '#74c0fc', 30, 2.5, 1, -2, 0.6);
          break;
        }
        case 'dive':
          this.shake(0.25);
          break;
      }
    }
  }

  /** Hide your own body (when the camera is inside it or looking through a scope). */
  hideMe = false;
  private grip: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];

  /** Draw a frame. Camera must already be placed. */
  frame(dt: number) {
    this.time += dt;
    const m = this.m;
    const t = m.time;
    const me = m.players[this.me];
    for (const v of this.titans) {
      v.update(t, dt);
      // "STEER" over the wheel of the Titan you're on (when nobody holds it).
      let sign = false;
      if (me && me.alive && me.mode === 'walk' && me.on === v.t.i && me.drive < 0 && !v.t.drive && (v.t.phase === 'roam' || v.t.phase === 'warn')) {
        const hw = m.helmWorld(v.t.i);
        const dh = Math.hypot(hw.x - me.x, hw.z - me.z);
        sign = dh > 2.6 && dh < 60;
      }
      v.helmSign.visible = sign;
      if (v.t.phase === 'dive' && Math.random() < dt * 30) {
        const a = Math.random() * Math.PI * 2;
        const d = v.t.deck;
        const lx = Math.cos(a) * d.hx;
        const lz = Math.sin(a) * d.hz;
        const c = Math.cos(v.t.yaw);
        const s = Math.sin(v.t.yaw);
        this.particles.burst(v.t.x + lx * c + lz * s, 0.3, v.t.z - lx * s + lz * c, '#e7f5ff', 6, 4, 1, 8, 1.4);
      }
    }
    // Players.
    const over = m.phase === 'over';
    for (const p of m.players) {
      const w = this.ensure(p);
      const g = w.s.group;
      const hideExtras = () => {
        w.flash.visible = false;
        if (w.tag) w.tag.visible = false;
        if (w.bar) w.bar.sprite.visible = false;
      };
      if (p.mode === 'wait') {
        g.visible = false;
        hideExtras();
        continue;
      }
      if (!p.alive) {
        // Knocked out: fall down, then vanish.
        if (w.deadT < 0) {
          w.deadT = 0;
          w.dead = { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
        }
        w.deadT += dt;
        g.visible = w.deadT < 2.6 && !!w.dead;
        if (g.visible && w.dead)
          w.s.update({ ...w.dead, pitch: 0, vx: 0, vz: 0, mode: 'dead', aim: 0, shotT: 9, reload: false, using: false, deadT: w.deadT }, dt, this.time);
        hideExtras();
        continue;
      }
      w.deadT = -1;
      g.visible = !(p.id === this.me && this.hideMe);
      w.aim = Math.max(0, w.aim - dt);
      w.hurtT = Math.max(0, w.hurtT - dt);
      w.shotT += dt;
      const id = p.slots[p.cur]!;
      if (id !== w.gunId) {
        w.gunId = id;
        w.s.setGun(gunModel(id));
      }
      const mode: SoldierMode = over && p.place === 1 ? 'win' : (p.mode as SoldierMode);
      const aiming = w.aim > 0 || p.cmd.zoom;
      const tv = p.drive >= 0 && p.mode === 'walk' && !aiming ? this.titans[p.drive] : undefined;
      w.s.update(
        {
          x: p.x,
          y: p.mode === 'swim' ? p.y - 0.3 : p.y,
          z: p.z,
          // At the wheel: face the way the Titan swims, hands on the wheel.
          yaw: tv ? tv.t.yaw : p.yaw,
          grips: tv ? tv.grips(this.grip) : null,
          pitch: p.pitch,
          vx: p.vx,
          vz: p.vz,
          mode,
          aim: aiming ? 1 : 0,
          shotT: w.shotT,
          reload: p.reloadT > 0,
          using: p.using !== null,
          deadT: 0,
        },
        dt,
        this.time,
      );
      // Muzzle flash.
      if (w.flashT > 0 && g.visible) {
        w.flashT -= dt;
        w.s.muzzleWorld(w.flash.position);
        const big = WEAPONS[id].rocket ? 1.4 : id === 'thunder' || id === 'sky' ? 0.8 : 0.55;
        w.flash.scale.setScalar(big * (0.8 + Math.random() * 0.4));
        w.flash.material.rotation = Math.random() * 6.28;
        w.flash.visible = true;
      } else w.flash.visible = false;
      // Names over squad mates; a health bar over anyone just hit.
      if (w.tag) {
        w.tag.visible = true;
        w.tag.position.set(p.x, p.y + 2.25, p.z);
      }
      if (p.id !== this.me && w.hurtT > 0) {
        if (!w.bar) {
          w.bar = new HpBar();
          this.scene.add(w.bar.sprite);
        }
        w.bar.set(p.hp, p.shield);
        w.bar.sprite.visible = true;
        w.bar.sprite.position.set(p.x, p.y + (w.tag ? 2.5 : 2.2), p.z);
      } else if (w.bar) w.bar.sprite.visible = false;
      if (p.mode === 'drop' && Math.random() < 0.3) this.particles.burst(p.x, p.y + 1.2, p.z, '#ffffff', 1, 0.5, 0.4, -6);
      if (p.mode === 'swim' && Math.random() < dt * 6) this.particles.burst(p.x, 0, p.z, '#e7f5ff', 3, 1.2, 0.5, 4);
      if (p.mode === 'fly' && Math.random() < 0.5) this.particles.burst(p.x, p.y + 0.8, p.z, '#f1f3f5', 2, 1, 0.6, 0);
    }
    // Loot on the ground.
    const live = new Set<number>();
    for (const l of m.loot) {
      if (l.taken) continue;
      if (l.titan >= 0 && m.titans[l.titan].phase === 'gone') continue;
      live.add(l.id);
      let o = this.lootObjs.get(l.id);
      if (!o) {
        o = lootModel(l.what);
        this.lootObjs.set(l.id, o);
        this.scene.add(o);
      }
      const wpos = m.lootWorld(l);
      o.position.set(wpos.x, wpos.y + 0.05, wpos.z);
      const spin = o.children[0];
      if (spin) {
        spin.rotation.y = this.time * 0.8 + l.id;
        spin.position.y = 0.35 + Math.sin(this.time * 2.2 + l.id) * 0.06;
      }
    }
    for (const [id, o] of this.lootObjs)
      if (!live.has(id)) {
        this.scene.remove(o);
        this.lootObjs.delete(id);
      }
    // Rockets.
    const rockets = new Set<number>();
    for (const r of m.rockets) {
      rockets.add(r.id);
      let mesh = this.rocketMeshes.get(r.id);
      if (!mesh) {
        mesh = rocketModel();
        this.rocketMeshes.set(r.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(r.x, r.y, r.z);
      mesh.lookAt(r.x + r.vx, r.y + r.vy, r.z + r.vz);
      this.particles.burst(r.x, r.y, r.z, '#ffb347', 2, 1, 0.15, 0, 0.2);
      this.particles.burst(r.x, r.y, r.z, '#bdbdbd', 2, 0.6, 1.2, -0.5, 0.2);
    }
    for (const [id, mesh] of this.rocketMeshes)
      if (!rockets.has(id)) {
        this.scene.remove(mesh);
        this.rocketMeshes.delete(id);
      }
    // Bullet lines.
    // A short bright streak racing from the gun to where the bullet lands.
    this.tracers = this.tracers.filter((tr) => {
      tr.t += dt;
      return tr.t * tr.v - 7 < tr.len;
    });
    const pos = new Float32Array(this.tracers.length * 6);
    const col = new Float32Array(this.tracers.length * 6);
    const tv = new THREE.Vector3();
    this.tracers.forEach((tr, i) => {
      const head = Math.min(tr.len, tr.t * tr.v + 2);
      const tail = Math.max(0, head - 7);
      const k0 = tail / tr.len;
      const k1 = head / tr.len;
      tv.lerpVectors(tr.a, tr.b, k0);
      pos.set([tv.x, tv.y, tv.z], i * 6);
      tv.lerpVectors(tr.a, tr.b, k1);
      pos.set([tv.x, tv.y, tv.z], i * 6 + 3);
      col.set([TRACER.r * 0.15, TRACER.g * 0.15, TRACER.b * 0.15, TRACER.r * 2.2, TRACER.g * 2.2, TRACER.b * 2.2], i * 6);
    });
    const tg = this.tracerLines.geometry;
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // Floating damage numbers.
    this.floaters = this.floaters.filter((f) => {
      f.t -= dt;
      f.s.position.y += f.vy * dt;
      f.s.material.opacity = Math.min(1, f.t * 3);
      if (f.t <= 0) {
        this.scene.remove(f.s);
        f.s.material.map?.dispose();
        f.s.material.dispose();
        return false;
      }
      return true;
    });

    this.particles.update(dt);
    (this.sea.material as THREE.ShaderMaterial).uniforms.time.value = this.time;
    (this.sky.material as THREE.ShaderMaterial).uniforms.time.value = this.time;
    this.flashLight.intensity *= Math.exp(-dt * 30);
    (this.wall.material as THREE.ShaderMaterial).uniforms.time.value = this.time;
    const cam = this.camera.position;
    this.sea.position.set(Math.round(cam.x / 13.33) * 13.33, 0, Math.round(cam.z / 13.33) * 13.33);
    this.sky.position.copy(cam);
    // Clouds fade out once you are low down.
    this.clouds.visible = cam.y > 30;
    // Shadows follow you.
    this.sun.position.set(me.x + SUN_DIR.x * 100, me.y + SUN_DIR.y * 100, me.z + SUN_DIR.z * 100);
    this.sun.target.position.set(me.x, me.y, me.z);

    if (this.shakeAmt > 0.002) {
      const s = this.shakeAmt;
      cam.x += (Math.random() - 0.5) * s;
      cam.y += (Math.random() - 0.5) * s;
      cam.z += (Math.random() - 0.5) * s;
      this.shakeAmt *= Math.exp(-dt * 9);
    }
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Where a world point lands on screen (0..1), or null if behind the camera. */
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1) return null;
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  dispose() {
    for (const w of this.who.values()) w.bar?.dispose();
    this.scene.environment?.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.composer?.dispose();
    this.renderer.dispose();
  }
}

/* ---------------- the camera ---------------- */

/**
 * Over-the-shoulder camera like the big shooters: behind you and a little to the right. When you
 * aim with a sniper it moves into your eyes and zooms in.
 */
export class ShoulderCam {
  yaw = 0;
  pitch = -0.1;
  zoom = 0;
  /** True when the camera is squeezed up against you (so your body is hidden). */
  close = false;
  private driveK = 0;
  private sprintK = 0;
  private pos = new THREE.Vector3();
  private ready = false;

  place(cam: THREE.PerspectiveCamera, m: Match, p: Player, dt: number, scoped: number) {
    if (!isFinite(this.yaw)) this.yaw = 0;
    if (!isFinite(this.pitch)) this.pitch = 0;
    this.pitch = Math.max(-1.3, Math.min(1.25, this.pitch));
    this.zoom += ((scoped > 0 ? 1 : 0) - this.zoom) * Math.min(1, dt * 12);
    const z = this.zoom;
    const air = p.mode === 'drop' || p.mode === 'glide' || p.mode === 'fly';
    // At a Titan's wheel: further back and higher, to see where you're going.
    const driving = p.drive >= 0 && p.mode === 'walk';
    this.driveK += ((driving ? 1 : 0) - this.driveK) * Math.min(1, dt * 3);
    const dk = this.driveK;
    const dist = ((air ? 7.5 : p.mode === 'swim' ? 4.8 : 4.4) + dk * 3.6) * (1 - z);
    const side = (air ? 0 : 0.85 * (1 - dk)) * (1 - z);
    let up = ((air ? 1.4 : 0.6) + dk * 1.1) * (1 - z);
    // Sprinting: the view widens a little, so speed feels like speed.
    const fast = p.mode === 'walk' && !driving && Math.hypot(p.vx, p.vz) > 9 ? 1 : 0;
    this.sprintK += (fast - this.sprintK) * Math.min(1, dt * 4);
    const eye = new THREE.Vector3(p.x, p.y + EYE + (p.mode === 'swim' ? -0.2 : 0), p.z);
    const fwd = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const back = fwd.clone().multiplyScalar(-1);
    // Never put the camera on the far side of a wall or ceiling from you.
    const clear = (from: THREE.Vector3, to: THREE.Vector3) => {
      const v = to.clone().sub(from);
      const len = v.length();
      if (len < 1e-3) return to;
      v.divideScalar(len);
      const hit = m.cast(from, v, len + 0.25, p.id, false, false);
      return hit ? from.clone().addScaledVector(v, Math.max(0, hit.t - 0.25)) : to;
    };
    let pivot = clear(eye, eye.clone().addScaledVector(right, side).add(new THREE.Vector3(0, up, 0)));
    let d = dist;
    if (d > 0.3) {
      // Pull the camera in front of walls and hills; if that gets too close, lift it up instead.
      const room = (pv: THREE.Vector3) => {
        const hit = m.cast(pv, back, dist + 0.3, p.id, false, false);
        return hit ? Math.max(0.2, hit.t - 0.3) : dist;
      };
      d = room(pivot);
      for (let k = 0; k < 3 && d < 1.8; k++) {
        const higher = clear(pivot, pivot.clone().add(new THREE.Vector3(0, 0.9, 0)));
        if (higher.y - pivot.y < 0.3) break;
        up += higher.y - pivot.y;
        const d2 = room(higher);
        if (d2 > d) {
          d = d2;
          pivot = higher;
        }
      }
      this.close = d < 1.2 && z < 0.5;
    } else this.close = false;
    const want = pivot.clone().addScaledVector(fwd, -d);
    const g = m.support(want.x, want.z, want.y + 0.3);
    if (g.h !== NO_LAND && want.y < g.h + 0.4) want.y = g.h + 0.4;
    if (want.y < 0.4) want.y = 0.4;
    if (!this.ready) {
      this.pos.copy(want);
      this.ready = true;
    }
    // Follow smoothly side to side but stay tight when aiming.
    if (!isFinite(want.x + want.y + want.z)) return;
    if (!isFinite(this.pos.x + this.pos.y + this.pos.z)) this.pos.copy(want);
    this.pos.lerp(want, 1 - Math.exp(-dt * (z > 0.5 ? 40 : 22)));
    cam.position.copy(this.pos);
    cam.lookAt(this.pos.clone().add(fwd));
    const fov = (70 + this.sprintK * 7) / (1 + z * ((scoped || 1) - 1));
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  /** Looking down at the sea from high above (while choosing where to drop). */
  overview(cam: THREE.PerspectiveCamera, time: number, focus: { x: number; z: number } | null) {
    const a = time * 0.06;
    const fx = focus?.x ?? 0;
    const fz = focus?.z ?? 0;
    cam.position.set(fx * 0.5 + Math.sin(a) * 210, 210, fz * 0.5 + Math.cos(a) * 210);
    cam.lookAt(fx * 0.5, 0, fz * 0.5);
    if (cam.fov !== 60) {
      cam.fov = 60;
      cam.updateProjectionMatrix();
    }
    this.ready = false;
  }

  /** Forward direction of the camera. */
  dir(): { x: number; y: number; z: number } {
    return { x: Math.sin(this.yaw) * Math.cos(this.pitch), y: Math.sin(this.pitch), z: Math.cos(this.yaw) * Math.cos(this.pitch) };
  }
}
