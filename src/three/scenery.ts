/**
 * Everything around and under a level that makes it feel like a real place:
 * a shining sea, distant mountains, islands with trees, drifting clouds, a floating-island
 * rock base under the ground, themed ground blocks (grass, stone, frosting, basalt, snow)
 * and little details like grass tufts, flowers and glowing mushrooms.
 * None of it affects gameplay; physics only ever looks at the level's blocks.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { B, isSolidChar, type GameDef, type ThemeId } from '../game/types';

export const SEA_LEVEL = -10;

interface Palette {
  sea: [string, string];
  lavaSea?: boolean;
  land: [string, string, string, string];
  dirt: string;
  cloud: string;
  sun: string;
  sunPos: [number, number, number];
  tree: [string, string];
  decor: 'grass' | 'mushroom' | 'none';
}

export const PALETTES: Record<ThemeId, Palette> = {
  day: { sea: ['#0a5a8c', '#2ab4dc'], land: ['#ecd9a0', '#58ab48', '#8b9098', '#ffffff'], dirt: '#7a5236', cloud: '#ffffff', sun: '#fff1d6', sunPos: [22, 30, 14], tree: ['#3f9d3a', '#6b4423'], decor: 'grass' },
  sunset: { sea: ['#2a2150', '#e07a6a'], land: ['#f2c27f', '#8c9a3a', '#9b6a58', '#ffe3c8'], dirt: '#6e4630', cloud: '#ffd0b5', sun: '#ffb070', sunPos: [40, 11, 26], tree: ['#7a8f2e', '#5a3a22'], decor: 'grass' },
  night: { sea: ['#030918', '#14265a'], land: ['#343b60', '#1d3a3c', '#2a3152', '#c4cfff'], dirt: '#262a40', cloud: '#2e3563', sun: '#b4c6ff', sunPos: [-22, 26, 18], tree: ['#1c4a43', '#2c2433'], decor: 'mushroom' },
  candy: { sea: ['#ff6fb0', '#ffc8e4'], land: ['#fff2f9', '#ff9fd0', '#c48cff', '#ffffff'], dirt: '#6b3e26', cloud: '#fff2fb', sun: '#fff3f8', sunPos: [22, 30, 14], tree: ['#ff8fc8', '#fff5fb'], decor: 'none' },
  lava: { sea: ['#4a0b00', '#ff5a00'], lavaSea: true, land: ['#2a1712', '#3a1f17', '#4a2a1f', '#ff7a2a'], dirt: '#2b1d18', cloud: '#4a3530', sun: '#ff9b6b', sunPos: [24, 18, -18], tree: ['#3b2a22', '#1e1410'], decor: 'none' },
  snow: { sea: ['#163f5c', '#5fa9cc'], land: ['#e4eef7', '#cfdeec', '#8fa4ba', '#ffffff'], dirt: '#8193a8', cloud: '#ffffff', sun: '#f2f7ff', sunPos: [26, 20, 14], tree: ['#2f6b4f', '#5a3e2b'], decor: 'none' },
};

/* ------------------------------------------------------------------ */
/* small helpers                                                        */
/* ------------------------------------------------------------------ */

function rngFrom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value noise in [-1, 1]. */
function noise2(x: number, y: number) {
  const h = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function canvasTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function speckle(ctx: CanvasRenderingContext2D, s: number, colors: string[], count: number, size: [number, number], seed: string) {
  const r = rngFrom(seed);
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(r() * colors.length)];
    const w = size[0] + r() * (size[1] - size[0]);
    ctx.fillRect(Math.floor(r() * s), Math.floor(r() * s), w, w);
  }
}

/** Soft light/dark rim so neighbouring blocks read as separate pieces without hard grid lines. */
function bevel(ctx: CanvasRenderingContext2D, s: number, light = 0.22, dark = 0.16) {
  const b = Math.max(2, s * 0.045);
  const g1 = ctx.createLinearGradient(0, 0, 0, b);
  g1.addColorStop(0, `rgba(255,255,255,${light})`);
  g1.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, s, b);
  const g2 = ctx.createLinearGradient(0, 0, b, 0);
  g2.addColorStop(0, `rgba(255,255,255,${light * 0.7})`);
  g2.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, b, s);
  const g3 = ctx.createLinearGradient(0, s - b, 0, s);
  g3.addColorStop(0, 'rgba(0,0,0,0)');
  g3.addColorStop(1, `rgba(0,0,0,${dark})`);
  ctx.fillStyle = g3;
  ctx.fillRect(0, s - b, s, b);
  const g4 = ctx.createLinearGradient(s - b, 0, s, 0);
  g4.addColorStop(0, 'rgba(0,0,0,0)');
  g4.addColorStop(1, `rgba(0,0,0,${dark * 0.8})`);
  ctx.fillStyle = g4;
  ctx.fillRect(s - b, 0, b, s);
}

/* ------------------------------------------------------------------ */
/* block textures                                                       */
/* ------------------------------------------------------------------ */

let plasticTex: THREE.Texture | null = null;
/** Smooth "toy plastic" look for the coloured building blocks. */
export function plasticTexture() {
  return (plasticTex ??= canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, ['#f4f4f4', '#fbfbfb', '#efefef'], 500, [1, 2], 'plastic');
    bevel(ctx, s, 0.5, 0.14);
  }));
}

let hazardTex: { map: THREE.Texture; glow: THREE.Texture } | null = null;
/** Kill blocks: dark rock with glowing magma cracks, readable as "don't touch". */
export function hazardTextures() {
  if (hazardTex) return hazardTex;
  const cracks = (ctx: CanvasRenderingContext2D, s: number, col: string, wid: number) => {
    const r = rngFrom('hazard');
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let k = 0; k < 7; k++) {
      ctx.lineWidth = wid * (0.6 + r() * 0.8);
      ctx.beginPath();
      let x = r() * s, y = r() * s;
      ctx.moveTo(x, y);
      for (let j = 0; j < 5; j++) {
        x += (r() - 0.5) * s * 0.45;
        y += (r() - 0.5) * s * 0.45;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  };
  const map = canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#2a0d0a';
    ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, ['#3a1410', '#1e0806', '#4a1a12'], 600, [2, 4], 'hz');
    cracks(ctx, s, '#ff6a1a', s * 0.05);
    bevel(ctx, s, 0.12, 0.3);
  });
  const glow = canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, s, s);
    cracks(ctx, s, '#ff7a20', s * 0.06);
  });
  return (hazardTex = { map, glow });
}

export interface GroundSet {
  top: THREE.MeshStandardMaterial;
  side: THREE.MeshStandardMaterial;
  under: THREE.MeshStandardMaterial;
}

const groundCache = new Map<ThemeId, { top: THREE.Texture; side: THREE.Texture; under: THREE.Texture; glow?: THREE.Texture }>();

function groundTextures(theme: ThemeId) {
  const hit = groundCache.get(theme);
  if (hit) return hit;
  const S = 128;
  let set: { top: THREE.Texture; side: THREE.Texture; under: THREE.Texture; glow?: THREE.Texture };
  const fringe = (ctx: CanvasRenderingContext2D, s: number, color: string, shade: string, depth: number, seed: string) => {
    const r = rngFrom(seed);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(s, 0);
    for (let x = s; x >= 0; x -= s / 16) ctx.lineTo(x, s * depth * (0.7 + r() * 0.6));
    ctx.closePath();
    ctx.fill();
    speckle(ctx, s, [shade], 60, [2, 3], seed + 'f');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, s, s * depth * 0.55);
  };
  if (theme === 'day' || theme === 'sunset') {
    const grass = theme === 'day' ? ['#5cb247', '#4fa33c', '#6cc155', '#469436'] : ['#94a744', '#879a3a', '#a3b552', '#7a8c31'];
    const dirt = theme === 'day' ? ['#8a5a3b', '#7a4e33', '#9b6a46', '#6d442c'] : ['#7e5236', '#6f472d', '#8f5f40', '#613d27'];
    set = {
      top: canvasTex(S, (ctx, s) => {
        ctx.fillStyle = grass[0];
        ctx.fillRect(0, 0, s, s);
        speckle(ctx, s, grass, 900, [2, 4], theme + 'g');
        speckle(ctx, s, theme === 'day' ? ['#7fd35f', '#8be06a'] : ['#b8c862'], 90, [2, 3], theme + 'g2');
        bevel(ctx, s, 0.08, 0.1);
      }),
      side: canvasTex(S, (ctx, s) => {
        ctx.fillStyle = dirt[0];
        ctx.fillRect(0, 0, s, s);
        speckle(ctx, s, dirt, 700, [2, 5], theme + 'd');
        speckle(ctx, s, ['#a8a29e', '#8d8781'], 20, [3, 6], theme + 'p');
        fringe(ctx, s, grass[0], grass[3], 0.24, theme + 'fr');
        bevel(ctx, s, 0.08, 0.16);
      }),
      under: canvasTex(S, (ctx, s) => {
        ctx.fillStyle = dirt[0];
        ctx.fillRect(0, 0, s, s);
        speckle(ctx, s, dirt, 700, [2, 5], theme + 'u');
        speckle(ctx, s, ['#a8a29e', '#8d8781'], 24, [3, 6], theme + 'up');
        bevel(ctx, s, 0.06, 0.16);
      }),
    };
  } else if (theme === 'night') {
    const stone = ['#4c5277', '#454a6c', '#555b82', '#3f4462'];
    const bricks = (ctx: CanvasRenderingContext2D, s: number, seed: string) => {
      ctx.fillStyle = stone[0];
      ctx.fillRect(0, 0, s, s);
      speckle(ctx, s, stone, 600, [2, 4], seed);
      ctx.strokeStyle = 'rgba(10,12,30,0.55)';
      ctx.lineWidth = 3;
      for (let row = 0; row < 4; row++) {
        const y = (row * s) / 4;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(s, y);
        ctx.stroke();
        for (let k = 0; k < 2; k++) {
          const x = ((k + (row % 2) * 0.5) * s) / 2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + s / 4);
          ctx.stroke();
        }
      }
    };
    set = {
      top: canvasTex(S, (ctx, s) => {
        ctx.fillStyle = stone[0];
        ctx.fillRect(0, 0, s, s);
        speckle(ctx, s, stone, 700, [2, 4], 'nt');
        speckle(ctx, s, ['#2f6b5e', '#3b7f6d'], 70, [2, 4], 'moss');
        ctx.strokeStyle = 'rgba(10,12,30,0.4)';
        ctx.lineWidth = 2;
        ctx.strokeRect(s * 0.5, -2, s, s * 0.5);
        bevel(ctx, s, 0.12, 0.25);
      }),
      side: canvasTex(S, (ctx, s) => {
        bricks(ctx, s, 'ns');
        speckle(ctx, s, ['#2f6b5e'], 40, [2, 4], 'moss2');
        bevel(ctx, s, 0.1, 0.25);
      }),
      under: canvasTex(S, (ctx, s) => {
        bricks(ctx, s, 'nu');
        bevel(ctx, s, 0.08, 0.25);
      }),
    };
  } else if (theme === 'candy') {
    const sprinkles = ['#ff3d7f', '#ffd24a', '#22e3c4', '#7c5cff', '#ffffff', '#3a86ff'];
    const frosting = (ctx: CanvasRenderingContext2D, s: number, seed: string) => {
      ctx.fillStyle = '#ffb3d6';
      ctx.fillRect(0, 0, s, s);
      speckle(ctx, s, ['#ffc2de', '#ffa8cf'], 400, [3, 6], seed);
      const r = rngFrom(seed + 's');
      for (let i = 0; i < 26; i++) {
        ctx.save();
        ctx.translate(r() * s, r() * s);
        ctx.rotate(r() * Math.PI);
        ctx.fillStyle = sprinkles[Math.floor(r() * sprinkles.length)];
        ctx.fillRect(-5, -1.5, 10, 3);
        ctx.restore();
      }
    };
    const cake = (ctx: CanvasRenderingContext2D, s: number, seed: string) => {
      ctx.fillStyle = '#f3c99a';
      ctx.fillRect(0, 0, s, s);
      speckle(ctx, s, ['#e8b987', '#f7d6ae'], 400, [2, 4], seed);
      ctx.fillStyle = '#c0703f';
      ctx.fillRect(0, s * 0.62, s, s * 0.08);
    };
    set = {
      top: canvasTex(S, (ctx, s) => {
        frosting(ctx, s, 'ct');
        bevel(ctx, s, 0.3, 0.1);
      }),
      side: canvasTex(S, (ctx, s) => {
        cake(ctx, s, 'cs');
        const r = rngFrom('drip');
        ctx.fillStyle = '#ffb3d6';
        ctx.fillRect(0, 0, s, s * 0.18);
        for (let x = 0; x < s; x += s / 8) {
          const h = s * (0.2 + r() * 0.22);
          ctx.beginPath();
          ctx.roundRect(x + 2, 0, s / 8 - 4, h, s / 16);
          ctx.fill();
        }
        bevel(ctx, s, 0.2, 0.14);
      }),
      under: canvasTex(S, (ctx, s) => {
        cake(ctx, s, 'cu');
        bevel(ctx, s, 0.1, 0.14);
      }),
    };
  } else if (theme === 'lava') {
    const basalt = ['#3a2a24', '#30221d', '#45332b', '#271b17'];
    const rock = (ctx: CanvasRenderingContext2D, s: number, seed: string) => {
      ctx.fillStyle = basalt[0];
      ctx.fillRect(0, 0, s, s);
      speckle(ctx, s, basalt, 800, [2, 5], seed);
    };
    const cracks = (ctx: CanvasRenderingContext2D, s: number, col: string) => {
      const r = rngFrom('lavacrack');
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        let x = r() * s, y = r() * s;
        ctx.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += (r() - 0.5) * s * 0.4;
          y += (r() - 0.5) * s * 0.4;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    };
    set = {
      top: canvasTex(S, (ctx, s) => {
        rock(ctx, s, 'lt');
        cracks(ctx, s, '#ff6a1a');
        bevel(ctx, s, 0.1, 0.3);
      }),
      side: canvasTex(S, (ctx, s) => {
        rock(ctx, s, 'ls');
        bevel(ctx, s, 0.08, 0.3);
      }),
      under: canvasTex(S, (ctx, s) => {
        rock(ctx, s, 'lu');
        bevel(ctx, s, 0.06, 0.3);
      }),
      glow: canvasTex(S, (ctx, s) => {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, s, s);
        cracks(ctx, s, '#ff7a20');
      }),
    };
  } else {
    // snow
    const stone = ['#93a7bd', '#8599b0', '#a1b4c8', '#7b8fa6'];
    set = {
      top: canvasTex(S, (ctx, s) => {
        ctx.fillStyle = '#f3f8fc';
        ctx.fillRect(0, 0, s, s);
        speckle(ctx, s, ['#e6eef7', '#ffffff', '#dce7f2'], 600, [2, 5], 'st');
        bevel(ctx, s, 0.2, 0.1);
      }),
      side: canvasTex(S, (ctx, s) => {
        ctx.fillStyle = stone[0];
        ctx.fillRect(0, 0, s, s);
        speckle(ctx, s, stone, 700, [2, 5], 'ss');
        fringe(ctx, s, '#f3f8fc', '#dce7f2', 0.26, 'sf');
        bevel(ctx, s, 0.1, 0.18);
      }),
      under: canvasTex(S, (ctx, s) => {
        ctx.fillStyle = stone[0];
        ctx.fillRect(0, 0, s, s);
        speckle(ctx, s, stone, 700, [2, 5], 'su');
        bevel(ctx, s, 0.08, 0.18);
      }),
    };
  }
  groundCache.set(theme, set);
  return set;
}

/** Materials for the theme's own ground block ('#'). */
export function groundMaterials(theme: ThemeId): GroundSet {
  const t = groundTextures(theme);
  const mk = (map: THREE.Texture, glow?: THREE.Texture) =>
    new THREE.MeshStandardMaterial({
      map,
      roughness: theme === 'snow' ? 0.65 : theme === 'candy' ? 0.5 : 0.9,
      metalness: 0,
      ...(glow ? { emissive: new THREE.Color('#ff5a10'), emissiveMap: glow, emissiveIntensity: 1.4 } : {}),
    });
  return { top: mk(t.top, t.glow), side: mk(t.side), under: mk(t.under) };
}

/* ------------------------------------------------------------------ */
/* rock base under the level (floating island)                          */
/* ------------------------------------------------------------------ */

/**
 * Hangs a rocky, earthy base under the level's large ground areas so it reads as a floating island,
 * plus a few stalactites. Small obby steps stay clean.
 */
export function buildUnderside(def: GameDef, theme: ThemeId, under: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const { w, h, d, blocks } = def;
  const low = new Int16Array(w * d).fill(-1);
  for (let z = 0; z < d; z++)
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++) {
        const c = blocks[(y * d + z) * w + x];
        if (!isSolidChar(c) && c !== B.KILL) continue;
        if (c === '#') low[z * w + x] = y;
        break;
      }
  // Connected areas; only big ones get a rock base.
  const comp = new Int32Array(w * d).fill(-1);
  const sizes: number[] = [];
  for (let i = 0; i < w * d; i++) {
    if (low[i] < 0 || comp[i] >= 0) continue;
    const id = sizes.length;
    let n = 0;
    const stack = [i];
    comp[i] = id;
    while (stack.length) {
      const j = stack.pop()!;
      n++;
      const x = j % w, z = Math.floor(j / w);
      for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
        if (nx < 0 || nz < 0 || nx >= w || nz >= d) continue;
        const k = nz * w + nx;
        if (low[k] >= 0 && comp[k] < 0 && Math.abs(low[k] - low[j]) <= 1) {
          comp[k] = id;
          stack.push(k);
        }
      }
    }
    sizes.push(n);
  }
  // Distance from each ground column to the edge of its area.
  const dist = new Int16Array(w * d).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < w * d; i++) {
    if (low[i] < 0 || sizes[comp[i]] < 9) continue;
    const x = i % w, z = Math.floor(i / w);
    const edge = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]].some(([nx, nz]) => nx < 0 || nz < 0 || nx >= w || nz >= d || comp[nz * w + nx] !== comp[i]);
    if (edge) {
      dist[i] = 0;
      queue.push(i);
    }
  }
  for (let q = 0; q < queue.length; q++) {
    const j = queue[q];
    const x = j % w, z = Math.floor(j / w);
    for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
      if (nx < 0 || nz < 0 || nx >= w || nz >= d) continue;
      const k = nz * w + nx;
      if (dist[k] < 0 && comp[k] === comp[j] && sizes[comp[k]] >= 9) {
        dist[k] = dist[j] + 1;
        queue.push(k);
      }
    }
  }
  const rnd = rngFrom(def.id + ':under');
  const cells: [number, number, number, number][] = [];
  const tips: [number, number, number, number][] = [];
  for (let i = 0; i < w * d; i++) {
    if (dist[i] < 0) continue;
    const x = i % w, z = Math.floor(i / w);
    const n = noise2(x * 0.35, z * 0.35);
    const depth = Math.max(1, Math.round(1 + Math.min(dist[i], 7) * 0.85 + n * 1.3 + rnd() * 0.6));
    for (let k = 1; k <= depth; k++) cells.push([x, low[i] - k, z, k / (depth + 1)]);
    if (dist[i] >= 2 && rnd() < 0.18) tips.push([x + 0.5, low[i] - depth, z + 0.5, 1.2 + rnd() * 2.2]);
  }
  if (cells.length) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), under, cells.length);
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    cells.forEach(([x, y, z, t], k) => {
      mesh.setMatrixAt(k, m.makeTranslation(x + 0.5, y + 0.5, z + 0.5));
      mesh.setColorAt(k, col.setScalar(1 - t * 0.45));
    });
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  if (tips.length) {
    const pal = PALETTES[theme];
    const cone = new THREE.ConeGeometry(0.55, 1, 6);
    cone.rotateX(Math.PI);
    cone.translate(0, -0.5, 0);
    const mesh = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.dirt).multiplyScalar(0.7), roughness: 1, flatShading: true }), tips.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    tips.forEach(([x, y, z, len], k) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6);
      mesh.setMatrixAt(k, m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, len, 1)));
    });
    g.add(mesh);
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* grass tufts, flowers and mushrooms on the ground                     */
/* ------------------------------------------------------------------ */

const tuftCache = new Map<string, THREE.Texture>();
function tuftTexture(kind: 'grass' | 'flower', theme: ThemeId) {
  const key = kind + theme;
  const hit = tuftCache.get(key);
  if (hit) return hit;
  const greens = theme === 'day' ? ['#4fa33c', '#62b84a', '#3f8f30', '#78c95c'] : ['#8a9c3b', '#9caf48', '#7a8a30', '#b3c35a'];
  const t = canvasTex(128, (ctx, s) => {
    const r = rngFrom(key);
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 22; i++) {
      const x = s * (0.08 + r() * 0.84);
      const hgt = s * (0.35 + r() * 0.6);
      const lean = (r() - 0.5) * s * 0.25;
      ctx.fillStyle = greens[Math.floor(r() * greens.length)];
      ctx.beginPath();
      ctx.moveTo(x - s * 0.03, s);
      ctx.quadraticCurveTo(x + lean * 0.3, s - hgt * 0.6, x + lean, s - hgt);
      ctx.quadraticCurveTo(x + lean * 0.3 + s * 0.02, s - hgt * 0.5, x + s * 0.03, s);
      ctx.fill();
    }
    if (kind === 'flower') {
      const petals = ['#ffffff', '#ffd24a', '#ff7eb6', '#b197fc', '#ff8a5c'];
      for (let i = 0; i < 3; i++) {
        const x = s * (0.2 + r() * 0.6), y = s * (0.15 + r() * 0.3);
        ctx.strokeStyle = greens[2];
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, s);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.fillStyle = petals[Math.floor(r() * petals.length)];
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * 7, y + Math.sin(a) * 7, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#ffcf33';
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  tuftCache.set(key, t);
  return t;
}

/** Little details on top of open ground blocks. Walk-through, so they never get in the way. */
export function buildDecor(def: GameDef, theme: ThemeId): THREE.Group | null {
  const pal = PALETTES[theme];
  if (pal.decor === 'none') return null;
  const { w, h, d, blocks } = def;
  const at = (x: number, y: number, z: number) => (y >= h ? B.EMPTY : blocks[(y * d + z) * w + x]);
  const rnd = rngFrom(def.id + ':decor');
  const spots: [number, number, number][] = [];
  for (let y = 0; y < h; y++)
    for (let z = 0; z < d; z++)
      for (let x = 0; x < w; x++) {
        if (blocks[(y * d + z) * w + x] !== '#') continue;
        if (at(x, y + 1, z) !== B.EMPTY || at(x, y + 2, z) !== B.EMPTY) continue;
        if (rnd() < (pal.decor === 'grass' ? 0.3 : 0.07)) spots.push([x + 0.2 + rnd() * 0.6, y + 1, z + 0.2 + rnd() * 0.6]);
      }
  if (!spots.length) return null;
  const g = new THREE.Group();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  if (pal.decor === 'grass') {
    const blade = new THREE.PlaneGeometry(0.7, 0.42);
    blade.translate(0, 0.21, 0);
    const cross = mergeGeometries([blade, blade.clone().rotateY(Math.PI / 2)])!;
    for (const kind of ['grass', 'flower'] as const) {
      const mine = spots.filter((_, i) => (kind === 'flower') === (i % 5 === 0 && theme === 'day'));
      if (!mine.length) continue;
      const mat = new THREE.MeshStandardMaterial({ map: tuftTexture(kind, theme), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
      const mesh = new THREE.InstancedMesh(cross, mat, mine.length);
      mine.forEach(([x, y, z], k) => {
        q.setFromAxisAngle(up, rnd() * Math.PI);
        const s = 0.7 + rnd() * 0.6;
        mesh.setMatrixAt(k, m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s)));
      });
      mesh.receiveShadow = true;
      g.add(mesh);
    }
  } else {
    const stem = new THREE.CylinderGeometry(0.035, 0.05, 0.2, 6);
    stem.translate(0, 0.1, 0);
    const cap = new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.scale(1, 0.7, 1);
    cap.translate(0, 0.19, 0);
    const stems = new THREE.InstancedMesh(stem, new THREE.MeshStandardMaterial({ color: '#d8d4ff', roughness: 0.8 }), spots.length);
    const caps = new THREE.InstancedMesh(cap, new THREE.MeshStandardMaterial({ color: '#7cf2ff', emissive: '#3ad7ff', emissiveIntensity: 1.6, roughness: 0.4 }), spots.length);
    spots.forEach(([x, y, z], k) => {
      const s = 0.7 + rnd() * 0.9;
      q.setFromAxisAngle(up, rnd() * 6);
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
      stems.setMatrixAt(k, m);
      caps.setMatrixAt(k, m);
    });
    g.add(stems, caps);
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* the wider world: sea, islands, mountains, clouds                     */
/* ------------------------------------------------------------------ */

function faceColored(geo: THREE.BufferGeometry, pick: (y: number, ny: number) => THREE.Color): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let f = 0; f < pos.count; f += 3) {
    a.fromBufferAttribute(pos, f);
    b.fromBufferAttribute(pos, f + 1);
    c.fromBufferAttribute(pos, f + 2);
    n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    const color = pick((a.y + b.y + c.y) / 3, n.y);
    for (let k = 0; k < 3; k++) col.set([color.r, color.g, color.b], (f + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function jitter(geo: THREE.BufferGeometry, amount: (x: number, y: number, z: number) => number) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 1 + amount(x, y, z);
    pos.setXYZ(i, x * k, y, z * k);
  }
}

function landGeometry(def: GameDef, theme: ThemeId, quality: 'high' | 'low'): THREE.BufferGeometry {
  const pal = PALETTES[theme];
  const rnd = rngFrom(def.id + ':land');
  const [sand, grass, rock, peak] = pal.land.map((c) => new THREE.Color(c));
  const parts: THREE.BufferGeometry[] = [];
  const cx = def.w / 2, cz = def.d / 2;
  const tint = (c: THREE.Color) => c.clone().multiplyScalar(0.9 + rnd() * 0.2);

  // Big mountains around the horizon, with a few gaps of open sea.
  const peaks = quality === 'high' ? 14 : 9;
  for (let i = 0; i < peaks; i++) {
    if (rnd() < 0.22) continue;
    const ang = (i / peaks) * Math.PI * 2 + rnd() * 0.3;
    const dist = 125 + rnd() * 90;
    const r = 26 + rnd() * 34;
    const hgt = 38 + rnd() * 62;
    const seed = rnd() * 50;
    const geo = new THREE.ConeGeometry(r, hgt, 10, 6, true);
    jitter(geo, (x, y, z) => {
      const t = (y + hgt / 2) / hgt;
      return noise2(Math.atan2(z, x) * 1.6 + seed, t * 3.2) * 0.3 * (1 - t * 0.4);
    });
    geo.translate(cx + Math.cos(ang) * dist, SEA_LEVEL - 3 + hgt / 2, cz + Math.sin(ang) * dist);
    const base = SEA_LEVEL - 3;
    parts.push(
      faceColored(geo, (y) => {
        const t = (y - base) / hgt + (rnd() - 0.5) * 0.1;
        return tint(t < 0.1 ? sand : t < 0.42 ? grass : t < 0.74 ? rock : peak);
      }),
    );
  }

  // Closer flat-topped islands with trees.
  const islands = quality === 'high' ? 7 : 4;
  const [leaf, trunk] = pal.tree.map((c) => new THREE.Color(c));
  for (let i = 0; i < islands; i++) {
    const ang = (i / islands) * Math.PI * 2 + rnd() * 0.6 + 0.3;
    const dist = 52 + rnd() * 40;
    const r = 7 + rnd() * 9;
    const ix = cx + Math.cos(ang) * dist, iz = cz + Math.sin(ang) * dist;
    const top = SEA_LEVEL + 1.5 + rnd() * 2.5;
    const geo = new THREE.CylinderGeometry(r * 0.72, r, top - SEA_LEVEL + 3, 11, 2);
    const seed = rnd() * 50;
    jitter(geo, (x, _y, z) => noise2(Math.atan2(z, x) * 1.8 + seed, 0.5) * 0.22);
    geo.translate(ix, (top + SEA_LEVEL - 3) / 2, iz);
    parts.push(faceColored(geo, (y, ny) => tint(ny > 0.6 ? grass : y > top - 1.2 ? sand.clone().lerp(grass, 0.35) : sand)));
    const trees = 2 + Math.floor(rnd() * (r / 2));
    for (let t = 0; t < trees; t++) {
      const a = rnd() * Math.PI * 2, rr = rnd() * r * 0.5;
      const tx = ix + Math.cos(a) * rr, tz = iz + Math.sin(a) * rr;
      const s = 0.8 + rnd() * 0.9;
      const stem = new THREE.CylinderGeometry(0.25 * s, 0.35 * s, 1.6 * s, 6);
      stem.translate(tx, top + 0.8 * s, tz);
      parts.push(faceColored(stem, () => trunk));
      for (let layer = 0; layer < 2; layer++) {
        const cone = new THREE.ConeGeometry((1.7 - layer * 0.5) * s, (2.4 - layer * 0.4) * s, 7);
        cone.translate(tx, top + (2.4 + layer * 1.3) * s, tz);
        parts.push(faceColored(cone, (_y, ny) => tint(ny < 0 ? leaf.clone().multiplyScalar(0.6) : leaf)));
      }
    }
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

function cloudGeometry(def: GameDef, theme: ThemeId, quality: 'high' | 'low'): THREE.BufferGeometry {
  const rnd = rngFrom(def.id + ':clouds');
  const base = new THREE.Color(PALETTES[theme].cloud);
  const shade = base.clone().multiplyScalar(0.78);
  const parts: THREE.BufferGeometry[] = [];
  const n = quality === 'high' ? 22 : 12;
  for (let i = 0; i < n; i++) {
    const ang = rnd() * Math.PI * 2;
    const low = i % 5 === 0;
    const dist = low ? 45 + rnd() * 60 : 30 + rnd() * 150;
    const y = low ? SEA_LEVEL + 4 + rnd() * 6 : 20 + rnd() * 26;
    const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
    const puffs = 4 + Math.floor(rnd() * 4);
    const size = 2 + rnd() * 3;
    for (let p = 0; p < puffs; p++) {
      const r = size * (0.6 + rnd() * 0.6) * (p === 0 || p === puffs - 1 ? 0.7 : 1);
      const geo = new THREE.IcosahedronGeometry(r, 1);
      geo.scale(1, 0.62, 1);
      geo.translate(x + (p - puffs / 2) * size * 0.9, y + rnd() * size * 0.5, z + (rnd() - 0.5) * size);
      parts.push(faceColored(geo, (_y, ny) => (ny < -0.2 ? shade : base)));
    }
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

export class Scenery {
  readonly group = new THREE.Group();
  private clouds: THREE.Mesh;
  private sea: THREE.Mesh;
  private seaMat: THREE.ShaderMaterial;

  constructor(def: GameDef, theme: ThemeId, quality: 'high' | 'low') {
    const pal = PALETTES[theme];
    const cx = def.w / 2, cz = def.d / 2;

    this.seaMat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          time: { value: 0 },
          deep: { value: new THREE.Color(pal.sea[0]) },
          shallow: { value: new THREE.Color(pal.sea[1]) },
          sky: { value: new THREE.Color('#ffffff') },
          sunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3) },
          sunCol: { value: new THREE.Color(pal.sun) },
          lava: { value: pal.lavaSea ? 1 : 0 },
        },
      ]),
      vertexShader: /* glsl */ `
        varying vec3 vW;
        #include <fog_pars_vertex>
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vec4 mvPosition = viewMatrix * w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform float time;
        uniform vec3 deep;
        uniform vec3 shallow;
        uniform vec3 sky;
        uniform vec3 sunDir;
        uniform vec3 sunCol;
        uniform float lava;
        varying vec3 vW;
        #include <fog_pars_fragment>
        float wave(vec2 p) {
          float sp = lava > 0.5 ? 0.35 : 1.0;
          return sin(p.x * 0.32 + time * 1.1 * sp) * 0.5 + sin(p.y * 0.27 - time * 0.9 * sp) * 0.5
               + sin((p.x + p.y) * 0.61 + time * 1.7 * sp) * 0.25 + sin((p.x - p.y) * 1.37 - time * 2.3 * sp) * 0.12
               + sin(p.x * 2.9 + p.y * 1.3 + time * 3.1 * sp) * 0.05;
        }
        void main() {
          vec2 p = vW.xz;
          float e = 0.2;
          vec3 n = normalize(vec3(wave(p - vec2(e, 0.0)) - wave(p + vec2(e, 0.0)), 2.0 * e * 3.0, wave(p - vec2(0.0, e)) - wave(p + vec2(0.0, e))));
          vec3 v = normalize(cameraPosition - vW);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
          float swell = wave(p * 0.5) * 0.5 + 0.5;
          vec3 col = mix(deep, shallow, 0.25 + swell * 0.35);
          if (lava > 0.5) {
            float crust = smoothstep(0.35, 0.75, wave(p * 0.7 + 13.0) * 0.5 + 0.5);
            col = mix(shallow * 1.6, deep * 0.6, crust);
          } else {
            col = mix(col, sky, clamp(fres * 0.85, 0.0, 0.9));
          }
          vec3 r = reflect(-v, n);
          float spec = pow(max(dot(r, normalize(sunDir)), 0.0), 140.0);
          col += sunCol * spec * (lava > 0.5 ? 0.6 : 2.2);
          gl_FragColor = vec4(col, 1.0);
          #include <fog_fragment>
        }`,
    });
    const seaGeo = new THREE.CircleGeometry(700, 48);
    seaGeo.rotateX(-Math.PI / 2);
    this.sea = new THREE.Mesh(seaGeo, this.seaMat);
    this.sea.position.set(cx, SEA_LEVEL, cz);
    this.group.add(this.sea);

    const land = new THREE.Mesh(
      landGeometry(def, theme, quality),
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0, ...(theme === 'lava' ? { emissive: '#2a0800' } : {}) }),
    );
    this.group.add(land);

    this.clouds = new THREE.Mesh(
      cloudGeometry(def, theme, quality),
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, emissive: new THREE.Color(pal.cloud), emissiveIntensity: theme === 'night' ? 0.08 : 0.28 }),
    );
    this.clouds.position.set(cx, 0, cz);
    this.group.add(this.clouds);
  }

  update(time: number, sunDir: THREE.Vector3, skyLow: THREE.Color) {
    const u = this.seaMat.uniforms;
    u.time.value = time;
    u.sunDir.value.copy(sunDir);
    u.sky.value.copy(skyLow);
    this.clouds.rotation.y = time * 0.004;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose?.();
    });
  }
}
