import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HELMET_FIGURES, drawFace, humanParts, type Avatar, type FigureId } from '../game/avatar';
import { buildLevel, isSolid, type Level } from '../game/engine';
import { ANSWER_COLORS, B, COLOR_BLOCKS, THEMES, isSolidChar, type GameDef, type Theme, type ThemeId, type Weather } from '../game/types';
import { PALETTES, Scenery, buildDecor, buildUnderside, groundMaterials, hazardTextures, plasticTexture } from './scenery';

export type Quality = 'high' | 'low';

/* ------------------------------------------------------------------ */
/* textures                                                            */
/* ------------------------------------------------------------------ */

function canvasTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function padTopTexture(letter: string) {
  return canvasTex(128, (ctx, s) => {
    ctx.fillStyle = ANSWER_COLORS[letter];
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = `900 ${s * 0.62}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, s / 2, s / 2 + s * 0.04);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = s * 0.05;
    ctx.strokeRect(s * 0.06, s * 0.06, s * 0.88, s * 0.88);
  });
}

let arrowTex: THREE.Texture | null = null;
function jumpPadTexture() {
  return (arrowTex ??= canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#0b3d2e';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#39ff88';
    for (const y of [0.22, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(s * 0.2, s * (y + 0.25));
      ctx.lineTo(s * 0.5, s * y);
      ctx.lineTo(s * 0.8, s * (y + 0.25));
      ctx.lineTo(s * 0.68, s * (y + 0.3));
      ctx.lineTo(s * 0.5, s * (y + 0.15));
      ctx.lineTo(s * 0.32, s * (y + 0.3));
      ctx.closePath();
      ctx.fill();
    }
  }));
}

let dotTex: THREE.Texture | null = null;
function dotTexture() {
  return (dotTex ??= canvasTex(64, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }));
}

function checkerTexture() {
  return canvasTex(64, (ctx, s) => {
    const n = 4;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#111' : '#fff';
        ctx.fillRect((x * s) / n, (y * s) / n, s / n, s / n);
      }
  });
}

function labelTexture(text: string, bg: string, fg: string) {
  const c = document.createElement('canvas');
  const fs = 44;
  const ctx = c.getContext('2d')!;
  ctx.font = `800 ${fs}px system-ui, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + fs;
  c.width = w;
  c.height = fs * 1.5;
  const g = c.getContext('2d')!;
  g.font = `800 ${fs}px system-ui, sans-serif`;
  g.fillStyle = bg;
  const r = c.height / 2;
  g.beginPath();
  g.roundRect(0, 0, w, c.height, r);
  g.fill();
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / c.height };
}

/* ------------------------------------------------------------------ */
/* characters                                                          */
/* ------------------------------------------------------------------ */

const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r);

function buildHat(a: Avatar, bodyMat: THREE.Material): THREE.Object3D {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: a.hatColor, roughness: 0.5 });
  const gold = new THREE.MeshStandardMaterial({ color: '#ffd43b', metalness: 0.8, roughness: 0.25, emissive: '#5a4300', emissiveIntensity: 0.4 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  switch (a.hat) {
    case 'cap':
      add(new THREE.SphereGeometry(0.33, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat, 0, -0.02, 0);
      add(new THREE.BoxGeometry(0.42, 0.04, 0.3), mat, 0, 0, 0.36);
      break;
    case 'crown': {
      add(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 20, 1, true), gold, 0, 0.06, 0);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        add(new THREE.ConeGeometry(0.07, 0.18, 8), gold, Math.sin(ang) * 0.26, 0.22, Math.cos(ang) * 0.26);
      }
      add(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: a.hatColor, emissive: a.hatColor, emissiveIntensity: 0.8 }), 0, 0.08, 0.28);
      break;
    }
    case 'cat':
      for (const s of [-1, 1]) {
        add(new THREE.ConeGeometry(0.12, 0.26, 4), bodyMat, s * 0.2, 0.08, 0, 0, Math.PI / 4, -s * 0.2);
        add(new THREE.ConeGeometry(0.06, 0.16, 4), mat, s * 0.2, 0.08, 0.04, 0, Math.PI / 4, -s * 0.2);
      }
      break;
    case 'bow':
      for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.1, 0.22, 12), mat, 0.18 + s * 0.12, 0.04, 0, 0, 0, s * Math.PI / 2);
      add(new THREE.SphereGeometry(0.06, 10, 8), mat, 0.18, 0.04, 0);
      break;
    case 'wizard':
      add(new THREE.ConeGeometry(0.34, 0.7, 20), mat, 0, 0.3, 0, -0.15);
      add(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 24), mat, 0, -0.03, 0);
      add(new THREE.OctahedronGeometry(0.07), gold, 0, 0.3, 0.2);
      break;
    case 'halo':
      add(
        new THREE.TorusGeometry(0.26, 0.04, 10, 32),
        new THREE.MeshStandardMaterial({ color: '#fff3a0', emissive: '#ffe066', emissiveIntensity: 2.2 }),
        0, 0.3, 0, Math.PI / 2,
      );
      break;
    case 'horns':
      for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.08, 0.32, 12), new THREE.MeshStandardMaterial({ color: '#f1f3f5', roughness: 0.4 }), s * 0.24, 0.1, 0, 0, 0, -s * 0.5);
      break;
    case 'headphones':
      add(new THREE.TorusGeometry(0.4, 0.04, 8, 24, Math.PI), mat, 0, -0.15, 0);
      for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 16), mat, s * 0.4, -0.2, 0, 0, 0, Math.PI / 2);
      break;
    case 'flame': {
      add(new THREE.CylinderGeometry(0.29, 0.29, 0.1, 20, 1, true), gold, 0, 0.03, 0);
      const fire = (c: string, i: number) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, transparent: true, opacity: 0.92 });
      const outer = fire('#ff5a1f', 1.6);
      const inner = fire('#ffd43b', 2.2);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        add(new THREE.ConeGeometry(0.08, 0.3 + (i % 2) * 0.12, 8), outer, Math.sin(ang) * 0.22, 0.2 + (i % 2) * 0.06, Math.cos(ang) * 0.22);
      }
      add(new THREE.ConeGeometry(0.12, 0.42, 10), outer, 0, 0.26, 0);
      add(new THREE.ConeGeometry(0.07, 0.26, 8), inner, 0, 0.2, 0);
      break;
    }
    case 'viking': {
      const metal = new THREE.MeshStandardMaterial({ color: '#9aa4b2', metalness: 0.7, roughness: 0.3 });
      add(new THREE.SphereGeometry(0.33, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), metal, 0, -0.03, 0);
      add(new THREE.TorusGeometry(0.33, 0.03, 8, 28), mat, 0, -0.02, 0, Math.PI / 2);
      const horn = new THREE.MeshStandardMaterial({ color: '#f1f3f5', roughness: 0.4 });
      for (const sd of [-1, 1]) {
        add(new THREE.ConeGeometry(0.07, 0.34, 12), horn, sd * 0.36, 0.08, 0, 0, 0, -sd * 1.1);
        add(new THREE.ConeGeometry(0.045, 0.2, 10), horn, sd * 0.47, 0.27, 0, 0, 0, -sd * 0.25);
      }
      break;
    }
    case 'star': {
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.07 : 0.17;
        const ang = Math.PI / 2 + (i * Math.PI) / 5;
        if (i) shape.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        else shape.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 });
      geo.center();
      add(geo, new THREE.MeshStandardMaterial({ color: '#ffd43b', emissive: '#ffb627', emissiveIntensity: 1.6, metalness: 0.4, roughness: 0.3 }), 0, 0.42, 0);
      add(
        new THREE.TorusGeometry(0.24, 0.025, 8, 32),
        new THREE.MeshStandardMaterial({ color: '#fff3a0', emissive: '#ffe066', emissiveIntensity: 1.8 }),
        0, 0.26, 0, Math.PI / 2,
      );
      break;
    }
    case 'tophat':
      add(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 24), mat, 0, 0, 0);
      add(new THREE.CylinderGeometry(0.26, 0.26, 0.42, 24), mat, 0, 0.22, 0);
      add(new THREE.CylinderGeometry(0.265, 0.265, 0.07, 24), new THREE.MeshStandardMaterial({ color: '#ef476f' }), 0, 0.06, 0);
      break;
    default:
      break;
  }
  return g;
}

export interface CharacterPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  onGround: boolean;
  attacking: boolean;
  stunned: boolean;
  ghost?: boolean;
  isIt?: boolean;
  hp?: number;
  frozen?: boolean;
  glow?: boolean;
}

export class CharacterView {
  readonly group = new THREE.Group();
  private root = new THREE.Group();
  private bodyMat: THREE.MeshStandardMaterial;
  private legs: THREE.Object3D[] = [];
  private arms: THREE.Object3D[] = [];
  private nameSprite: THREE.Sprite;
  private hpSprite: THREE.Sprite;
  private hpCanvas = document.createElement('canvas');
  private hpTex: THREE.CanvasTexture;
  private itMarker: THREE.Mesh;
  private phase = 0;
  private lastHp = -1;
  private hurtFlash = 0;
  private faceTex: THREE.CanvasTexture;
  private blinkT = Math.random() * 4;
  private faceCanvas = document.createElement('canvas');
  body: THREE.Object3D | null = null;
  private wings: THREE.Object3D[] = [];
  private cape: THREE.Mesh | null = null;
  private flames: THREE.Mesh[] = [];
  private aura: THREE.Group | null = null;
  private emoteSprite: THREE.Sprite | null = null;
  private emoteT = 0;

  constructor(
    private avatar: Avatar,
    name: string,
    isMe: boolean,
    plus = false,
  ) {
    this.bodyMat = new THREE.MeshStandardMaterial({ color: avatar.body, roughness: 0.45, metalness: 0.05 });
    this.faceCanvas.width = this.faceCanvas.height = 128;
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    this.drawFaceTex(false);
    if (avatar.style === 'human') this.buildHuman(avatar);
    else this.buildBlob(avatar);
    this.group.add(this.root);

    const lbl = plus
      ? labelTexture(`⭐ ${name}`, 'rgba(255,196,0,0.92)', '#2a1a00')
      : labelTexture(name, isMe ? 'rgba(92,60,220,0.85)' : 'rgba(10,8,24,0.66)', '#ffffff');
    this.nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: lbl.tex, depthWrite: false, toneMapped: false, color: '#d8d8d8' }));
    this.nameSprite.scale.set(0.34 * lbl.aspect, 0.34, 1);
    this.nameSprite.position.y = 2.2;
    this.nameSprite.renderOrder = 10;
    this.group.add(this.nameSprite);

    this.hpCanvas.width = 128;
    this.hpCanvas.height = 16;
    this.hpTex = new THREE.CanvasTexture(this.hpCanvas);
    this.hpSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.hpTex, depthWrite: false }));
    this.hpSprite.scale.set(0.9, 0.11, 1);
    this.hpSprite.position.y = 1.95;
    this.hpSprite.visible = false;
    this.group.add(this.hpSprite);

    this.itMarker = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.36, 4),
      new THREE.MeshStandardMaterial({ color: '#ff2d55', emissive: '#ff2d55', emissiveIntensity: 2 }),
    );
    this.itMarker.rotation.x = Math.PI;
    this.itMarker.position.y = 2.65;
    this.itMarker.visible = false;
    this.group.add(this.itMarker);
  }

  private buildBlob(avatar: Avatar) {
    const dark = new THREE.Color(avatar.body).multiplyScalar(0.55);
    const limbMat = new THREE.MeshStandardMaterial({ color: dark, roughness: 0.6 });

    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.17, 0.5, 0);
      const leg = new THREE.Mesh(rbox(0.24, 0.5, 0.26, 0.08), limbMat);
      leg.position.y = -0.25;
      leg.castShadow = true;
      pivot.add(leg);
      this.root.add(pivot);
      this.legs.push(pivot);
    }
    const body = new THREE.Mesh(rbox(0.74, 0.92, 0.58, 0.2), this.bodyMat);
    body.position.y = 0.96;
    body.castShadow = true;
    this.root.add(body);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshStandardMaterial({ map: this.faceTex, transparent: true, roughness: 0.6 }));
    face.position.set(0, 1.02, 0.292);
    this.root.add(face);

    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.47, 1.26, 0);
      const arm = new THREE.Mesh(rbox(0.2, 0.52, 0.22, 0.08), this.bodyMat);
      arm.position.y = -0.24;
      arm.castShadow = true;
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), limbMat);
      fist.position.y = -0.52;
      fist.castShadow = true;
      pivot.add(arm, fist);
      this.root.add(pivot);
      this.arms.push(pivot);
    }
    const hat = buildHat(avatar, this.bodyMat);
    hat.position.y = 1.42;
    this.root.add(hat);
    this.addGear(avatar, this.root, 1.05, 0.29, this.arms[1]);

  }

  /** A person built from parts: head, hair, torso, arms, legs, shoes — on a figure (boy, girl, robot, knight…). */
  private buildHuman(avatar: Avatar) {
    const h = humanParts(avatar);
    const fig = avatar.figure ?? 'boy';
    const helmet = HELMET_FIGURES.includes(fig);
    const metal = (c: string) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.85, roughness: 0.25 });
    const skinColor = fig === 'robot' ? '#9aa7b4' : h.skin;
    const skin = fig === 'robot' ? metal(skinColor) : new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.55 });
    const suit: Partial<Record<FigureId, string>> = { ninja: '#1d1d24', astronaut: '#f1f3f5', elf: '#3a7d44', knight: '#c9d2dc', robot: '#b8c4d0' };
    const shirt = suit[fig] ? (fig === 'knight' || fig === 'robot' ? metal(suit[fig]!) : new THREE.MeshStandardMaterial({ color: suit[fig], roughness: 0.6 })) : this.bodyMat;
    if (suit[fig]) this.bodyMat = shirt as THREE.MeshStandardMaterial;
    const pants = suit[fig] ? shirt : new THREE.MeshStandardMaterial({ color: h.pants, roughness: 0.7 });
    const shoes = new THREE.MeshStandardMaterial({ color: fig === 'elf' ? '#6b4423' : fig === 'astronaut' ? '#9aa0a6' : h.shoes, roughness: 0.5 });
    const hairMat = new THREE.MeshStandardMaterial({ color: h.hairColor, roughness: 0.6 });
    const girl = fig === 'girl' || (fig !== 'boy' && avatar.hair !== undefined && ['long', 'ponytail', 'bun'].includes(h.hair) && false);
    const base = { normal: [1, 1], tall: [0.95, 1.08], chunky: [1.18, 1], small: [0.95, 0.88] }[h.build] as [number, number];
    const scale: [number, number] = [base[0] * (girl ? 0.94 : 1) * (fig === 'knight' ? 1.08 : 1), base[1]];
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const body = new THREE.Group();
    body.scale.set(scale[0], scale[1], scale[0]);
    this.root.add(body);
    this.body = body;
    for (const sd of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sd * 0.14, 0.62, 0);
      add(pivot, rbox(0.22, 0.5, 0.24, 0.06), pants, 0, -0.26, 0);
      add(pivot, rbox(0.24, 0.12, 0.32, 0.05), shoes, 0, -0.56, 0.04);
      body.add(pivot);
      this.legs.push(pivot);
    }
    if (girl) {
      add(body, rbox(0.56, 0.36, 0.32, 0.1), shirt, 0, 1.06, 0);
      add(body, rbox(0.5, 0.3, 0.31, 0.1), shirt, 0, 0.8, 0);
    } else add(body, rbox(0.6, 0.62, 0.34, 0.1), shirt, 0, 0.93, 0);
    add(body, rbox(girl ? 0.54 : 0.62, 0.1, 0.36, 0.04), fig === 'ninja' ? new THREE.MeshStandardMaterial({ color: '#e63946' }) : pants, 0, 0.64, 0);
    if (fig === 'hero') add(body, new THREE.CircleGeometry(0.11, 24), new THREE.MeshStandardMaterial({ color: '#ffd24a', emissive: '#ffb300', emissiveIntensity: 0.6 }), 0, 1.02, 0.173);
    if (fig === 'robot') add(body, new THREE.CircleGeometry(0.08, 20), new THREE.MeshStandardMaterial({ color: '#22e3c4', emissive: '#22e3c4', emissiveIntensity: 2 }), 0, 1.02, 0.173);
    if (fig === 'astronaut') add(body, rbox(0.46, 0.5, 0.18, 0.06), metal('#d8dde3'), 0, 0.98, -0.24);
    for (const sd of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sd * (girl ? 0.38 : 0.41), 1.18, 0);
      if (h.sleeves === 'long' || suit[fig]) add(pivot, rbox(0.18, 0.52, 0.2, 0.06), shirt, 0, -0.24, 0);
      else {
        add(pivot, rbox(0.19, 0.22, 0.21, 0.06), shirt, 0, -0.1, 0);
        add(pivot, rbox(0.15, 0.32, 0.17, 0.06), skin, 0, -0.36, 0);
      }
      add(pivot, new THREE.SphereGeometry(0.09, 12, 10), fig === 'astronaut' || fig === 'knight' ? shirt : skin, 0, -0.54, 0);
      body.add(pivot);
      this.arms.push(pivot);
    }
    add(body, new THREE.CylinderGeometry(0.08, 0.09, 0.08, 12), skin, 0, 1.27, 0);
    const head = add(body, rbox(0.5, 0.48, 0.46, 0.14), fig === 'knight' ? shirt : skin, 0, 1.53, 0);
    head.receiveShadow = true;
    const top = 1.77;
    if (fig === 'robot') {
      add(body, rbox(0.42, 0.14, 0.02, 0.03), new THREE.MeshStandardMaterial({ color: '#22e3c4', emissive: '#22e3c4', emissiveIntensity: 2.2 }), 0, 1.56, 0.235);
      add(body, new THREE.CylinderGeometry(0.015, 0.015, 0.22, 8), metal('#9aa7b4'), 0, top + 0.08, 0);
      add(body, new THREE.SphereGeometry(0.05, 12, 10), new THREE.MeshStandardMaterial({ color: '#ff3d7f', emissive: '#ff3d7f', emissiveIntensity: 2 }), 0, top + 0.2, 0);
    } else if (fig === 'knight') {
      add(body, rbox(0.4, 0.05, 0.02, 0.02), new THREE.MeshStandardMaterial({ color: '#111' }), 0, 1.56, 0.236);
      const plume = add(body, rbox(0.08, 0.3, 0.42, 0.04), new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.8 }), 0, top + 0.1, -0.05);
      plume.rotation.x = -0.2;
    } else {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), new THREE.MeshStandardMaterial({ map: this.faceTex, transparent: true, roughness: 0.6 }));
      face.position.set(0, 1.52, 0.232);
      body.add(face);
    }
    if (fig === 'ninja') {
      add(body, rbox(0.52, 0.2, 0.48, 0.05), new THREE.MeshStandardMaterial({ color: '#1d1d24' }), 0, 1.39, 0.005);
      add(body, rbox(0.54, 0.16, 0.5, 0.05), new THREE.MeshStandardMaterial({ color: '#1d1d24' }), 0, top - 0.04, 0);
      add(body, rbox(0.56, 0.05, 0.52, 0.02), new THREE.MeshStandardMaterial({ color: '#e63946' }), 0, 1.68, 0);
    }
    if (fig === 'hero') add(body, rbox(0.5, 0.09, 0.02, 0.03), new THREE.MeshStandardMaterial({ color: '#1d1d24' }), 0, 1.565, 0.236);
    if (fig === 'elf') for (const sd of [-1, 1]) {
      const ear = add(body, new THREE.ConeGeometry(0.05, 0.22, 8), skin, sd * 0.28, 1.6, 0);
      ear.rotation.z = -sd * 1.1;
    }
    if (fig === 'astronaut') {
      add(body, new THREE.SphereGeometry(0.4, 24, 18), new THREE.MeshPhysicalMaterial({ color: '#cfe9ff', transmission: 0.6, transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0 }), 0, 1.55, 0.02);
      add(body, new THREE.TorusGeometry(0.33, 0.04, 8, 28), metal('#d8dde3'), 0, 1.24, 0).rotation.x = Math.PI / 2;
    }
    if (!helmet && fig !== 'ninja') {
      switch (h.hair) {
        case 'short':
          add(body, rbox(0.54, 0.14, 0.5, 0.06), hairMat, 0, top - 0.02, -0.01);
          add(body, rbox(0.54, 0.3, 0.12, 0.05), hairMat, 0, 1.6, -0.2);
          break;
        case 'long':
          add(body, rbox(0.55, 0.14, 0.5, 0.06), hairMat, 0, top - 0.02, -0.01);
          add(body, rbox(0.56, 0.62, 0.14, 0.06), hairMat, 0, 1.42, -0.21);
          for (const sd of [-1, 1]) add(body, rbox(0.08, 0.4, 0.4, 0.04), hairMat, sd * 0.27, 1.5, -0.02);
          break;
        case 'spiky':
          add(body, rbox(0.54, 0.1, 0.5, 0.05), hairMat, 0, top - 0.04, 0);
          for (let i = 0; i < 6; i++) {
            const c = add(body, new THREE.ConeGeometry(0.08, 0.22, 6), hairMat, -0.2 + (i % 3) * 0.2, top + 0.08, i < 3 ? 0.08 : -0.12);
            c.rotation.z = (i % 3 - 1) * 0.4;
          }
          break;
        case 'ponytail':
          add(body, rbox(0.54, 0.14, 0.5, 0.06), hairMat, 0, top - 0.02, -0.01);
          add(body, new THREE.SphereGeometry(0.11, 12, 10), hairMat, 0, 1.66, -0.3);
          add(body, rbox(0.12, 0.36, 0.12, 0.05), hairMat, 0, 1.44, -0.34);
          break;
        case 'afro':
          add(body, new THREE.SphereGeometry(0.36, 18, 14), hairMat, 0, 1.68, -0.06);
          break;
        case 'bun':
          add(body, rbox(0.54, 0.12, 0.5, 0.06), hairMat, 0, top - 0.03, -0.01);
          add(body, new THREE.SphereGeometry(0.13, 14, 12), hairMat, 0, top + 0.1, -0.06);
          break;
        default:
          break;
      }
    }
    if (!helmet) {
      const hat = buildHat({ ...avatar, body: h.hairColor }, hairMat);
      hat.position.y = top + (h.hair === 'afro' ? 0.18 : 0.02);
      hat.scale.setScalar(0.78);
      body.add(hat);
    }
    this.addGear(avatar, body, 1.12, 0.19, this.arms[1], fig === 'hero');
    this.root.scale.setScalar(0.88);
  }

  /** Back items (cape, wings, jetpack) and a held tool. */
  private addGear(avatar: Avatar, body: THREE.Object3D, backY: number, backZ: number, hand: THREE.Object3D, heroCape = false) {
    const back = avatar.back && avatar.back !== 'none' ? avatar.back : heroCape ? 'cape' : 'none';
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    if (back === 'cape') {
      const geo = new THREE.PlaneGeometry(0.62, 1.0, 1, 6);
      geo.translate(0, -0.5, 0);
      const cape = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: avatar.figure === 'hero' ? '#e63946' : avatar.hatColor, side: THREE.DoubleSide, roughness: 0.7 }));
      cape.position.set(0, backY + 0.14, -backZ);
      cape.castShadow = true;
      body.add(cape);
      this.cape = cape;
    } else if (back === 'angel' || back === 'dragon') {
      const angel = back === 'angel';
      const mat = angel
        ? new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#bfe3ff', emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.6 })
        : new THREE.MeshStandardMaterial({ color: '#5b2a86', emissive: '#7c3aed', emissiveIntensity: 0.25, side: THREE.DoubleSide, roughness: 0.4 });
      for (const sd of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sd * 0.1, backY, -backZ);
        const shape = new THREE.Shape();
        if (angel) {
          shape.moveTo(0, 0);
          shape.bezierCurveTo(0.3, 0.45, 0.8, 0.5, 0.95, 0.25);
          shape.bezierCurveTo(0.8, 0.05, 0.7, -0.25, 0.45, -0.45);
          shape.bezierCurveTo(0.3, -0.3, 0.12, -0.15, 0, 0);
        } else {
          shape.moveTo(0, 0);
          shape.lineTo(0.95, 0.5);
          shape.lineTo(0.8, 0.1);
          shape.lineTo(0.9, -0.15);
          shape.lineTo(0.62, -0.08);
          shape.lineTo(0.62, -0.38);
          shape.lineTo(0.35, -0.2);
          shape.lineTo(0.2, -0.42);
          shape.lineTo(0, 0);
        }
        const wing = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
        wing.scale.set(sd, 1, 1);
        wing.castShadow = true;
        pivot.add(wing);
        body.add(pivot);
        this.wings.push(pivot);
      }
    } else if (back === 'aura') {
      const aura = new THREE.Group();
      const gold = new THREE.MeshStandardMaterial({ color: '#ffd24a', emissive: '#ffb300', emissiveIntensity: 2.2, transparent: true, opacity: 0.9 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 10, 48), gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.05;
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.02, 8, 40), gold);
      ring2.rotation.x = Math.PI / 2;
      ring2.position.y = 1.0;
      const glow = new THREE.Mesh(
        new THREE.CircleGeometry(0.6, 40),
        new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
      );
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.04;
      aura.add(ring, ring2, glow);
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), gold);
        const a = (i / 6) * Math.PI * 2;
        sp.position.set(Math.cos(a) * 0.5, 0.3 + (i % 3) * 0.45, Math.sin(a) * 0.5);
        aura.add(sp);
      }
      this.aura = aura;
      this.root.add(aura);
    } else if (back === 'jetpack') {
      const metal = new THREE.MeshStandardMaterial({ color: '#b0b8c1', metalness: 0.8, roughness: 0.3 });
      for (const sd of [-1, 1]) {
        add(body, new THREE.CylinderGeometry(0.1, 0.1, 0.46, 14), metal, sd * 0.12, backY - 0.05, -backZ - 0.06);
        const flame = add(body, new THREE.ConeGeometry(0.08, 0.3, 12), new THREE.MeshStandardMaterial({ color: '#ffb300', emissive: '#ff6a00', emissiveIntensity: 2.5, transparent: true, opacity: 0.9 }), sd * 0.12, backY - 0.45, -backZ - 0.06);
        flame.rotation.x = Math.PI;
        this.flames.push(flame);
      }
      add(body, rbox(0.34, 0.3, 0.1, 0.04), new THREE.MeshStandardMaterial({ color: '#ef476f', roughness: 0.4 }), 0, backY, -backZ + 0.02);
    }
    const tool = avatar.tool ?? 'none';
    if (tool !== 'none') {
      const g = new THREE.Group();
      g.position.set(0, -0.56, 0.06);
      g.rotation.x = Math.PI / 2;
      const glow = (c: string, i = 2) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i });
      if (tool === 'sword') {
        add(g, rbox(0.06, 0.8, 0.02, 0.01), glow('#7cf7ff', 1.6), 0, 0.5, 0);
        add(g, rbox(0.24, 0.05, 0.06, 0.02), new THREE.MeshStandardMaterial({ color: '#ffd24a', metalness: 0.8, roughness: 0.3 }), 0, 0.08, 0);
        add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8), new THREE.MeshStandardMaterial({ color: '#4a2f1d' }), 0, -0.02, 0);
      } else if (tool === 'wand') {
        add(g, new THREE.CylinderGeometry(0.02, 0.025, 0.5, 8), new THREE.MeshStandardMaterial({ color: '#3b2314' }), 0, 0.2, 0);
        add(g, new THREE.OctahedronGeometry(0.08), glow('#ffe066', 2.4), 0, 0.5, 0);
      } else if (tool === 'hammer') {
        add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), new THREE.MeshStandardMaterial({ color: '#5c4033' }), 0, 0.22, 0);
        add(g, rbox(0.34, 0.18, 0.18, 0.04), new THREE.MeshStandardMaterial({ color: '#9aa7b4', metalness: 0.85, roughness: 0.25 }), 0, 0.5, 0);
        add(g, rbox(0.06, 0.2, 0.19, 0.01), glow('#7cf7ff', 1.2), 0, 0.5, 0);
      } else if (tool === 'guitar') {
        add(g, rbox(0.3, 0.34, 0.08, 0.1), new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.35 }), 0, 0.1, 0);
        add(g, rbox(0.05, 0.46, 0.04, 0.01), new THREE.MeshStandardMaterial({ color: '#3b2314' }), 0, 0.5, 0);
      }
      hand.add(g);
    }
  }

  private drawFaceTex(blink: boolean) {
    const ctx = this.faceCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    drawFace(ctx, this.avatar, 0, -6, 128, { blink });
    this.faceTex.needsUpdate = true;
  }

  hurt() {
    this.hurtFlash = 0.25;
  }

  /** Show or hide the name over the head (hidden for yourself in close-up cameras). */
  showName(on: boolean) {
    this.nameSprite.visible = on;
  }

  /** Pop a reaction bubble over the head for a couple of seconds. */
  emote(text: string) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.arc(64, 58, 52, 0, Math.PI * 2);
    g.moveTo(52, 104);
    g.lineTo(64, 126);
    g.lineTo(76, 104);
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (text.length <= 2 && /[A-Za-z]/.test(text)) {
      g.fillStyle = '#5c3cdc';
      g.font = '900 54px system-ui, sans-serif';
    } else g.font = '64px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", system-ui, sans-serif';
    g.fillText(text, 64, 62);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (!this.emoteSprite) {
      this.emoteSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, toneMapped: false, transparent: true }));
      this.emoteSprite.renderOrder = 11;
      this.group.add(this.emoteSprite);
    } else {
      const m = this.emoteSprite.material;
      m.map?.dispose();
      m.map = tex;
      m.needsUpdate = true;
    }
    this.emoteT = 2.6;
  }

  update(p: CharacterPose, dt: number, time: number) {
    this.group.position.set(p.x, p.y, p.z);
    this.root.rotation.y = p.yaw + (p.stunned ? time * 20 : 0);
    const moving = Math.min(1, p.speed / 5);
    this.phase += dt * (4 + p.speed * 1.6);
    const swing = p.onGround ? Math.sin(this.phase) * 0.8 * moving : 0.5;
    this.legs[0].rotation.x = p.onGround ? swing : -0.4;
    this.legs[1].rotation.x = p.onGround ? -swing : 0.3;
    this.arms[0].rotation.x = p.onGround ? -swing * 0.8 : -2.4;
    this.arms[1].rotation.x = p.attacking ? -1.65 : p.onGround ? swing * 0.8 : -2.4;
    this.arms[1].rotation.z = p.attacking ? 0.25 : 0;
    this.root.position.y = p.onGround ? Math.abs(Math.sin(this.phase)) * 0.06 * moving : 0;
    const flap = p.onGround ? 0.25 + Math.sin(time * 2) * 0.12 : 0.2 + Math.sin(time * 14) * 0.6;
    this.wings.forEach((w, i) => (w.rotation.y = (i === 0 ? 1 : -1) * (0.55 - flap)));
    if (this.cape) this.cape.rotation.x = 0.12 + Math.min(1.1, p.speed * 0.12) + (p.onGround ? 0 : 0.4) + Math.sin(time * 6) * 0.04;
    if (this.aura) {
      this.aura.rotation.y = time * 1.4;
      this.aura.children.forEach((c, i) => {
        if (i >= 3) c.position.y = 0.3 + ((i % 3) * 0.45 + time * 0.4 + i * 0.13) % 1.4;
      });
    }
    for (const f of this.flames) {
      f.visible = !p.onGround || p.speed > 0.5;
      f.scale.set(1, (p.onGround ? 0.6 : 1.3) + Math.random() * 0.3, 1);
    }

    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.bodyMat.emissive.set(this.hurtFlash > 0 ? '#ffffff' : p.isIt ? '#ff1744' : p.frozen ? '#4fc3f7' : p.glow ? '#ffc400' : '#000000');
    this.bodyMat.emissiveIntensity = this.hurtFlash > 0 ? 1.2 : p.isIt ? 0.35 + Math.sin(time * 8) * 0.15 : p.frozen ? 0.6 : p.glow ? 0.45 + Math.sin(time * 3) * 0.15 : 0;
    this.bodyMat.transparent = !!p.ghost;
    this.bodyMat.opacity = p.ghost ? 0.4 : 1;

    this.blinkT -= dt;
    if (this.blinkT < 0) {
      this.drawFaceTex(true);
      this.blinkT = 2.5 + Math.random() * 3;
      setTimeout(() => this.drawFaceTex(false), 120);
    }

    if (this.emoteSprite) {
      this.emoteT -= dt;
      const on = this.emoteT > 0;
      this.emoteSprite.visible = on;
      if (on) {
        const age = 2.6 - this.emoteT;
        const pop = age < 0.18 ? age / 0.18 : 1 + Math.sin(Math.min(1, (age - 0.18) / 0.25) * Math.PI) * 0.12;
        const fade = this.emoteT < 0.3 ? this.emoteT / 0.3 : 1;
        this.emoteSprite.scale.setScalar(1.05 * pop * fade);
        this.emoteSprite.position.y = 2.85 + Math.min(age, 0.5) * 0.3 + (p.isIt ? 0.35 : 0);
      }
    }
    this.itMarker.visible = !!p.isIt;
    this.itMarker.position.y = 2.65 + Math.sin(time * 5) * 0.08;
    this.itMarker.rotation.y = time * 3;
    if (p.hp !== undefined) {
      this.hpSprite.visible = true;
      if (p.hp !== this.lastHp) {
        this.lastHp = p.hp;
        const ctx = this.hpCanvas.getContext('2d')!;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(0, 0, 128, 16);
        const f = Math.max(0, Math.min(1, p.hp / 100));
        ctx.fillStyle = f > 0.5 ? '#2ee59d' : f > 0.25 ? '#ffb627' : '#ff3b5c';
        ctx.fillRect(2, 2, 124 * f, 12);
        this.hpTex.needsUpdate = true;
      }
    } else this.hpSprite.visible = false;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.faceTex.dispose();
    this.hpTex.dispose();
  }
}

/* ------------------------------------------------------------------ */
/* particles                                                           */
/* ------------------------------------------------------------------ */

export class Particles {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private base: Float32Array;
  private grav: Float32Array;
  private next = 0;

  constructor(private n = 900) {
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3).fill(-9999);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.base = new Float32Array(n * 3);
    this.grav = new Float32Array(n);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.22,
      map: dotTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  burst(x: number, y: number, z: number, color: string, count: number, speed: number, life = 0.8, gravity = 9, up = 0.4) {
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.4 + Math.random() * 0.6);
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = Math.sin(ph) * Math.cos(th) * s;
      this.vel[i * 3 + 1] = Math.abs(Math.cos(ph)) * s * up + s * up * 0.5;
      this.vel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * s;
      this.life[i] = this.max[i] = life * (0.6 + Math.random() * 0.4);
      this.base[i * 3] = c.r;
      this.base[i * 3 + 1] = c.g;
      this.base[i * 3 + 2] = c.b;
      this.grav[i] = gravity;
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[i * 3 + 1] = -9999;
        this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
        continue;
      }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = this.life[i] / this.max[i];
      this.col[i * 3] = this.base[i * 3] * f;
      this.col[i * 3 + 1] = this.base[i * 3 + 1] * f;
      this.col[i * 3 + 2] = this.base[i * 3 + 2] * f;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/* weather                                                             */
/* ------------------------------------------------------------------ */

class WeatherFx {
  readonly group = new THREE.Group();
  private rain: THREE.LineSegments | null = null;
  private snow: THREE.Points | null = null;
  private streaks: THREE.LineSegments | null = null;
  private rainPos: Float32Array | null = null;
  private snowPos: Float32Array | null = null;
  private streakPos: Float32Array | null = null;
  private nextBolt = 6;
  boltT = 0;
  onBolt?: () => void;

  constructor(readonly kind: Weather) {
    const box = 44;
    if (kind === 'rain' || kind === 'storm') {
      const n = kind === 'storm' ? 1700 : 1000;
      this.rainPos = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) {
        const x = (Math.random() - 0.5) * box, y = Math.random() * 26, z = (Math.random() - 0.5) * box;
        this.rainPos.set([x, y, z, x, y - 0.45, z], i * 6);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
      this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#cfe6ff', transparent: true, opacity: 0.2, depthWrite: false }));
      this.rain.frustumCulled = false;
      this.group.add(this.rain);
    }
    if (kind === 'snow') {
      const n = 1800;
      this.snowPos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) this.snowPos.set([(Math.random() - 0.5) * box, Math.random() * 26, (Math.random() - 0.5) * box], i * 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
      this.snow = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.16, map: dotTexture(), transparent: true, depthWrite: false, color: '#ffffff' }));
      this.snow.frustumCulled = false;
      this.group.add(this.snow);
    }
    if (kind === 'wind' || kind === 'storm') {
      const n = 160;
      this.streakPos = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) {
        const x = (Math.random() - 0.5) * box, y = Math.random() * 14, z = (Math.random() - 0.5) * box;
        this.streakPos.set([x, y, z, x + 1.5, y, z], i * 6);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.streakPos, 3));
      this.streaks = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.28 }));
      this.streaks.frustumCulled = false;
      this.group.add(this.streaks);
    }
  }

  update(dt: number, time: number, wind: { x: number; z: number }, center: THREE.Vector3) {
    this.group.position.set(center.x, 0, center.z);
    const box = 44;
    const wrap = (v: number) => (v > box / 2 ? v - box : v < -box / 2 ? v + box : v);
    if (this.rainPos) {
      const p = this.rainPos;
      for (let i = 0; i < p.length; i += 6) {
        p[i + 1] -= 24 * dt;
        p[i] = wrap(p[i] + wind.x * 0.5 * dt);
        p[i + 2] = wrap(p[i + 2] + wind.z * 0.5 * dt);
        if (p[i + 1] < -2) p[i + 1] += 28;
        p[i + 3] = p[i] - wind.x * 0.05;
        p[i + 4] = p[i + 1] - 0.45;
        p[i + 5] = p[i + 2] - wind.z * 0.05;
      }
      this.rain!.geometry.attributes.position.needsUpdate = true;
    }
    if (this.snowPos) {
      const p = this.snowPos;
      for (let i = 0; i < p.length; i += 3) {
        p[i + 1] -= 1.4 * dt;
        p[i] = wrap(p[i] + Math.sin(time + i) * 0.4 * dt + wind.x * 0.3 * dt);
        p[i + 2] = wrap(p[i + 2] + wind.z * 0.3 * dt);
        if (p[i + 1] < -1) p[i + 1] += 27;
      }
      this.snow!.geometry.attributes.position.needsUpdate = true;
    }
    if (this.streakPos) {
      const p = this.streakPos;
      const len = Math.hypot(wind.x, wind.z) || 1;
      const ux = wind.x / len, uz = wind.z / len;
      const sp = 6 + len * 3;
      for (let i = 0; i < p.length; i += 6) {
        p[i] = wrap(p[i] + ux * sp * dt);
        p[i + 2] = wrap(p[i + 2] + uz * sp * dt);
        p[i + 3] = p[i] + ux * (0.8 + len * 0.25);
        p[i + 4] = p[i + 1];
        p[i + 5] = p[i + 2] + uz * (0.8 + len * 0.25);
      }
      this.streaks!.geometry.attributes.position.needsUpdate = true;
      (this.streaks!.material as THREE.LineBasicMaterial).opacity = Math.min(0.5, 0.08 + len * 0.05);
    }
    if (this.kind === 'storm') {
      this.nextBolt -= dt;
      this.boltT = Math.max(0, this.boltT - dt);
      if (this.nextBolt <= 0) {
        this.nextBolt = 6 + Math.random() * 9;
        this.boltT = 0.35;
        this.onBolt?.();
      }
    }
  }

  /** 0..1 brightness of the current lightning flash (double flicker). */
  flash(): number {
    if (this.boltT <= 0) return 0;
    const t = 0.35 - this.boltT;
    return t < 0.06 ? 1 : t < 0.12 ? 0.2 : t < 0.2 ? 0.8 : Math.max(0, 1 - (t - 0.2) / 0.15) * 0.5;
  }

  dispose() {
    this.group.traverse((o) => {
      (o as THREE.Mesh).geometry?.dispose();
      ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose?.();
    });
  }
}

/** Wind for a game at a moment in time (gusty for wind/storm). Used by physics too. */
export function windAt(weather: Weather, t: number): { x: number; z: number } {
  if (weather !== 'wind' && weather !== 'storm') return { x: 0, z: 0 };
  const dir = t * 0.05 + 0.6;
  const gust = 2 + 6 * Math.max(0, Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1));
  const strength = weather === 'storm' ? gust * 1.2 : gust;
  return { x: Math.cos(dir) * strength, z: Math.sin(dir) * strength };
}

/* ------------------------------------------------------------------ */
/* the world                                                           */
/* ------------------------------------------------------------------ */

const NIGHT = { top: new THREE.Color('#050816'), bottom: new THREE.Color('#1a1f4a') };

export class WorldView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private hemi = new THREE.HemisphereLight('#ffffff', '#445', 1);
  private sun = new THREE.DirectionalLight('#ffffff', 2);
  private sky: THREE.Mesh;
  private skyUniforms = {
    top: { value: new THREE.Color() },
    bottom: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3) },
    sunCol: { value: new THREE.Color('#fff1d6') },
    sunSize: { value: 1 },
  };
  private scenery: Scenery | null = null;
  private themeId: ThemeId = 'day';
  private sunOffset = new THREE.Vector3(22, 30, 14);
  private sunDir = new THREE.Vector3();
  private stars: THREE.Points;
  private levelGroup = new THREE.Group();
  private dynGroup = new THREE.Group();
  private coinMesh: THREE.InstancedMesh | null = null;
  private coinCells: number[] = [];
  private coinTaken = new Set<number>();
  private killMat: THREE.MeshStandardMaterial | null = null;
  private flags: { cloth: THREE.Mesh; base: Float32Array }[] = [];
  private checkpointMats = new Map<number, THREE.MeshStandardMaterial>();
  private lava: THREE.Mesh | null = null;
  private hillMat: THREE.MeshStandardMaterial | null = null;
  private pickables: THREE.Object3D[] = [];
  readonly particles = new Particles();
  private weather: WeatherFx | null = null;
  private theme: Theme = THEMES.day;
  private dayNight = false;
  game: GameDef | null = null;
  level: Level | null = null;
  readonly characters = new Map<string, CharacterView>();
  private shakeAmt = 0;
  private time = 0;
  readonly ownsRenderer: boolean;
  onLightning?: () => void;

  constructor(
    canvasOrRenderer: HTMLCanvasElement | THREE.WebGLRenderer,
    readonly quality: Quality = 'high',
  ) {
    if (canvasOrRenderer instanceof THREE.WebGLRenderer) {
      this.renderer = canvasOrRenderer;
      this.ownsRenderer = false;
    } else {
      this.renderer = new THREE.WebGLRenderer({ canvas: canvasOrRenderer, antialias: true, powerPreference: 'high-performance' });
      this.ownsRenderer = true;
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 2 : 1.25));
    }
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = quality === 'high';
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
    pmrem.dispose();

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(300, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: this.skyUniforms,
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunSize;
          varying vec3 vP;
          void main() {
            vec3 d = normalize(vP);
            float h = clamp(d.y * 1.3 + 0.22, 0.0, 1.0);
            vec3 col = mix(bottom, top, pow(h, 0.75));
            float s = max(dot(d, normalize(sunDir)), 0.0);
            col += sunCol * (smoothstep(0.9993 - 0.0004 * sunSize, 0.9997, s) * 3.0 + pow(s, 40.0) * 0.45 + pow(s, 6.0) * 0.16);
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    );
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.random() * Math.PI * 0.45;
      sp.set([Math.cos(th) * Math.sin(ph) * 250, Math.cos(ph) * 250, Math.sin(th) * Math.sin(ph) * 250], i * 3);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: '#ffffff', transparent: true, opacity: 0, fog: false }));
    this.scene.add(this.stars);

    this.scene.add(this.hemi, this.sun, this.sun.target, this.levelGroup, this.dynGroup, this.particles.points);
    this.sun.castShadow = quality === 'high';
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -26;
    sc.right = sc.top = 26;
    sc.near = 1;
    sc.far = 120;

    if (this.ownsRenderer) {
      this.composer = new EffectComposer(r);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), quality === 'high' ? 0.5 : 0.32, 0.45, 0.95);
      this.composer.addPass(this.bloom);
      this.composer.addPass(
        new ShaderPass({
          uniforms: { tDiffuse: { value: null }, amount: { value: 0.32 } },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: /* glsl */ `
            uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
            void main() {
              vec4 c = texture2D(tDiffuse, vUv);
              float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
              c.rgb = max(mix(vec3(l), c.rgb, 1.1), 0.0);
              float v = 1.0 - smoothstep(0.35, 0.95, length((vUv - 0.5) * vec2(1.15, 1.0)) * 1.3);
              c.rgb *= mix(1.0 - amount, 1.0, v);
              gl_FragColor = c;
            }`,
        }),
      );
      this.composer.addPass(new OutputPass());
    }
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if (this.ownsRenderer) {
      this.renderer.setSize(w, h, false);
      this.composer?.setSize(w, h);
    }
  }

  setGame(def: GameDef) {
    this.game = def;
    this.theme = THEMES[def.theme] ?? THEMES.day;
    this.dayNight = def.dayNight;
    this.themeId = (def.theme in THEMES ? def.theme : 'day') as ThemeId;
    const pal = PALETTES[this.themeId];
    const spooky = def.mood === 'suspense';
    this.scene.fog = spooky ? new THREE.Fog(this.theme.fog, 4, 34) : new THREE.Fog(this.theme.fog, 55, 290);
    this.renderer.toneMappingExposure = spooky ? 0.8 : 1.05;
    this.sun.color.set(pal.sun);
    this.skyUniforms.sunCol.value.set(pal.sun);
    this.skyUniforms.sunSize.value = this.themeId === 'night' ? 0.6 : this.themeId === 'sunset' ? 2.2 : 1;
    this.sunOffset.set(...pal.sunPos);
    this.sun.position.set(def.w / 2, 0, def.d / 2).add(this.sunOffset);
    this.sun.target.position.set(def.w / 2, 0, def.d / 2);
    this.applySky(0);
    if (this.scenery) {
      this.scene.remove(this.scenery.group);
      this.scenery.dispose();
    }
    this.scenery = new Scenery(def, this.themeId, this.quality);
    this.scene.add(this.scenery.group);
    this.sun.shadow.camera.updateProjectionMatrix();
    this.weather?.dispose();
    if (this.weather) this.scene.remove(this.weather.group);
    if (this.lava) {
      this.scene.remove(this.lava);
      this.lava.geometry.dispose();
      (this.lava.material as THREE.Material).dispose();
      this.lava = null;
    }
    this.weather = def.weather && def.weather !== 'clear' ? new WeatherFx(def.weather) : null;
    if (this.weather) {
      this.weather.onBolt = () => this.onLightning?.();
      this.scene.add(this.weather.group);
    }
    this.rebuild();
  }

  /** Rebuild all block meshes from game.blocks (call after editing). */
  rebuild() {
    const def = this.game!;
    this.level = buildLevel(def);
    this.clearGroup(this.levelGroup);
    this.flags = [];
    this.checkpointMats.clear();
    this.pickables = [];
    this.coinCells = [];
    this.coinMesh = null;
    const { w, h, d } = def;
    const box = new THREE.BoxGeometry(1, 1, 1);
    const plain: [number, number, number, string][] = [];
    const groundTop: number[][] = [];
    const groundBuried: number[][] = [];
    const kills: number[][] = [];
    const pads: number[][] = [];
    const answers: Record<string, number[][]> = { A: [], B: [], C: [], D: [] };
    const covered = (x: number, y: number, z: number) =>
      isSolidChar(def.blocks[(y * d + z) * w + x]) && x > 0 && z > 0 && x < w - 1 && z < d - 1 && y > 0 && y < h - 1;
    for (let y = 0; y < h; y++)
      for (let z = 0; z < d; z++)
        for (let x = 0; x < w; x++) {
          const i = (y * d + z) * w + x;
          const c = def.blocks[i];
          if (c === B.EMPTY) continue;
          if (c === '#' || c in COLOR_BLOCKS) {
            const hidden = covered(x + 1, y, z) && covered(x - 1, y, z) && covered(x, y + 1, z) && covered(x, y - 1, z) && covered(x, y, z + 1) && covered(x, y, z - 1);
            if (hidden) continue;
            if (c === '#') (y + 1 < h && isSolidChar(def.blocks[((y + 1) * d + z) * w + x]) ? groundBuried : groundTop).push([x, y, z]);
            else plain.push([x, y, z, COLOR_BLOCKS[c]]);
          } else if (c === B.KILL) kills.push([x, y, z]);
          else if (c === B.PAD) pads.push([x, y, z]);
          else if (c in answers) answers[c].push([x, y, z]);
          else if (c === B.COIN) this.coinCells.push(i);
          else if (c === B.FLAG) this.addFlag(x, y, z);
          else if (c === B.SPAWN) this.addSpawn(x, y, z);
          else if (c === B.CHECKPOINT) this.addCheckpoint(x, y, z, i);
        }
    const m4 = new THREE.Matrix4();
    const mkInstLater: (() => void)[] = [];
    const mkInst = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], cells: number[][], tag: string) => {
      if (!cells.length) return null;
      const mesh = new THREE.InstancedMesh(geo, mat, cells.length);
      cells.forEach(([x, y, z], k) => mesh.setMatrixAt(k, m4.makeTranslation(x + 0.5, y + 0.5, z + 0.5)));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData = { tag, cells: cells.map(([x, y, z]) => (y * d + z) * w + x) };
      this.levelGroup.add(mesh);
      this.pickables.push(mesh);
      return mesh;
    };
    const hills: number[][] = [];
    for (const i of this.level.hills) {
      const [x, y, z] = [i % w, Math.floor(i / (w * d)), Math.floor(i / w) % d];
      hills.push([x, y, z]);
    }
    this.hillMat = new THREE.MeshStandardMaterial({ color: '#ffd24a', emissive: '#ffb300', emissiveIntensity: 0.8, roughness: 0.35, metalness: 0.3 });
    mkInstLater.push(() => mkInst(box, this.hillMat!, hills, 'block'));
    const blockMat = new THREE.MeshStandardMaterial({ map: plasticTexture(), roughness: 0.42, metalness: 0.02 });
    const blocks = mkInst(box, blockMat, plain.map((p) => [p[0], p[1], p[2]]), 'block');
    const col = new THREE.Color();
    if (blocks) {
      plain.forEach((p, k) => blocks.setColorAt(k, col.set(p[3])));
      blocks.instanceColor!.needsUpdate = true;
    }
    // The theme's own ground: grass/stone/frosting/basalt/snow on top, earthy sides.
    const ground = groundMaterials(this.themeId);
    const shade = (mesh: THREE.InstancedMesh | null, cells: number[][]) => {
      if (!mesh) return;
      cells.forEach(([x, y, z], k) => mesh.setColorAt(k, col.setScalar(0.93 + ((x * 7 + z * 13 + y * 5) % 9) / 80)));
      mesh.instanceColor!.needsUpdate = true;
    };
    shade(mkInst(box, [ground.side, ground.side, ground.top, ground.under, ground.side, ground.side], groundTop, 'block'), groundTop);
    shade(mkInst(box, ground.under, groundBuried, 'block'), groundBuried);
    const underside = buildUnderside(def, this.themeId, ground.under);
    this.levelGroup.add(underside);
    const decor = buildDecor(def, this.themeId);
    if (decor) this.levelGroup.add(decor);
    const hz = hazardTextures();
    this.killMat = new THREE.MeshStandardMaterial({ map: hz.map, emissive: '#ff4a10', emissiveMap: hz.glow, emissiveIntensity: 1.6, roughness: 0.55 });
    mkInst(box, this.killMat, kills, 'kill');
    const padSide = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.5 });
    const padTop = new THREE.MeshStandardMaterial({ map: jumpPadTexture(), emissive: '#39ff88', emissiveMap: jumpPadTexture(), emissiveIntensity: 0.9 });
    mkInst(box, [padSide, padSide, padTop, padSide, padSide, padSide], pads, 'pad');
    for (const L of Object.keys(answers)) {
      const side = new THREE.MeshStandardMaterial({ color: ANSWER_COLORS[L], roughness: 0.5 });
      const top = padTopTexture(L);
      const topMat = new THREE.MeshStandardMaterial({ map: top, emissive: '#ffffff', emissiveMap: top, emissiveIntensity: 0.25 });
      mkInst(box, [side, side, topMat, side, side, side], answers[L], 'answer');
    }
    mkInstLater.forEach((f) => f());
    if (this.coinCells.length) {
      const geo = new THREE.CylinderGeometry(0.32, 0.32, 0.09, 24);
      geo.rotateX(Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({ color: '#ffcc33', metalness: 0.9, roughness: 0.22, emissive: '#ffae00', emissiveIntensity: 0.45 });
      this.coinMesh = new THREE.InstancedMesh(geo, mat, this.coinCells.length);
      this.coinMesh.castShadow = true;
      this.coinMesh.userData = { tag: 'coin', cells: this.coinCells };
      this.levelGroup.add(this.coinMesh);
      this.pickables.push(this.coinMesh);
      this.updateCoins();
    }
  }

  /** Objects the Studio can click on (blocks and items), plus the cells they stand for. */
  getPickables() {
    return this.pickables;
  }

  private addFlag(x: number, y: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x + 0.5, y, z + 0.5);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.9, 10), new THREE.MeshStandardMaterial({ color: '#e9ecef', metalness: 0.9, roughness: 0.2 }));
    pole.position.y = 0.95;
    pole.castShadow = true;
    const clothGeo = new THREE.PlaneGeometry(0.8, 0.5, 12, 4);
    clothGeo.translate(0.4, 0, 0);
    const cloth = new THREE.Mesh(clothGeo, new THREE.MeshStandardMaterial({ map: checkerTexture(), side: THREE.DoubleSide, roughness: 0.8 }));
    cloth.position.set(0.04, 1.6, 0);
    cloth.castShadow = true;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), new THREE.MeshStandardMaterial({ color: '#ffd43b', emissive: '#ffb700', emissiveIntensity: 1.5 }));
    ball.position.y = 1.93;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.48, 32), new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(pole, cloth, ball, ring);
    g.userData = { tag: 'item', cells: [(y * this.game!.d + z) * this.game!.w + x] };
    this.levelGroup.add(g);
    this.pickables.push(g);
    this.flags.push({ cloth, base: Float32Array.from(clothGeo.attributes.position.array as Float32Array) });
  }

  private addSpawn(x: number, y: number, z: number) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.44, 32),
      new THREE.MeshBasicMaterial({ color: '#7cf7ff', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x + 0.5, y + 0.03, z + 0.5);
    ring.userData = { tag: 'item', cells: [(y * this.game!.d + z) * this.game!.w + x] };
    this.levelGroup.add(ring);
    this.pickables.push(ring);
  }

  private addCheckpoint(x: number, y: number, z: number, idx: number) {
    const mat = new THREE.MeshStandardMaterial({ color: '#4dd0ff', emissive: '#29b6f6', emissiveIntensity: 1.2, transparent: true, opacity: 0.55 });
    const g = new THREE.Group();
    g.position.set(x + 0.5, y, z + 0.5);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 24), new THREE.MeshStandardMaterial({ color: '#263238', metalness: 0.6, roughness: 0.3 }));
    base.position.y = 0.04;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.6, 20, 1, true), mat);
    beam.position.y = 0.85;
    g.add(base, beam);
    g.userData = { tag: 'item', cells: [idx] };
    this.levelGroup.add(g);
    this.pickables.push(g);
    this.checkpointMats.set(idx, mat);
  }

  activateCheckpoint(idx: number) {
    const m = this.checkpointMats.get(idx);
    if (!m) return;
    m.color.set('#69f0ae');
    m.emissive.set('#00e676');
  }

  /** Rising lava surface (null = no lava). */
  setLava(y: number | null) {
    if (y === null) {
      if (this.lava) this.lava.visible = false;
      return;
    }
    if (!this.lava && this.game) {
      const geo = new THREE.PlaneGeometry(this.game.w + 60, this.game.d + 60, 1, 1);
      geo.rotateX(-Math.PI / 2);
      this.lava = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: '#ff5a1f', emissive: '#ff3c00', emissiveIntensity: 1.4, transparent: true, opacity: 0.88, roughness: 0.4 }),
      );
      this.lava.position.set(this.game.w / 2, 0, this.game.d / 2);
      this.scene.add(this.lava);
    }
    if (this.lava) {
      this.lava.visible = true;
      this.lava.position.y = y;
      (this.lava.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 + Math.sin(this.time * 3) * 0.3;
    }
  }

  setCoinsTaken(taken: Record<number, unknown>) {
    this.coinTaken = new Set(Object.keys(taken).map(Number));
  }

  private updateCoins() {
    if (!this.coinMesh || !this.game) return;
    const { w, d } = this.game;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    this.coinCells.forEach((i, k) => {
      const taken = this.coinTaken.has(i);
      const x = i % w, z = Math.floor(i / w) % d, y = Math.floor(i / (w * d));
      p.set(x + 0.5, y + 0.5 + Math.sin(this.time * 3 + i) * 0.08, z + 0.5);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.time * 2.5 + i);
      s.setScalar(taken ? 0 : 1);
      this.coinMesh!.setMatrixAt(k, m.compose(p, q, s));
    });
    this.coinMesh.instanceMatrix.needsUpdate = true;
  }

  private applySky(t: number) {
    const top = new THREE.Color(this.theme.sky);
    const bottom = new THREE.Color(this.theme.skyLow);
    let light = 1;
    if (this.dayNight) {
      const ph = (t / 100) * Math.PI * 2;
      light = THREE.MathUtils.clamp(0.5 + Math.cos(ph) * 0.75, 0, 1);
      top.lerp(NIGHT.top, 1 - light);
      bottom.lerp(NIGHT.bottom, 1 - light);
      const ang = ph + 0.6;
      if (this.game) this.sun.position.set(this.game.w / 2 + Math.cos(ang) * 30, 8 + Math.max(0, Math.cos(ph)) * 26, this.game.d / 2 + Math.sin(ang) * 20);
    }
    this.sunDir.subVectors(this.sun.position, this.sun.target.position).normalize();
    this.skyUniforms.sunDir.value.copy(this.sunDir);
    this.skyUniforms.top.value.copy(top);
    this.skyUniforms.bottom.value.copy(bottom);
    (this.scene.fog as THREE.Fog | null)?.color.copy(bottom);
    const flash = this.weather?.flash() ?? 0;
    this.sun.intensity = this.theme.sun * (0.15 + 0.85 * light) + flash * 4;
    this.hemi.intensity = this.theme.ambient * (0.35 + 0.65 * light) + flash * 3;
    this.hemi.color.set(flash > 0 ? '#dfe9ff' : '#ffffff');
    this.hemi.groundColor.copy(bottom).multiplyScalar(0.5);
    (this.stars.material as THREE.PointsMaterial).opacity = this.dayNight ? (1 - light) * 0.9 : this.game?.theme === 'night' ? 0.8 : 0;
  }

  /** Character management: callers add/update/remove by id. */
  ensureCharacter(id: string, avatar: Avatar, name: string, isMe: boolean, plus = false): CharacterView {
    let c = this.characters.get(id);
    if (!c) {
      c = new CharacterView(avatar, name, isMe, plus);
      this.characters.set(id, c);
      this.dynGroup.add(c.group);
    }
    return c;
  }

  removeCharacter(id: string) {
    const c = this.characters.get(id);
    if (!c) return;
    this.dynGroup.remove(c.group);
    c.dispose();
    this.characters.delete(id);
  }

  shake(amount: number) {
    this.shakeAmt = Math.max(this.shakeAmt, amount);
  }

  currentWind() {
    return windAt(this.game?.weather ?? 'clear', this.time);
  }

  get clock() {
    return this.time;
  }

  update(dt: number, focus: THREE.Vector3) {
    this.time += dt;
    this.applySky(this.time);
    this.updateCoins();
    if (this.killMat) this.killMat.emissiveIntensity = 0.7 + Math.sin(this.time * 4) * 0.35;
    if (this.hillMat) this.hillMat.emissiveIntensity = 0.6 + Math.sin(this.time * 2.5) * 0.3;
    for (const f of this.flags) {
      const pos = f.cloth.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const bx = f.base[i * 3];
        pos.setZ(i, Math.sin(this.time * 6 - bx * 6) * 0.08 * bx);
      }
      pos.needsUpdate = true;
    }
    this.weather?.update(dt, this.time, this.currentWind(), focus);
    this.scenery?.update(this.time, this.sunDir, this.skyUniforms.bottom.value);
    this.particles.update(dt);
    this.sky.position.copy(this.camera.position);
    this.stars.position.copy(this.camera.position);
  }

  render() {
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
      this.shakeAmt *= 0.86;
    }
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private clearGroup(g: THREE.Group) {
    for (const child of [...g.children]) {
      g.remove(child);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
    }
  }

  dispose() {
    this.clearGroup(this.levelGroup);
    for (const id of [...this.characters.keys()]) this.removeCharacter(id);
    this.weather?.dispose();
    this.scenery?.dispose();
    this.scene.environment?.dispose();
    this.composer?.dispose();
    if (this.ownsRenderer) this.renderer.dispose();
  }
}

/* ------------------------------------------------------------------ */
/* third-person camera                                                 */
/* ------------------------------------------------------------------ */

export class FollowCamera {
  yaw = 0;
  pitch = 0.38;
  dist = 7.5;
  readonly target = new THREE.Vector3();
  private ready = false;

  update(cam: THREE.PerspectiveCamera, focus: THREE.Vector3, level: Level | null, dt: number) {
    if (!this.ready) {
      this.target.copy(focus);
      this.ready = true;
    }
    this.target.lerp(focus, 1 - Math.exp(-dt * 10));
    this.pitch = THREE.MathUtils.clamp(this.pitch, -0.2, 1.35);
    this.dist = THREE.MathUtils.clamp(this.dist, 3, 16);
    const look = new THREE.Vector3(this.target.x, this.target.y + 1.3, this.target.z);
    const dir = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    let d = this.dist;
    if (level) {
      // Pull the camera in front of walls so it never hides the player.
      for (let s = 0.5; s <= this.dist; s += 0.25) {
        const p = look.clone().addScaledVector(dir, s);
        if (isSolid(level, Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) && p.y >= 0 && p.x >= 0 && p.z >= 0 && p.x < level.w && p.z < level.d) {
          d = Math.max(1.2, s - 0.35);
          break;
        }
      }
    }
    cam.position.copy(look).addScaledVector(dir, d);
    cam.lookAt(look);
  }
}

/* ------------------------------------------------------------------ */
/* thumbnails for game cards                                           */
/* ------------------------------------------------------------------ */

let thumbRenderer: THREE.WebGLRenderer | null = null;
const thumbCache = new Map<string, string>();

export function gameThumbnail(def: GameDef): string {
  const key = `${def.id}:${def.updatedAt}:${def.blocks.length}:${def.theme}`;
  const hit = thumbCache.get(key);
  if (hit) return hit;
  try {
    if (!thumbRenderer) {
      const c = document.createElement('canvas');
      c.width = 480;
      c.height = 270;
      thumbRenderer = new THREE.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true });
      thumbRenderer.setSize(480, 270, false);
    }
    const view = new WorldView(thumbRenderer, 'low');
    view.setGame({ ...def, weather: 'clear', dayNight: false });
    view.resize(480, 270);
    view.camera.position.set(def.w * 1.02, def.h * 2.2, def.d * 1.12);
    view.camera.lookAt(def.w / 2, 1, def.d / 2);
    view.update(0.016, new THREE.Vector3(def.w / 2, 0, def.d / 2));
    view.render();
    const url = (thumbRenderer.domElement as HTMLCanvasElement).toDataURL('image/jpeg', 0.82);
    view.dispose();
    thumbCache.set(key, url);
    return url;
  } catch {
    return '';
  }
}
