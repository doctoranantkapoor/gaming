/**
 * The real-looking world of a Titans match: a physical sky, an ocean with sun glitter, ground made
 * from photo textures (grass, sand, snow, rock) blended by slope, trees with real leaves, grass,
 * rocks, flat-roofed concrete houses with water tanks, and wooden supply crates.
 */
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { colorTex, normalTex, pbr, type TexName } from './assets';
import { NO_LAND, deckAt, fbm, rng, type Deck, type Flora, type Kind, type Obstacle, type TitanId } from './world';

export const SUN_DIR = new THREE.Vector3(0.45, 0.62, 0.35).normalize();
export const HAZE = new THREE.Color('#b4cde0');

/* ---------------- sky ---------------- */

function skyMesh() {
  const sky = new Sky();
  sky.scale.setScalar(1000);
  const mat = sky.material as THREE.ShaderMaterial;
  mat.uniforms.skyGain = { value: 0.62 };
  mat.fragmentShader = mat.fragmentShader
    .replace('uniform float time;', 'uniform float time;\nuniform float skyGain;')
    .replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * skyGain, 1.0 );');
  const u = mat.uniforms;
  u.turbidity.value = 2.4;
  u.rayleigh.value = 1.1;
  u.mieCoefficient.value = 0.003;
  u.mieDirectionalG.value = 0.82;
  u.sunPosition.value.copy(SUN_DIR).multiplyScalar(1000);
  u.cloudCoverage.value = 0.32;
  u.cloudDensity.value = 0.5;
  u.cloudElevation.value = 0.55;
  return sky;
}

export function makeSkyDome() {
  return skyMesh();
}

/** Light from the sky for shiny and rough things alike (image-based lighting). */
export function makeEnvironment(r: THREE.WebGLRenderer): THREE.Texture {
  const pm = new THREE.PMREMGenerator(r);
  const sc = new THREE.Scene();
  sc.add(skyMesh());
  // A dark sea below the horizon so reflections are not all sky.
  const sea = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1b4f6b, side: THREE.BackSide }));
  sc.add(sea);
  const t = pm.fromScene(sc, 0.02, 0.1, 1000).texture;
  pm.dispose();
  return t;
}

/* ---------------- ocean ---------------- */

export function makeOcean() {
  const geo = new THREE.PlaneGeometry(1600, 1600, 140, 140);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        time: { value: 0 },
        deep: { value: new THREE.Color('#05304a') },
        shallow: { value: new THREE.Color('#0d6a86') },
        skyLow: { value: new THREE.Color('#c4dcec') },
        skyHigh: { value: new THREE.Color('#5d93d1') },
        sunDir: { value: SUN_DIR.clone() },
        sunCol: { value: new THREE.Color('#fff2d8') },
      },
    ]),
    vertexShader: /* glsl */ `
      uniform float time;
      varying vec3 vW;
      varying vec3 vN;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        float a = sin(w.x * 0.05 + time * 0.9) * 0.35 + sin(w.z * 0.07 + time * 1.1) * 0.25 + sin((w.x + w.z) * 0.13 + time * 1.7) * 0.12 + sin((w.x - w.z) * 0.21 - time * 2.1) * 0.06;
        w.y += a;
        float dx = cos(w.x * 0.05 + time * 0.9) * 0.0175 + cos((w.x + w.z) * 0.13 + time * 1.7) * 0.0156 + cos((w.x - w.z) * 0.21 - time * 2.1) * 0.0126;
        float dz = cos(w.z * 0.07 + time * 1.1) * 0.0175 + cos((w.x + w.z) * 0.13 + time * 1.7) * 0.0156 - cos((w.x - w.z) * 0.21 - time * 2.1) * 0.0126;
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
      uniform vec3 skyLow;
      uniform vec3 skyHigh;
      uniform vec3 sunDir;
      uniform vec3 sunCol;
      varying vec3 vW;
      varying vec3 vN;
      #include <fog_pars_fragment>
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float rip(vec2 p) {
        return vn(p * 0.32 + time * vec2(0.09, 0.05)) * 0.5 + vn(p * 0.85 - time * vec2(0.12, -0.08)) * 0.3 + vn(p * 2.2 + time * vec2(-0.25, 0.18)) * 0.2;
      }
      void main() {
        vec2 p = vW.xz;
        float e = 0.5;
        float dist = length(cameraPosition - vW);
        float fine = exp(-dist / 70.0);
        float h0 = rip(p);
        vec3 n = normalize(vN + vec3(h0 - rip(p + vec2(e, 0.0)), 0.0, h0 - rip(p + vec2(0.0, e))) * 1.4 * fine);
        vec3 v = normalize(cameraPosition - vW);
        float ct = max(dot(v, n), 0.0);
        float fres = 0.02 + 0.98 * pow(1.0 - ct, 5.0);
        vec3 r = reflect(-v, n);
        vec3 sky = mix(skyLow, skyHigh, clamp(r.y * 1.4, 0.0, 1.0));
        vec3 water = mix(shallow, deep, clamp(pow(1.0 - ct, 0.8), 0.0, 1.0));
        water += vec3(0.0, 0.06, 0.055) * clamp(vW.y * 1.4 + 0.2, 0.0, 1.0);
        vec3 col = mix(water, sky, fres);
        float sd = max(dot(r, sunDir), 0.0);
        col += sunCol * (pow(sd, 600.0) * 8.0 * fine + pow(sd, 220.0) * 0.35);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

/* ---------------- ground ---------------- */

interface GroundLook {
  a: TexName;
  b: TexName;
  c: TexName;
  ta: number;
  tb: number;
  tc: number;
}
const GROUND: Record<TitanId, GroundLook> = {
  turtle: { a: 'grass', b: 'meadow', c: 'cliff', ta: 0xc8d8b0, tb: 0xc0c0a8, tc: 0xd8d2c4 },
  whale: { a: 'snow', b: 'rock', c: 'cliff', ta: 0xffffff, tb: 0xc8d2dc, tc: 0xaeb8c4 },
  crab: { a: 'sand', b: 'dune', c: 'cliff', ta: 0xffffff, tb: 0xffffff, tc: 0xd9a77a },
  serpent: { a: 'gravel', b: 'rock', c: 'rock', ta: 0x8a8484, tb: 0x6e5a56, tc: 0x5a4a48 },
  mammoth: { a: 'jungle', b: 'soil', c: 'cliff', ta: 0xc0d0a8, tb: 0xd0c8b8, tc: 0xbfc4a8 },
  king: { a: 'grass', b: 'meadow', c: 'cliff', ta: 0xd0e0b8, tb: 0xc8c8b0, tc: 0xe0d6c0 },
};
const GROUND_SCALE = 0.22;

/**
 * Land material: three photo textures blended per point. Vertex colour carries the mix:
 * red = second ground (patches), green = cliff (steep), blue = the creature's edge.
 */
export function groundMaterial(k: Kind) {
  const g = GROUND[k.id];
  const mat = new THREE.MeshStandardMaterial({
    map: colorTex(g.a, GROUND_SCALE),
    normalMap: normalTex(g.a, GROUND_SCALE),
    color: g.ta,
    vertexColors: true,
    roughness: k.id === 'whale' ? 0.75 : 0.95,
    metalness: 0,
  });
  const rim = new THREE.Color(k.colors.rim);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.mapB = { value: colorTex(g.b, GROUND_SCALE) };
    sh.uniforms.mapC = { value: colorTex(g.c, 1) };
    sh.uniforms.normB = { value: normalTex(g.b, GROUND_SCALE) };
    sh.uniforms.normC = { value: normalTex(g.c, 1) };
    sh.uniforms.tintB = { value: new THREE.Color(g.tb) };
    sh.uniforms.tintC = { value: new THREE.Color(g.tc) };
    sh.uniforms.rimCol = { value: rim };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPosL;\nvarying vec3 vNrmL;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPosL = position;\nvNrmL = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D mapB;
        uniform sampler2D mapC;
        uniform sampler2D normB;
        uniform sampler2D normC;
        uniform vec3 tintB;
        uniform vec3 tintC;
        uniform vec3 rimCol;
        varying vec3 vPosL;
        varying vec3 vNrmL;
        vec3 triW() {
          vec3 b = pow(abs(normalize(vNrmL)), vec3(4.0));
          return b / (b.x + b.y + b.z);
        }
        vec4 tri(sampler2D t, float s) {
          vec3 b = triW();
          return texture2D(t, vPosL.zy * s) * b.x + texture2D(t, vPosL.xz * s) * b.y + texture2D(t, vPosL.xy * s) * b.z;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec3 cA = texture2D(map, vMapUv).rgb * 0.62 + texture2D(map, vMapUv * 0.27 + 0.31).rgb * 0.38;
        vec3 cB = texture2D(mapB, vMapUv * 0.83 + 0.17).rgb;
        vec3 cC = tri(mapC, 0.14).rgb;
        vec3 col = mix(cA * diffuse, cB * tintB, vColor.r);
        col = mix(col, cC * tintC, vColor.g);
        col = mix(col, cC * rimCol * 1.6, vColor.b);
        diffuseColor.rgb = col;`,
      )
      .replace('#include <color_fragment>', '')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        vec3 nA = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
        vec3 nB = texture2D(normB, vNormalMapUv * 0.83 + 0.17).xyz * 2.0 - 1.0;
        vec3 nC = tri(normC, 0.14).xyz * 2.0 - 1.0;
        vec3 mapN = normalize(mix(mix(nA, nB, vColor.r), nC, max(vColor.g, vColor.b)));
        mapN.xy *= normalScale;
        normal = normalize(tbn * mapN);`,
      );
  };
  mat.customProgramCacheKey = () => `ground-${k.id}`;
  return mat;
}

/** The land on a Titan's back as a mesh, with the texture mix in its vertex colours. */
export function deckGeometry(d: Deck): THREE.BufferGeometry {
  const { nx, nz, hx, hz } = d;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  const land = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const n = j * nx + i;
      let x = -hx + i;
      let z = -hz + j;
      let h = d.h[n];
      if (h === NO_LAND) {
        const e = Math.sqrt((x / hx) ** 2 + (z / hz) ** 2) || 1;
        x /= e;
        z /= e;
        h = 0.95;
      } else land[n] = 1;
      pos.set([x, h, z], n * 3);
      uv.set([x, z], n * 2);
      const slope = Math.max(Math.abs(deckAt(d, x + 1, z) - deckAt(d, x - 1, z)), Math.abs(deckAt(d, x, z + 1) - deckAt(d, x, z - 1))) / 2;
      const e = (x / hx) ** 2 + (z / hz) ** 2;
      const patch = Math.max(0, Math.min(1, fbm(x / 11, z / 11, 91) * 1.8 + 0.1));
      const cliff = slope > 0.55 && slope < 50 ? Math.min(1, (slope - 0.55) * 1.6) : 0;
      const rim = e > 0.82 ? Math.min(1, (e - 0.82) * 7) : 0;
      col.set([patch, cliff, rim], n * 3);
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
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The creature's skin: its colour with leathery bumps. */
export function skinMaterial(color: number) {
  return new THREE.MeshStandardMaterial({ color, normalMap: normalTex('hide', 14), normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.62, metalness: 0 });
}

/* ---------------- grass ---------------- */

let grassTex: THREE.CanvasTexture | null = null;
function grassTexture() {
  if (grassTex) return grassTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  let s = 7;
  const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const x = 8 + R() * 112;
    const h = 50 + R() * 74;
    const lean = (R() - 0.5) * 34;
    const w = 2 + R() * 3;
    const l = 30 + R() * 22;
    g.fillStyle = `hsl(${72 + R() * 26}, ${26 + R() * 20}%, ${l}%)`;
    g.beginPath();
    g.moveTo(x - w, 128);
    g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h);
    g.quadraticCurveTo(x + lean * 0.3 + w * 0.4, 128 - h * 0.6, x + w, 128);
    g.fill();
  }
  grassTex = new THREE.CanvasTexture(c);
  grassTex.colorSpace = THREE.SRGBColorSpace;
  return grassTex;
}

/** Tufts of grass scattered over grassy land (instanced crossed cards). */
export function grassField(d: Deck, seed: number, density = 1): THREE.InstancedMesh | null {
  const id = d.kind.id;
  if (id !== 'turtle' && id !== 'mammoth' && id !== 'king') return null;
  const R = rng(seed);
  const n = Math.round((id === 'king' ? 2600 : 1600) * density);
  const a = new THREE.PlaneGeometry(0.8, 0.36);
  a.translate(0, 0.17, 0);
  const b = a.clone().rotateY(Math.PI / 2);
  const geo = mergeGeometries([a, b]);
  const mat = new THREE.MeshStandardMaterial({ map: grassTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, color: id === 'mammoth' ? 0xa8c080 : 0xc0d49a });
  const im = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let k = 0;
  for (let t = 0; t < n * 4 && k < n; t++) {
    const x = (R() * 2 - 1) * d.hx * 0.92;
    const z = (R() * 2 - 1) * d.hz * 0.92;
    if ((x / d.hx) ** 2 + (z / d.hz) ** 2 > 0.78) continue;
    const h = deckAt(d, x, z);
    if (h === NO_LAND) continue;
    const sl = Math.abs(deckAt(d, x + 1, z) - deckAt(d, x - 1, z)) + Math.abs(deckAt(d, x, z + 1) - deckAt(d, x, z - 1));
    if (sl > 1.4) continue;
    if (d.obstacles.some((o) => (o.kind === 'house' || o.kind === 'tower') && Math.abs(o.x - x) < o.w / 2 + 0.3 && Math.abs(o.z - z) < o.d / 2 + 0.3)) continue;
    const s = 0.7 + R() * 0.9;
    q.setFromAxisAngle(up, R() * Math.PI);
    m.compose(new THREE.Vector3(x, h - 0.05, z), q, new THREE.Vector3(s, s * (0.8 + R() * 0.6), s));
    im.setMatrixAt(k++, m);
  }
  im.count = k;
  im.receiveShadow = true;
  return im;
}

/* ---------------- rocks ---------------- */

/** A lumpy boulder shape (unit size), the same on every device for a seed. */
export function rockGeometry(seed: number) {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * 1.3 + seed, v.z * 1.3 - seed, 5) * 0.28 + fbm(v.y * 2.7, v.x * 2.7, 9) * 0.12;
    v.multiplyScalar(1 + n);
    if (v.y < -0.3) v.y = -0.3 + (v.y + 0.3) * 0.3;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

const matCache = new Map<string, THREE.Material>();
function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = matCache.get(key) as T | undefined;
  if (!m) {
    m = make();
    matCache.set(key, m);
  }
  return m;
}

export function rockMaterial(k: Kind) {
  const tint = new THREE.Color(k.colors.rock).lerp(new THREE.Color(0xffffff), 0.45);
  return cached(`rock-${k.id}`, () => pbr(k.id === 'serpent' ? 'rock' : 'cliff', { repeat: 0.6, tint, rough: 0.92, bump: 1.4 }));
}

/* ---------------- trees ---------------- */

export interface TreePart {
  geo: THREE.BufferGeometry;
  mat: THREE.Material | THREE.Material[];
  /** Where one copy goes for a tree: position, scale and turn. */
  place: (o: Obstacle) => [number, number, number, number, number, number, number];
}

let foliageTex: THREE.CanvasTexture | null = null;
/** A spray of small leaves on twigs (drawn once), for the cards that make up a tree's crown. */
function foliageTexture() {
  if (foliageTex) return foliageTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  let sd = 11;
  const R = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const twigs: [number, number, number, number][] = [];
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (R() - 0.5) * 2.4;
    const len = 70 + R() * 70;
    twigs.push([128, 210, 128 + Math.cos(a) * len, 210 + Math.sin(a) * len]);
  }
  g.strokeStyle = '#4a3a28';
  g.lineCap = 'round';
  for (const [x0, y0, x1, y1] of twigs) {
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  }
  for (let i = 0; i < 260; i++) {
    const [x0, y0, x1, y1] = twigs[Math.floor(R() * twigs.length)];
    const t = 0.25 + R() * 0.8;
    const x = x0 + (x1 - x0) * t + (R() - 0.5) * 34;
    const y = y0 + (y1 - y0) * t + (R() - 0.5) * 34;
    if (x < 8 || x > 248 || y < 8 || y > 248) continue;
    const l = 24 + R() * 22;
    g.save();
    g.translate(x, y);
    g.rotate(R() * Math.PI * 2);
    const len = 9 + R() * 8;
    g.fillStyle = `hsl(${88 + R() * 28}, ${38 + R() * 22}%, ${l}%)`;
    g.beginPath();
    g.ellipse(0, 0, len, len * 0.45, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = `hsla(${80 + R() * 20}, 50%, ${l + 14}%, 0.55)`;
    g.beginPath();
    g.ellipse(-len * 0.2, -len * 0.12, len * 0.6, len * 0.18, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  foliageTex = new THREE.CanvasTexture(c);
  foliageTex.colorSpace = THREE.SRGBColorSpace;
  foliageTex.anisotropy = 4;
  return foliageTex;
}

function leafMat(tex: 'leaves' | 'needles', tint: number) {
  return cached(`leaf-${tex}-${tint}`, () =>
    new THREE.MeshStandardMaterial({ map: tex === 'leaves' ? foliageTexture() : colorTex(tex), alphaTest: 0.5, side: THREE.DoubleSide, color: tint, roughness: 0.85, metalness: 0 }),
  );
}
function barkMat(tint = 0xffffff) {
  return cached(`bark-${tint}`, () => {
    const m = pbr('bark', { repeat: 1, tint, rough: 0.95, bump: 1.5 });
    m.map!.repeat.set(1, 3);
    m.normalMap!.repeat.set(1, 3);
    return m;
  });
}

/**
 * A round crown of leaf cards (unit radius) around a leafy blob. Every normal points out from the
 * middle, so the crown is lit like one soft ball of leaves instead of many flat cards.
 */
function crownGeometry(seed: number, cards: number, size: number) {
  const R = rng(seed);
  const list: THREE.BufferGeometry[] = [];
  const out = new THREE.Vector3();
  const sphereNormals = (g: THREE.BufferGeometry, cx = 0, cy = 0, cz = 0) => {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      out.set(p.getX(i) - cx * 0.5, p.getY(i) - cy * 0.5 + 0.15, p.getZ(i) - cz * 0.5).normalize();
      n.setXYZ(i, out.x, out.y, out.z);
    }
  };
  for (let i = 0; i < cards; i++) {
    const g = new THREE.PlaneGeometry(size, size);
    const u = R() * 1.7 - 0.7;
    const a = R() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    const dir = new THREE.Vector3(Math.cos(a) * s, u, Math.sin(a) * s);
    const rr = 0.42 + Math.sqrt(R()) * 0.48;
    // Face roughly outwards, with a random twist.
    g.rotateZ(R() * Math.PI * 2);
    g.lookAt(dir.clone().add(new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.9)));
    g.translate(dir.x * rr, dir.y * rr * 0.85, dir.z * rr);
    list.push(g);
  }
  const cardGeo = mergeGeometries(list);
  sphereNormals(cardGeo);
  const core = new THREE.IcosahedronGeometry(0.46, 3);
  const cp = core.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < cp.count; i++) {
    v.fromBufferAttribute(cp, i);
    v.multiplyScalar(1 + fbm(v.x * 3 + seed, v.z * 3 + v.y, 3) * 0.3);
    v.y *= 0.85;
    cp.setXYZ(i, v.x, v.y, v.z);
  }
  sphereNormals(core);
  return mergeGeometries([cardGeo, core].map((g) => (g.index ? g.toNonIndexed() : g)), true);
}

let frondTex: THREE.CanvasTexture | null = null;
/** One palm leaf: a rib with long thin leaflets both sides (drawn once). */
function frondTexture() {
  if (frondTex) return frondTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 512;
  const g = c.getContext('2d')!;
  let sd = 5;
  const R = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.lineCap = 'round';
  for (let y = 20; y < 500; y += 7) {
    const t = y / 512;
    const len = 58 * Math.sin(Math.min(1, t * 1.15) * Math.PI) * (0.85 + R() * 0.2) + 6;
    for (const sgn of [-1, 1]) {
      g.strokeStyle = `hsl(${85 + R() * 20}, ${40 + R() * 15}%, ${26 + R() * 14}%)`;
      g.lineWidth = 4.5 - t * 2;
      g.beginPath();
      g.moveTo(64, y);
      g.quadraticCurveTo(64 + sgn * len * 0.6, y + len * 0.25, 64 + sgn * len, y + len * 0.55);
      g.stroke();
    }
  }
  g.strokeStyle = '#8a7a4a';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(64, 0);
  g.lineTo(64, 512);
  g.stroke();
  frondTex = new THREE.CanvasTexture(c);
  frondTex.colorSpace = THREE.SRGBColorSpace;
  return frondTex;
}

function frondGeometry() {
  const list: THREE.BufferGeometry[] = [];
  const n = 11;
  for (let i = 0; i < n; i++) {
    const long = i < 8;
    const L = long ? 4.6 : 3.0;
    const g = new THREE.PlaneGeometry(1.7, L, 2, 10);
    const p = g.attributes.position;
    const nr = g.attributes.normal;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k) + L / 2;
      const x = p.getX(k);
      // Bend the leaf down as it goes out, and fold it a little along the rib.
      const droop = long ? 0.075 : 0.03;
      p.setXYZ(k, x, -droop * y * y + Math.abs(x) * 0.25 + (long ? 0 : y * 0.45), y);
      nr.setXYZ(k, 0, 1, 0);
    }
    g.rotateY((i / n) * Math.PI * 2 * (long ? 1 : 2.7) + (i % 2) * 0.25);
    list.push(g);
  }
  return mergeGeometries(list);
}

/** A cactus body with ribs (unit radius, unit half-height). */
function cactusGeometry(r: number) {
  const g = new THREE.CapsuleGeometry(r, 1, 6, 20);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 - 0.09 * (0.5 + 0.5 * Math.cos(a * 10));
    p.setXYZ(i, x * k, p.getY(i), z * k);
  }
  g.computeVertexNormals();
  return g;
}

export function treeParts(kind: Flora, k: Kind, seed: number): TreePart[] {
  const rot = (o: Obstacle) => (o.x * 13.1 + o.z * 7.7) % 6.28;
  switch (kind) {
    case 'tree': {
      const crown = crownGeometry(seed, 110, 0.55);
      const tint = 0xc4d8a0;
      const core = cached('core', () => new THREE.MeshStandardMaterial({ map: colorTex('jungle', 3), color: 0x8aa868, roughness: 1, envMapIntensity: 0.3 }));
      return [
        { geo: new THREE.CylinderGeometry(0.18, 0.32, 1, 8), mat: barkMat(), place: (o) => [o.x, o.y + o.h * 0.3, o.z, 1, o.h * 0.6, 1, 0] },
        { geo: crown, mat: [leafMat('leaves', tint), core], place: (o) => [o.x, o.y + o.h * 0.72, o.z, o.h * 0.42, o.h * 0.34, o.h * 0.42, rot(o)] },
        { geo: crown, mat: [leafMat('leaves', tint), core], place: (o) => [o.x + 0.6, o.y + o.h * 0.92, o.z - 0.4, o.h * 0.26, o.h * 0.22, o.h * 0.26, rot(o) + 2] },
      ];
    }
    case 'pine': {
      const layers: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 4; i++) {
        const r = 1 - i * 0.22;
        const c = new THREE.ConeGeometry(r, 0.55, 12, 1, true);
        c.translate(0, 0.2 + i * 0.24, 0);
        layers.push(c);
      }
      const geo = mergeGeometries(layers);
      const snowy = k.id === 'whale';
      return [
        { geo: new THREE.CylinderGeometry(0.14, 0.26, 1, 7), mat: barkMat(0xb8a898), place: (o) => [o.x, o.y + o.h * 0.25, o.z, 1, o.h * 0.5, 1, 0] },
        {
          geo: new THREE.ConeGeometry(0.75, 1.1, 10),
          mat: cached('pinecore', () => new THREE.MeshStandardMaterial({ color: snowy ? 0x3c5a50 : 0x1d3324, roughness: 1 })),
          place: (o) => [o.x, o.y + o.h * 0.62, o.z, o.h * 0.3, o.h * 0.7, o.h * 0.3, 0],
        },
        { geo, mat: leafMat('needles', snowy ? 0xd8e6e0 : 0x9fbf8f), place: (o) => [o.x, o.y + o.h * 0.25, o.z, o.h * 0.42, o.h * 0.85, o.h * 0.42, rot(o)] },
      ];
    }
    case 'palm':
      return [
        { geo: new THREE.CylinderGeometry(0.17, 0.3, 1, 8), mat: barkMat(0xd8c4a0), place: (o) => [o.x, o.y + o.h * 0.45, o.z, 1, o.h * 0.92, 1, 0] },
        {
          geo: frondGeometry(),
          mat: cached('frond', () => new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.5, side: THREE.DoubleSide, color: 0xd8e8b0, roughness: 0.8 })),
          place: (o) => [o.x, o.y + o.h * 0.9, o.z, 1, 1, 1, rot(o)],
        },
        { geo: new THREE.SphereGeometry(0.35, 8, 6), mat: barkMat(0x8a7a5a), place: (o) => [o.x, o.y + o.h * 0.9, o.z, 1, 1, 1, 0] },
      ];
    case 'cactus': {
      const m = cached('cactus', () => new THREE.MeshStandardMaterial({ color: 0x55703f, roughness: 0.7 }));
      return [
        { geo: cactusGeometry(0.42), mat: m, place: (o) => [o.x, o.y + o.h * 0.35, o.z, 1, o.h * 0.35, 1, rot(o)] },
        { geo: cactusGeometry(0.26), mat: m, place: (o) => [o.x + 0.7, o.y + o.h * 0.5, o.z, 1, o.h * 0.15, 1, 0] },
        { geo: cactusGeometry(0.24), mat: m, place: (o) => [o.x - 0.65, o.y + o.h * 0.42, o.z + 0.1, 1, o.h * 0.12, 1, 0] },
      ];
    }
    default:
      return [];
  }
}

/* ---------------- houses ---------------- */

/** A box whose texture is the right size on every face (uv in metres × scale). */
function boxUV(w: number, h: number, d: number, s: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++)
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * dims[f][0] * s, uv.getY(k) * dims[f][1] * s);
    }
  return g;
}

const WALL_TINTS = [0xf3e2b8, 0xf0d0c0, 0xd8e8d0, 0xf4f2ea, 0xe6d2b0, 0xd4e0ec, 0xf0e6c8];

function houseMats() {
  return {
    concrete: cached('h-concrete', () => pbr('concrete', { repeat: 1, tint: 0xb9b4aa, rough: 0.95 })),
    wood: cached('h-wood', () => pbr('planks', { repeat: 1, tint: 0x9a7a5a, rough: 0.8 })),
    frame: cached('h-frame', () => new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.6 })),
    glass: cached('h-glass', () => new THREE.MeshStandardMaterial({ color: 0x1a2530, roughness: 0.05, metalness: 0.9 })),
    tank: cached('h-tank', () => new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.55 })),
    metal: cached('h-metal', () => new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.45, metalness: 0.7 })),
    brick: cached('h-brick', () => pbr('brick', { repeat: 1, rough: 0.9 })),
    slate: cached('h-slate', () => pbr('slate', { repeat: 1, rough: 0.8 })),
  };
}
function wallMat(i: number) {
  return cached(`h-wall-${i}`, () => pbr(i % 3 === 2 ? 'paint' : 'plaster', { repeat: 1, tint: WALL_TINTS[i % WALL_TINTS.length], rough: 0.92, bump: 0.6 }));
}

/** A flat-roofed concrete house (or the King's brick tower) with windows, a door and a roof tank. */
export function buildingMesh(o: Obstacle, seed: number, shadows: boolean): THREE.Group {
  const M = houseMats();
  const g = new THREE.Group();
  g.position.set(o.x, o.y, o.z);
  const R = rng(seed);
  const tower = o.kind === 'tower';
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = shadows;
    m.receiveShadow = shadows;
    g.add(m);
    return m;
  };
  const { w, d, h } = o;
  const wall = tower ? M.brick : wallMat(Math.floor(R() * WALL_TINTS.length));
  // Plinth, walls, roof slab and a low wall round the roof.
  add(boxUV(w + 0.3, 0.5, d + 0.3, 0.5), M.concrete, 0, 0.1, 0);
  add(boxUV(w, h, d, tower ? 0.6 : 0.4), wall, 0, h / 2, 0);
  add(boxUV(w + 0.35, 0.2, d + 0.35, 0.5), tower ? M.slate : M.concrete, 0, h + 0.02, 0);
  const pt = 0.12;
  const ph = tower ? 0.0 : 0.28;
  if (ph > 0) {
    add(boxUV(w + 0.35, ph, pt, 0.5), M.concrete, 0, h + 0.12 + ph / 2, (d + 0.35) / 2 - pt / 2);
    add(boxUV(w + 0.35, ph, pt, 0.5), M.concrete, 0, h + 0.12 + ph / 2, -(d + 0.35) / 2 + pt / 2);
    add(boxUV(pt, ph, d + 0.35, 0.5), M.concrete, (w + 0.35) / 2 - pt / 2, h + 0.12 + ph / 2, 0);
    add(boxUV(pt, ph, d + 0.35, 0.5), M.concrete, -(w + 0.35) / 2 + pt / 2, h + 0.12 + ph / 2, 0);
  } else {
    // Battlements on the tower.
    for (let i = -2; i <= 2; i++)
      for (const s of [-1, 1]) {
        add(boxUV(0.6, 0.6, 0.4, 0.6), M.brick, i * (w / 5), h + 0.42, s * (d / 2 + 0.05));
        add(boxUV(0.4, 0.6, 0.6, 0.6), M.brick, s * (w / 2 + 0.05), h + 0.42, i * (d / 5));
      }
  }
  // Door with a frame and a step.
  add(boxUV(1.3, 2.3, 0.08, 1), M.frame, 0, 1.2, d / 2 + 0.03);
  add(boxUV(1.1, 2.15, 0.1, 1), M.wood, 0, 1.13, d / 2 + 0.05);
  add(boxUV(1.6, 0.18, 0.5, 1), M.concrete, 0, 0.36, d / 2 + 0.25);
  // Windows on every side.
  const win = (x: number, z: number, ry: number, ww = 1.0, wh = 1.1, y = h * 0.58) => {
    const f = new THREE.Group();
    f.position.set(x, y, z);
    f.rotation.y = ry;
    const a = (geo: THREE.BufferGeometry, mat: THREE.Material, px: number, py: number, pz: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      f.add(m);
    };
    a(new THREE.BoxGeometry(ww + 0.16, wh + 0.16, 0.06), M.frame, 0, 0, 0.02);
    a(new THREE.BoxGeometry(ww, wh, 0.07), M.glass, 0, 0, 0.03);
    a(new THREE.BoxGeometry(0.05, wh, 0.09), M.frame, 0, 0, 0.04);
    a(new THREE.BoxGeometry(ww + 0.3, 0.07, 0.18), M.concrete, 0, -wh / 2 - 0.08, 0.08);
    g.add(f);
  };
  const nx = Math.max(1, Math.floor(w / 3));
  for (let i = 0; i < nx; i++) {
    const x = -w / 2 + ((i + 0.5) / nx) * w;
    if (Math.abs(x) > 1.0) win(x, d / 2 + 0.01, 0);
    win(x, -d / 2 - 0.01, Math.PI);
  }
  const nz = Math.max(1, Math.floor(d / 3));
  for (let i = 0; i < nz; i++) {
    const z = -d / 2 + ((i + 0.5) / nz) * d;
    win(w / 2 + 0.01, z, Math.PI / 2);
    win(-w / 2 - 0.01, z, -Math.PI / 2);
  }
  if (tower) {
    for (const s of [-1, 1]) win(0, s * (d / 2 + 0.01), s > 0 ? 0 : Math.PI, 0.7, 1.0, h * 0.82);
    const pole = add(new THREE.CylinderGeometry(0.06, 0.08, 5, 8), M.metal, 0, h + 2.7, 0);
    pole.castShadow = shadows;
    const flag = add(new THREE.PlaneGeometry(2.2, 1.3, 8, 4), cached('h-flag', () => new THREE.MeshStandardMaterial({ color: 0xd9a400, side: THREE.DoubleSide, roughness: 0.7 })), 1.12, h + 4.5, 0);
    flag.name = 'flag';
  } else {
    // A black water tank on the roof (and sometimes an air-conditioner box).
    const tx = (R() - 0.5) * (w - 2);
    const tz = (R() - 0.5) * (d - 2);
    add(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 16), M.tank, tx, h + 0.68, tz);
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 12), M.tank, tx, h + 1.28, tz);
    if (R() < 0.6) add(boxUV(0.9, 0.6, 0.6, 1), M.metal, -tx * 0.6, h + 0.42, -tz * 0.6 + 0.4);
  }
  return g;
}

/* ---------------- loot crates ---------------- */

/** Military supply crate: olive wooden box with dark metal edges and a yellow stripe. */
export function crateParts(): { geo: THREE.BufferGeometry; mats: THREE.Material[] } {
  const body = boxUV(1.1, 0.75, 0.78, 1.4);
  const strips: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const e = new THREE.BoxGeometry(0.07, 0.78, 0.07);
      e.translate(sx * 0.53, 0, sz * 0.37);
      strips.push(e);
    }
  for (const sy of [-1, 1]) {
    const e = new THREE.BoxGeometry(1.14, 0.06, 0.06);
    e.translate(0, sy * 0.36, 0.38);
    strips.push(e);
    const e2 = e.clone().translate(0, 0, -0.76);
    strips.push(e2);
  }
  const band = new THREE.BoxGeometry(1.115, 0.1, 0.795);
  band.translate(0, 0.12, 0);
  const metal = mergeGeometries(strips);
  const geo = mergeGeometries([body, metal, band].map((g) => (g.index ? g.toNonIndexed() : g)), true);
  geo.translate(0, 0.375, 0);
  return {
    geo,
    mats: [
      cached('crate-wood', () => pbr('planks', { repeat: 1, tint: 0x8a9a5a, rough: 0.85 })),
      cached('crate-metal', () => new THREE.MeshStandardMaterial({ color: 0x2b2e30, roughness: 0.45, metalness: 0.8 })),
      cached('crate-band', () => new THREE.MeshStandardMaterial({ color: 0xe0a91a, roughness: 0.5, emissive: 0x6a4a00, emissiveIntensity: 0.35 })),
    ],
  };
}

/** Throw away cached materials (when the match view is thrown away). */
export function disposeScenery() {
  for (const m of matCache.values()) m.dispose();
  matCache.clear();
  grassTex?.dispose();
  grassTex = null;
}
