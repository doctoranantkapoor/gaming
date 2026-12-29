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
import { CharacterView, Particles } from '../three/world';
import { EYE, WEAPONS, type Ev, type Match, type Player, type What } from './sim';
import { NO_LAND, SEA_R, deckAt, fbm, titanLift, type Deck, type Kind, type Titan } from './world';

export type Quality = 'high' | 'low';

const SEA_COLOR = new THREE.Color('#1aa3c9');
const SKY_TOP = new THREE.Color('#3d8bff');
const SKY_LOW = new THREE.Color('#bfe9ff');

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
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", system-ui, sans-serif';
const iconTex = new Map<string, THREE.Texture>();
function iconTexture(icon: string, ring: string) {
  const key = icon + ring;
  let t = iconTex.get(key);
  if (!t) {
    t = canvasTexture(128, 128, (g) => {
      const grd = g.createRadialGradient(64, 64, 10, 64, 64, 62);
      grd.addColorStop(0, 'rgba(255,255,255,0.95)');
      grd.addColorStop(0.7, ring);
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(64, 64, 62, 0, Math.PI * 2);
      g.fill();
      g.font = `64px ${EMOJI_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(icon, 64, 68);
    });
    iconTex.set(key, t);
  }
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
function lootLook(w: What): { icon: string; ring: string } {
  if ('w' in w) {
    const wp = WEAPONS[w.w];
    return { icon: wp.icon, ring: wp.tier >= 3 ? 'rgba(255,196,0,0.85)' : wp.tier === 2 ? 'rgba(160,110,255,0.8)' : 'rgba(80,170,255,0.8)' };
  }
  if ('item' in w) return w.item === 'med' ? { icon: '🩹', ring: 'rgba(80,230,140,0.8)' } : { icon: '🛡️', ring: 'rgba(80,200,255,0.8)' };
  return { icon: '📦', ring: 'rgba(255,170,60,0.8)' };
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

class TitanView {
  readonly group = new THREE.Group();
  readonly deckMat: THREE.MeshStandardMaterial;
  private parts: Part[] = [];
  private crateMesh: THREE.InstancedMesh;
  private crateIds: number[] = [];
  private cannonRings: THREE.Mesh[] = [];
  private warnSign: THREE.Sprite;
  private foam: THREE.Mesh;
  private glowMats: THREE.MeshStandardMaterial[] = [];

  constructor(
    readonly t: Titan,
    m: Match,
    q: Quality,
  ) {
    const d = t.deck;
    const k = d.kind;
    this.deckMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: q === 'low' });
    const deck = new THREE.Mesh(deckGeometry(d), this.deckMat);
    deck.receiveShadow = q === 'high';
    deck.castShadow = false;
    this.group.add(deck);

    // The creature's body under the land.
    const bodyMat = std(k.colors.body, { roughness: 0.6 });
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
    this.crateMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.8, 0.8), crateMaterial(), Math.max(1, crates.length));
    const mtx = new THREE.Matrix4();
    crates.forEach((c, i) => {
      mtx.makeRotationY((c.x * 7 + c.z) % 3);
      mtx.setPosition(c.x, c.y + 0.4, c.z);
      this.crateMesh.setMatrixAt(i, mtx);
    });
    this.crateMesh.count = crates.length;
    this.crateMesh.castShadow = q === 'high';
    this.group.add(this.crateMesh);

    // Cannons.
    const metal = std(0x50586a, { metalness: 0.6, roughness: 0.35 });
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
      g.add(base, barrel, mouth, ring);
      // Point the barrel outwards from the middle.
      g.rotation.y = Math.atan2(c.x, c.z);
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
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: typeof d.obstacles, place: (o: (typeof d.obstacles)[0], i: number) => [number, number, number, number, number, number, number]) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((o, i) => {
        const [x, y, z, sx, sy, sz, ry] = place(o, i);
        quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
        mtx.compose(p.set(x, y, z), quat, s.set(sx, sy, sz));
        im.setMatrixAt(i, mtx);
      });
      im.castShadow = q === 'high';
      im.receiveShadow = q === 'high';
      this.group.add(im);
    };
    const rot = (o: { x: number; z: number }) => (o.x * 13.1 + o.z * 7.7) % 6.28;
    const trunkMat = std(0x7a5230);
    for (const [kind, list] of byKind) {
      switch (kind) {
        case 'tree':
          inst(new THREE.CylinderGeometry(0.3, 0.45, 1, 8), trunkMat, list, (o) => [o.x, o.y + o.h * 0.25, o.z, 1, o.h * 0.5, 1, 0]);
          inst(new THREE.IcosahedronGeometry(1, 1), std(k.colors.top2, { roughness: 0.8, flatShading: true }), list, (o) => [o.x, o.y + o.h * 0.68, o.z, 2.2, o.h * 0.34, 2.2, rot(o)]);
          inst(new THREE.IcosahedronGeometry(1, 1), std(k.colors.top, { roughness: 0.8, flatShading: true }), list, (o) => [o.x + 0.5, o.y + o.h * 0.88, o.z - 0.3, 1.4, o.h * 0.2, 1.4, rot(o)]);
          break;
        case 'pine':
          inst(new THREE.CylinderGeometry(0.25, 0.4, 1, 8), trunkMat, list, (o) => [o.x, o.y + o.h * 0.2, o.z, 1, o.h * 0.4, 1, 0]);
          inst(new THREE.ConeGeometry(1, 1, 9), std(0x2f6b4f, { flatShading: true }), list, (o) => [o.x, o.y + o.h * 0.5, o.z, 1.9, o.h * 0.55, 1.9, rot(o)]);
          inst(new THREE.ConeGeometry(1, 1, 9), std(0xf4f8ff, { flatShading: true }), list, (o) => [o.x, o.y + o.h * 0.82, o.z, 1.2, o.h * 0.35, 1.2, rot(o)]);
          break;
        case 'palm':
          inst(new THREE.CylinderGeometry(0.22, 0.38, 1, 8), std(0x9c7a4b), list, (o) => [o.x, o.y + o.h * 0.45, o.z, 1, o.h * 0.9, 1, 0]);
          for (let f = 0; f < 5; f++)
            inst(new THREE.ConeGeometry(0.7, 1, 4), std(0x2fae4e, { flatShading: true, side: THREE.DoubleSide }), list, (o) => {
              const a = (f / 5) * Math.PI * 2 + rot(o);
              return [o.x + Math.sin(a) * 1.4, o.y + o.h * 0.92, o.z + Math.cos(a) * 1.4, 0.8, 3.4, 0.25, a];
            });
          break;
        case 'cactus':
          inst(new THREE.CapsuleGeometry(0.55, 1, 4, 10), std(0x3fa35a), list, (o) => [o.x, o.y + o.h * 0.35, o.z, 1, o.h * 0.35, 1, 0]);
          inst(new THREE.CapsuleGeometry(0.35, 1, 4, 8), std(0x3fa35a), list, (o) => [o.x + 0.9, o.y + o.h * 0.45, o.z, 1, o.h * 0.18, 1, 0]);
          break;
        case 'crystal': {
          const mat = std(k.colors.glow, { emissive: k.colors.glow, emissiveIntensity: 1.2, roughness: 0.2, metalness: 0.2, flatShading: true });
          this.glowMats.push(mat);
          inst(new THREE.OctahedronGeometry(1), mat, list, (o) => [o.x, o.y + o.h * 0.4, o.z, 0.9, o.h * 0.45, 0.9, rot(o)]);
          inst(new THREE.OctahedronGeometry(1), mat, list, (o) => [o.x + 0.8, o.y + o.h * 0.2, o.z + 0.4, 0.5, o.h * 0.22, 0.5, rot(o) + 1]);
          break;
        }
        case 'rock':
          inst(new THREE.DodecahedronGeometry(1, 0), std(k.colors.rock, { flatShading: true, roughness: 0.95 }), list, (o) => [o.x, o.y + o.h * 0.35, o.z, o.r, o.h * 0.75, o.r * 0.9, rot(o)]);
          break;
        case 'house':
        case 'tower': {
          for (const o of list) {
            const g = new THREE.Group();
            g.position.set(o.x, o.y, o.z);
            const walls = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), std(o.kind === 'tower' ? 0xf3e3c3 : 0xfbf3e4));
            walls.position.y = o.h / 2;
            walls.castShadow = walls.receiveShadow = q === 'high';
            const roof = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 4), std(o.color, { roughness: 0.55, flatShading: true }));
            roof.rotation.y = Math.PI / 4;
            roof.scale.set(o.w * 0.78, o.kind === 'tower' ? 5 : 2.4, o.d * 0.78);
            roof.position.y = o.h + roof.scale.y / 2;
            roof.castShadow = q === 'high';
            const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.2, 0.12), std(0x6b4226));
            door.position.set(0, 1.1, o.d / 2 + 0.03);
            g.add(walls, roof, door);
            const win = std(0xbfe8ff, { emissive: 0x4fa3ff, emissiveIntensity: 0.25, roughness: 0.15 });
            for (const sx of [-1, 1]) {
              const w = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.12), win);
              w.position.set(sx * o.w * 0.28, o.h * 0.6, o.d / 2 + 0.03);
              const w2 = w.clone();
              w2.position.set(sx * o.w * 0.28, o.h * 0.6, -o.d / 2 - 0.03);
              g.add(w, w2);
            }
            if (o.kind === 'tower') {
              const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4, 6), std(0x888888));
              pole.position.y = o.h + 6.5;
              const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.4), std(0xff3366, { side: THREE.DoubleSide }));
              flag.position.set(1.2, o.h + 7.8, 0);
              g.add(pole, flag);
            }
            this.group.add(g);
          }
          break;
        }
      }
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

/** The land on a Titan's back as a mesh, coloured by height and steepness. */
function deckGeometry(d: Deck): THREE.BufferGeometry {
  const k = d.kind;
  const { nx, nz, hx, hz } = d;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const land = new Uint8Array(nx * nz);
  const cTop = new THREE.Color(k.colors.top);
  const cTop2 = new THREE.Color(k.colors.top2);
  const cRock = new THREE.Color(k.colors.rock);
  const cRim = new THREE.Color(k.colors.rim);
  const c = new THREE.Color();
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const n = j * nx + i;
      let x = -hx + i;
      let z = -hz + j;
      let h = d.h[n];
      if (h === NO_LAND) {
        // Pull outside points onto the edge, so the edge is a smooth curve.
        const e = Math.sqrt((x / hx) ** 2 + (z / hz) ** 2) || 1;
        x /= e;
        z /= e;
        h = 0.95;
      } else land[n] = 1;
      pos.set([x, h, z], n * 3);
      const slope = Math.max(Math.abs(deckAt(d, x + 1, z) - deckAt(d, x - 1, z)), Math.abs(deckAt(d, x, z + 1) - deckAt(d, x, z - 1))) / 2;
      const e = (x / hx) ** 2 + (z / hz) ** 2;
      c.copy(cTop).lerp(cTop2, fbm(x / 9, z / 9, 77) * 0.5 + 0.5);
      if (slope > 0.8 && slope < 50) c.lerp(cRock, Math.min(1, (slope - 0.8) * 1.4));
      if (e > 0.8) c.lerp(cRim, Math.min(1, (e - 0.8) * 6));
      col.set([c.r, c.g, c.b], n * 3);
    }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const cc = a + nx;
      const dd = cc + 1;
      if (!(land[a] || land[b] || land[cc] || land[dd])) continue;
      idx.push(a, cc, b, b, cc, dd);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

let crateMat: THREE.MeshStandardMaterial | null = null;
function crateMaterial() {
  if (crateMat) return crateMat;
  const tex = canvasTexture(128, 128, (g) => {
    const grd = g.createLinearGradient(0, 0, 128, 128);
    grd.addColorStop(0, '#3f7cff');
    grd.addColorStop(1, '#7a3cff');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#ffd43b';
    g.lineWidth = 12;
    g.strokeRect(6, 6, 116, 116);
    g.fillStyle = '#ffd43b';
    g.font = '900 64px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('?', 64, 70);
  });
  crateMat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0x2a1a66, emissiveIntensity: 0.6, emissiveMap: tex, roughness: 0.4 });
  return crateMat;
}

/* ---------------- the sea ---------------- */

function makeSea() {
  const geo = new THREE.PlaneGeometry(1600, 1600, 120, 120);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    fog: true,
    transparent: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        time: { value: 0 },
        deep: { value: new THREE.Color('#0b5f8a') },
        shallow: { value: SEA_COLOR.clone() },
        sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
      },
    ]),
    vertexShader: /* glsl */ `
      uniform float time;
      varying vec3 vW;
      varying vec3 vN;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        float a = sin(w.x * 0.05 + time * 0.9) * 0.35 + sin(w.z * 0.07 + time * 1.1) * 0.25 + sin((w.x + w.z) * 0.13 + time * 1.7) * 0.12;
        w.y += a;
        float dx = cos(w.x * 0.05 + time * 0.9) * 0.0175 + cos((w.x + w.z) * 0.13 + time * 1.7) * 0.0156;
        float dz = cos(w.z * 0.07 + time * 1.1) * 0.0175 + cos((w.x + w.z) * 0.13 + time * 1.7) * 0.0156;
        vN = normalize(vec3(-dx, 1.0, -dz));
        vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 deep;
      uniform vec3 shallow;
      uniform vec3 sunDir;
      varying vec3 vW;
      varying vec3 vN;
      #include <fog_pars_fragment>
      void main() {
        vec3 v = normalize(cameraPosition - vW);
        vec3 n = normalize(vN + vec3(sin(vW.x * 0.9 + time * 2.0) * 0.04, 0.0, cos(vW.z * 0.8 + time * 1.7) * 0.04));
        float fres = pow(1.0 - max(dot(v, n), 0.0), 3.0);
        vec3 col = mix(shallow, deep, clamp(fres * 1.4, 0.0, 1.0));
        col = mix(col, vec3(0.75, 0.9, 1.0), fres * 0.45);
        vec3 h = normalize(v + sunDir);
        col += vec3(1.0, 0.95, 0.8) * pow(max(dot(n, h), 0.0), 180.0) * 1.6;
        float sparkle = step(0.985, fract(sin(dot(floor(vW.xz * 1.5), vec2(12.9898, 78.233)) + floor(time * 3.0)) * 43758.5453));
        col += sparkle * 0.25 * (1.0 - fres);
        gl_FragColor = vec4(col, 0.94);
        #include <fog_fragment>
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

function makeSky() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: SKY_TOP }, low: { value: SKY_LOW }, sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 top; uniform vec3 low; uniform vec3 sunDir; varying vec3 vP;
        void main() {
          vec3 d = normalize(vP);
          float h = clamp(d.y * 1.6 + 0.1, 0.0, 1.0);
          vec3 col = mix(low, top, pow(h, 0.7));
          float s = max(dot(d, sunDir), 0.0);
          col += vec3(1.0, 0.92, 0.75) * (smoothstep(0.9985, 0.9993, s) * 2.5 + pow(s, 30.0) * 0.4);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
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

function makeGun(color: string) {
  const g = new THREE.Group();
  const mat = std(0x2b2f3a, { metalness: 0.5, roughness: 0.35 });
  const accent = std(color, { emissive: color, emissiveIntensity: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.6), mat);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.05, 0.4), accent);
  glow.position.y = 0.06;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.1), mat);
  grip.position.set(0, -0.14, -0.15);
  g.add(body, glow, grip);
  return g;
}
function makeGlider(color: string) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 1.1);
  shape.lineTo(1.9, -0.6);
  shape.lineTo(0, -0.25);
  shape.lineTo(-1.9, -0.6);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, std(color, { side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.25 }));
  m.position.y = 2.3;
  return m;
}

interface Who {
  char: CharacterView;
  gun: THREE.Group;
  gunId: string;
  glider: THREE.Mesh;
  aim: number;
  hurtT: number;
}

interface Tracer {
  a: THREE.Vector3;
  b: THREE.Vector3;
  c: THREE.Color;
  t: number;
}

/* ---------------- the whole view ---------------- */

export class TitanView3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 1400);
  private composer: EffectComposer | null = null;
  private sea = makeSea();
  private sky = makeSky();
  private wall = makeWall();
  private clouds = makeClouds();
  private sun = new THREE.DirectionalLight('#fff3dd', 2.4);
  private titans: TitanView[] = [];
  private who = new Map<number, Who>();
  private lootSprites = new Map<number, THREE.Sprite>();
  private rocketMeshes = new Map<number, THREE.Mesh>();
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
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'high', powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 1.75 : 1.2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.08;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = quality === 'high';
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.fog = new THREE.Fog(SKY_LOW.clone().lerp(SEA_COLOR, 0.15), 160, 760);
    this.scene.add(new THREE.HemisphereLight('#dff2ff', '#3a6f5a', 1.25));
    this.sun.position.set(40, 80, 30);
    this.sun.castShadow = quality === 'high';
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -45;
    sc.right = sc.top = 45;
    sc.near = 1;
    sc.far = 220;
    this.scene.add(this.sun, this.sun.target, this.sky, this.sea, this.wall, this.clouds, this.particles.points);
    for (const t of m.titans) {
      const v = new TitanView(t, m, quality);
      this.titans.push(v);
      this.scene.add(v.group, v.foamMesh);
    }
    this.tracerLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    this.tracerLines.frustumCulled = false;
    this.scene.add(this.tracerLines);
    for (const p of m.players) this.ensure(p);

    if (quality === 'high') {
      this.composer = new EffectComposer(r);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.4, 0.92));
      this.composer.addPass(new OutputPass());
    }
  }

  private qStep = 0;
  private pr = 1;
  /**
   * Make drawing cheaper when the device is struggling: bloom off, then shadows off, then fewer
   * pixels. Returns false when there is nothing left to lower.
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
      const char = new CharacterView(p.avatar, p.name, p.id === this.me);
      if (p.id === this.me) char.showName(false);
      const gun = makeGun('#7df9ff');
      const glider = makeGlider(p.id === this.me ? '#ffd43b' : ['#ff6b6b', '#4dabf7', '#69db7c', '#da77f2', '#ffa94d'][p.id % 5]);
      glider.visible = false;
      char.group.add(gun, glider);
      this.scene.add(char.group);
      w = { char, gun, gunId: 'zapper', glider, aim: 0, hurtT: 0 };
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
          if (shooter) shooter.aim = 0.7;
          // Start the line a little in front of the gun.
          const a = new THREE.Vector3(e.x0, e.y0 - 0.25, e.z0);
          const b = new THREE.Vector3(e.x1, e.y1, e.z1);
          const dir = b.clone().sub(a).normalize();
          a.addScaledVector(dir, 0.7);
          if (!w.rocket) this.tracers.push({ a, b, c: new THREE.Color(w.color), t: w.id === 'sky' ? 0.25 : 0.09 });
          this.particles.burst(a.x, a.y, a.z, w.color, 4, 2, 0.12, 0);
          if (e.hit === 1) this.particles.burst(e.x1, e.y1, e.z1, '#ffe8a3', 6, 3, 0.35, 6);
          if (e.hit === 2) this.particles.burst(e.x1, e.y1, e.z1, '#ffffff', 8, 4, 0.3, 4);
          if (e.p === this.me) this.shake(w.id === 'sky' || w.id === 'thunder' ? 0.12 : 0.03);
          break;
        }
        case 'hit': {
          const p = this.m.players[e.p];
          const w = this.who.get(e.p);
          if (w) {
            w.char.hurt();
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
          this.particles.burst(p.x, p.y + 1, p.z, '#ffd43b', 40, 7, 1.1, 7, 0.8);
          this.particles.burst(p.x, p.y + 1, p.z, '#ff6bd6', 30, 6, 1, 7, 0.8);
          this.particles.burst(p.x, p.y + 1, p.z, '#4dabf7', 30, 6, 1, 7, 0.8);
          const w = this.who.get(e.p);
          if (w) w.char.group.visible = false;
          break;
        }
        case 'boom':
          this.particles.burst(e.x, e.y, e.z, '#ff922b', 70, 12, 0.9, 3, 0.5);
          this.particles.burst(e.x, e.y, e.z, '#fff3bf', 40, 7, 0.6, 1, 0.5);
          this.particles.burst(e.x, e.y, e.z, '#868e96', 30, 4, 1.4, -1, 0.8);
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
            this.particles.burst(w.x, w.y + 0.6, w.z, '#ffd43b', 26, 5, 0.8, 6, 0.9);
            this.particles.burst(w.x, w.y + 0.6, w.z, '#9775fa', 18, 4, 0.8, 6, 0.9);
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

  /** Draw a frame. Camera must already be placed. */
  frame(dt: number) {
    this.time += dt;
    const m = this.m;
    const t = m.time;
    for (const v of this.titans) {
      v.update(t, dt);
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
    for (const p of m.players) {
      const w = this.ensure(p);
      const g = w.char.group;
      if (!p.alive || p.mode === 'wait') {
        g.visible = false;
        continue;
      }
      g.visible = !(p.id === this.me && this.hideMe);
      w.aim = Math.max(0, w.aim - dt);
      w.hurtT = Math.max(0, w.hurtT - dt);
      const id = p.slots[p.cur]!;
      if (id !== w.gunId) {
        w.gunId = id;
        g.remove(w.gun);
        w.gun = makeGun(WEAPONS[id].color);
        g.add(w.gun);
      }
      const ground = p.mode === 'walk';
      w.char.update(
        {
          x: p.x,
          y: p.mode === 'swim' ? p.y - 0.35 : p.y,
          z: p.z,
          yaw: p.yaw,
          speed: Math.hypot(p.vx, p.vz),
          onGround: ground || p.mode === 'swim',
          attacking: w.aim > 0 || p.cmd.zoom,
          stunned: false,
          hp: p.id !== this.me && w.hurtT > 0 ? p.hp : undefined,
          glow: p.using !== null,
        },
        dt,
        this.time,
      );
      // The gun sits in the right hand, pointing where you aim.
      const sx = Math.sin(p.yaw);
      const cz = Math.cos(p.yaw);
      w.gun.position.set(-cz * 0.42 + sx * 0.38, 1.15, sx * 0.42 + cz * 0.38);
      w.gun.rotation.set(-p.pitch * (w.aim > 0 ? 1 : 0.3), p.yaw, 0, 'YXZ');
      w.gun.visible = p.mode !== 'drop' && p.mode !== 'glide' && !p.using;
      w.glider.visible = p.mode === 'glide';
      w.glider.rotation.set(0, p.yaw, Math.sin(this.time * 3 + p.id) * 0.08, 'YXZ');
      if (p.mode === 'fly' && Math.random() < 0.6) this.particles.burst(p.x, p.y + 0.8, p.z, '#ffd8a8', 2, 1, 0.5, 0);
      if (p.mode === 'drop' && Math.random() < 0.3) this.particles.burst(p.x, p.y + 1.6, p.z, '#ffffff', 1, 0.5, 0.4, -6);
      if (p.mode === 'swim' && Math.random() < dt * 6) this.particles.burst(p.x, 0, p.z, '#e7f5ff', 3, 1.2, 0.5, 4);
    }
    // Loot on the ground.
    const live = new Set<number>();
    for (const l of m.loot) {
      if (l.taken) continue;
      if (l.titan >= 0 && m.titans[l.titan].phase === 'gone') continue;
      live.add(l.id);
      let s = this.lootSprites.get(l.id);
      if (!s) {
        const look = lootLook(l.what);
        s = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(look.icon, look.ring), transparent: true, depthWrite: false, toneMapped: false }));
        s.scale.set(1.1, 1.1, 1);
        this.lootSprites.set(l.id, s);
        this.scene.add(s);
      }
      const wpos = m.lootWorld(l);
      s.position.set(wpos.x, wpos.y + 0.75 + Math.sin(this.time * 3 + l.id) * 0.12, wpos.z);
    }
    for (const [id, s] of this.lootSprites)
      if (!live.has(id)) {
        this.scene.remove(s);
        s.material.dispose();
        this.lootSprites.delete(id);
      }
    // Rockets.
    const rockets = new Set<number>();
    for (const r of m.rockets) {
      rockets.add(r.id);
      let mesh = this.rocketMeshes.get(r.id);
      if (!mesh) {
        mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.6, 4, 8), std(0xff6b6b, { emissive: 0xff3b3b, emissiveIntensity: 1.2 }));
        this.rocketMeshes.set(r.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(r.x, r.y, r.z);
      mesh.lookAt(r.x + r.vx, r.y + r.vy, r.z + r.vz);
      mesh.rotateX(Math.PI / 2);
      this.particles.burst(r.x, r.y, r.z, '#ffa94d', 3, 1, 0.4, -1);
    }
    for (const [id, mesh] of this.rocketMeshes)
      if (!rockets.has(id)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.rocketMeshes.delete(id);
      }
    // Bullet lines.
    this.tracers = this.tracers.filter((tr) => (tr.t -= dt) > 0);
    const pos = new Float32Array(this.tracers.length * 6);
    const col = new Float32Array(this.tracers.length * 6);
    this.tracers.forEach((tr, i) => {
      pos.set([tr.a.x, tr.a.y, tr.a.z, tr.b.x, tr.b.y, tr.b.z], i * 6);
      const k = Math.min(1, tr.t * 12);
      col.set([tr.c.r * k * 0.4, tr.c.g * k * 0.4, tr.c.b * k * 0.4, tr.c.r * k * 1.4, tr.c.g * k * 1.4, tr.c.b * k * 1.4], i * 6);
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
    (this.wall.material as THREE.ShaderMaterial).uniforms.time.value = this.time;
    const cam = this.camera.position;
    this.sea.position.set(Math.round(cam.x / 13.33) * 13.33, 0, Math.round(cam.z / 13.33) * 13.33);
    this.sky.position.copy(cam);
    // Clouds fade out once you are low down.
    this.clouds.visible = cam.y > 30;
    // Shadows follow you.
    const me = m.players[this.me];
    this.sun.position.set(me.x + 40, me.y + 80, me.z + 30);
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
    for (const w of this.who.values()) w.char.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    crateMat = null;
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
  private pos = new THREE.Vector3();
  private ready = false;

  place(cam: THREE.PerspectiveCamera, m: Match, p: Player, dt: number, scoped: number) {
    if (!isFinite(this.yaw)) this.yaw = 0;
    if (!isFinite(this.pitch)) this.pitch = 0;
    this.pitch = Math.max(-1.3, Math.min(1.25, this.pitch));
    this.zoom += ((scoped > 0 ? 1 : 0) - this.zoom) * Math.min(1, dt * 12);
    const z = this.zoom;
    const air = p.mode === 'drop' || p.mode === 'glide' || p.mode === 'fly';
    const dist = (air ? 7.5 : p.mode === 'swim' ? 4.8 : 4.4) * (1 - z);
    const side = (air ? 0 : 0.85) * (1 - z);
    let up = (air ? 1.4 : 0.6) * (1 - z);
    const eye = new THREE.Vector3(p.x, p.y + EYE + (p.mode === 'swim' ? -0.2 : 0), p.z);
    const fwd = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const back = fwd.clone().multiplyScalar(-1);
    let pivot = eye.clone().addScaledVector(right, side).add(new THREE.Vector3(0, up, 0));
    let d = dist;
    if (d > 0.3) {
      // Pull the camera in front of walls and hills; if that gets too close, lift it up instead.
      const room = (pv: THREE.Vector3) => {
        const hit = m.cast(pv, back, dist + 0.3, p.id, false, false);
        return hit ? Math.max(0.2, hit.t - 0.3) : dist;
      };
      d = room(pivot);
      for (let k = 0; k < 3 && d < 1.8; k++) {
        up += 0.9;
        const higher = eye.clone().addScaledVector(right, side).add(new THREE.Vector3(0, up, 0));
        const d2 = room(higher);
        if (d2 > d) {
          d = d2;
          pivot = higher;
        }
      }
      this.close = d < 1.2 && z < 0.5;
    } else this.close = false;
    const want = pivot.clone().addScaledVector(fwd, -d);
    const g = m.support(want.x, want.z);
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
    const fov = 70 / (1 + z * ((scoped || 1) - 1));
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
