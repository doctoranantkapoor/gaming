/**
 * Real-world textures for the Titans match (photo-scanned ground, rock, bark, walls, roofs, metal),
 * all CC0 from ambientCG, shrunk to 512 px WebP in public/titan/tex. Loaded once and shared.
 */
import * as THREE from 'three';

export type TexName =
  | 'grass'
  | 'meadow'
  | 'sand'
  | 'dune'
  | 'snow'
  | 'rock'
  | 'cliff'
  | 'gravel'
  | 'jungle'
  | 'soil'
  | 'bark'
  | 'plaster'
  | 'paint'
  | 'brick'
  | 'concrete'
  | 'planks'
  | 'wood'
  | 'steel'
  | 'container'
  | 'tiles'
  | 'slate'
  | 'asphalt'
  | 'fabric'
  | 'hide';

const BASE = `${import.meta.env.BASE_URL ?? '/'}titan/tex/`;
const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();
let maxAniso = 4;

/** Tell the loader how sharp textures may be on this device (call once with the renderer). */
export function setAnisotropy(r: THREE.WebGLRenderer, high: boolean) {
  maxAniso = high ? Math.min(8, r.capabilities.getMaxAnisotropy()) : 2;
}

const loaded = new Set<string>();
const waiting = new Map<string, THREE.Texture[]>();

function load(file: string, color: boolean): THREE.Texture {
  let t = cache.get(file);
  if (!t) {
    t = loader.load(BASE + file, (tex) => {
      loaded.add(file);
      for (const c of waiting.get(file) ?? []) {
        c.image = tex.image;
        c.needsUpdate = true;
      }
      waiting.delete(file);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(file, t);
  }
  return t;
}

/** A texture repeated `repeat` times per UV unit (one shared copy per file and repeat). */
function variant(file: string, color: boolean, repeat: number): THREE.Texture {
  const key = `${file}@${repeat}`;
  let t = cache.get(key);
  if (!t) {
    const base = load(file, color);
    if (repeat === 1) return base;
    // A fresh texture (not clone(), which flags an upload before the picture has arrived).
    t = new THREE.Texture();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = base.anisotropy;
    t.colorSpace = base.colorSpace;
    t.repeat.set(repeat, repeat);
    if (loaded.has(file)) {
      t.image = base.image;
      t.needsUpdate = true;
    } else {
      if (!waiting.has(file)) waiting.set(file, []);
      waiting.get(file)!.push(t);
    }
    cache.set(key, t);
  }
  return t;
}

/** The colour picture of a texture. */
export const colorTex = (n: TexName | 'leaves' | 'needles', repeat = 1) => variant(`${n}.webp`, true, repeat);
/** Its bumps (normal map). */
export const normalTex = (n: TexName, repeat = 1) => variant(`${n}_n.webp`, false, repeat);

/**
 * A real-looking material from a texture. `repeat` is how many times the picture fits per unit of
 * the mesh's UVs (geometry built in metres with uv = metres gives one picture per `1/repeat` m).
 */
export function pbr(
  n: TexName,
  opts: { repeat?: number; tint?: THREE.ColorRepresentation; rough?: number; metal?: number; bump?: number; side?: THREE.Side } = {},
) {
  const r = opts.repeat ?? 1;
  const b = opts.bump ?? 1;
  return new THREE.MeshStandardMaterial({
    map: colorTex(n, r),
    normalMap: normalTex(n, r),
    normalScale: new THREE.Vector2(b, b),
    color: opts.tint ?? 0xffffff,
    roughness: opts.rough ?? 0.9,
    metalness: opts.metal ?? 0,
    side: opts.side ?? THREE.FrontSide,
  });
}

/** Forget every texture (when the match view is thrown away). */
export function disposeTextures() {
  for (const t of cache.values()) t.dispose();
  cache.clear();
  loaded.clear();
  waiting.clear();
}

/** Every texture file, so the lobby can warm the browser cache before the match. */
export const ALL_TEXTURES = [
  ...(
    [
      'grass',
      'meadow',
      'sand',
      'dune',
      'snow',
      'rock',
      'cliff',
      'gravel',
      'jungle',
      'soil',
      'bark',
      'plaster',
      'paint',
      'brick',
      'concrete',
      'planks',
      'wood',
      'steel',
      'container',
      'tiles',
      'slate',
      'asphalt',
      'fabric',
      'hide',
    ] as TexName[]
  ).flatMap((n) => [`${n}.webp`, `${n}_n.webp`]),
  'leaves.webp',
  'needles.webp',
].map((f) => BASE + f);

/** Start downloading all textures in the background (cheap if already cached). */
export function warmTextures() {
  for (const u of ALL_TEXTURES) {
    const i = new Image();
    i.decoding = 'async';
    i.src = u;
  }
}
