import * as THREE from "three";
import type { MaterialSpec } from "@/lib/schema/site";

/**
 * Procedural PBR material lab.
 *
 * Every surface is generated at runtime from deterministic noise fields — no
 * texture downloads, no CDN — and stays editable as plain numbers inside the
 * SceneDocument. Materials are cached by spec, so a 30-room house shares a
 * handful of textures.
 */

const DEFAULT_SIZE = 512;
export type TextureSize = 128 | 256 | 512;

type CacheEntry = {
  material: THREE.MeshPhysicalMaterial;
  spec: MaterialSpec;
  hydratedSize: TextureSize | 0;
  anisotropy: number;
};

const cache = new Map<string, CacheEntry>();

/* ------------------------------------------------------------------ *
 * Tiling value noise (samples on a torus so every map seams perfectly)
 * ------------------------------------------------------------------ */

function h2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 12345) ^ Math.imul(y | 0, 54321) ^ Math.imul(seed | 0, 977);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const ease = (t: number) => t * t * (3 - 2 * t);

function vnoise(x: number, y: number, period: number, seed: number): number {
  const p = Math.max(1, Math.round(period));
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = ease(x - xi);
  const v = ease(y - yi);
  const w = (n: number) => ((n % p) + p) % p;
  const a = h2(w(xi), w(yi), seed);
  const b = h2(w(xi + 1), w(yi), seed);
  const c = h2(w(xi), w(yi + 1), seed);
  const d = h2(w(xi + 1), w(yi + 1), seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

function fbm(u: number, v: number, freq: number, seed: number, octaves = 4): number {
  const base = Math.max(1, Math.round(freq));
  let amp = 1;
  let sum = 0;
  let norm = 0;
  let f = base;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(u * f, v * f, f, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / (norm || 1);
}

const ridged = (u: number, v: number, f: number, s: number) => 1 - Math.abs(fbm(u, v, f, s) * 2 - 1);

/* ------------------------------------------------------------------ *
 * Field generation
 * ------------------------------------------------------------------ */

export type Fields = { height: Float32Array; tint?: Float32Array };

function field(size: number, fn: (u: number, v: number) => number): Float32Array {
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) out[y * size + x] = fn(x / size, v);
  }
  return out;
}

export type Builder = (spec: MaterialSpec, size: number) => Fields;

const flat: Builder = (spec, size) => ({
  height: field(size, (u, v) => 0.72 + (fbm(u, v, 6, spec.seed) - 0.5) * spec.grain * 0.14),
});

/** Timber boards with butt joints, grain streaks and a touch of bow. */
const boards =
  (rows: number, perRow: number, strength = 1): Builder =>
  (spec, size) => ({
    height: field(size, (u, v) => {
      const row = Math.floor(v * rows);
      const fr = v * rows - row;
      const cq = (u * perRow + (row % 2) * 0.5) % perRow;
      const col = Math.floor(cq);
      const fu = cq - col;
      const gapU = Math.min(1, Math.min(fu, 1 - fu) * perRow * 46);
      const gapV = Math.min(1, Math.min(fr, 1 - fr) * rows * 46);
      const joint = Math.min(gapU, gapV) ** 0.4;
      const streak = fbm(fu * 5 + col * 7.13, fr * 1.6 + row * 3.7, 18, spec.seed + col + row * 13);
      const bow = Math.sin(fr * Math.PI) * 0.05 * (0.4 + 0.6 * h2(col, row, spec.seed));
      return Math.min(1, joint * (0.66 + streak * 0.44 * spec.grain * strength) + bow);
    }),
  });

/** Herringbone parquet. */
const herringbone: Builder = (spec, size) => ({
  height: field(size, (u, v) => {
    const s = 8;
    const bx = Math.floor(u * s);
    const by = Math.floor(v * s);
    const fu = u * s - bx;
    const fv = v * s - by;
    const flip = (bx + by) % 2 === 0;
    const lu = flip ? fu : fv;
    const lv = flip ? fv : fu;
    const slat = Math.floor(lv * 3);
    const flv = lv * 3 - slat;
    const joint =
      Math.min(1, Math.min(lu, 1 - lu) * s * 40) * Math.min(1, Math.min(flv, 1 - flv) * 3 * 40);
    const grain = fbm(lu * 8 + slat * 5.1, flv * 2 + bx + by, 16, spec.seed + slat + bx * 7);
    return Math.min(1, joint ** 0.4 * (0.7 + grain * 0.42 * spec.grain));
  }),
});

/** Large-format porcelain or cut stone with grout reveal and lippage. */
const tiles =
  (cells: number, grout: number, lippage: number): Builder =>
  (spec, size) => ({
    height: field(size, (u, v) => {
      const gx = (u * cells) % 1;
      const gy = (v * cells) % 1;
      const cell = Math.floor(u * cells) * 37 + Math.floor(v * cells);
      const edge = Math.min(gx, 1 - gx, gy, 1 - gy) * 2;
      const gap = Math.min(1, edge / (grout * 2)) ** 0.45;
      const lap = (h2(cell, cell * 3, spec.seed) - 0.5) * lippage;
      const body = fbm(u, v, 7, spec.seed + cell) * spec.grain * 0.3;
      return Math.max(0, Math.min(1, gap * (0.8 + body) + lap + 0.14));
    }),
    tint: field(size, (u, v) => fbm(u, v, 3, spec.seed + 4)),
  });

/** Marble / travertine: warped veins over a soft body. */
const stone =
  (veinFreq: number, veinPower = 0.14): Builder =>
  (spec, size) => ({
    height: field(size, (u, v) => {
      const warp = fbm(u, v, 4, spec.seed + 11) - 0.5;
      const band = Math.sin((u + v * 0.32 + warp * spec.veining * 2.1) * Math.PI * veinFreq);
      const vein = Math.pow(Math.max(0, Math.abs(band) - (1 - veinPower)) / veinPower, 0.7);
      const body = fbm(u, v, 9, spec.seed) * 0.2 * (1 - spec.veining * 0.3);
      return Math.min(1, 0.74 + body + vein * 0.4);
    }),
    tint: field(size, (u, v) => ridged(u, v, 6, spec.seed + 2)),
  });

/** Troweled plaster / board-formed concrete. */
const stucco =
  (scale: number, swirl = 1): Builder =>
  (spec, size) => ({
    height: field(size, (u, v) => {
      const cloud = fbm(u, v, scale, spec.seed) * 0.5 + fbm(u, v, scale * 3, spec.seed + 5) * 0.26;
      const drag = vnoise(u * scale * 4, v * scale * 1.2, scale * 4, spec.seed + 9) * spec.grain * 0.18 * swirl;
      return Math.min(1, 0.66 + cloud * 0.4 + drag);
    }),
  });

/** Woven upholstery and linen. */
const weave =
  (threads: number): Builder =>
  (spec, size) => ({
    height: field(size, (u, v) => {
      const tu = (u * threads) % 1;
      const tv = (v * threads) % 1;
      const over = (Math.floor(u * threads) + Math.floor(v * threads)) % 2 === 0;
      const bump = over ? Math.sin(tu * Math.PI) : Math.sin(tv * Math.PI);
      const fuzz = fbm(u, v, 40, spec.seed) * 0.3;
      return Math.min(1, 0.46 + bump * 0.34 * spec.weave + fuzz * spec.weave * 0.4);
    }),
  });

/** Knotted wool carpet. */
const pile =
  (density: number): Builder =>
  (spec, size) => ({
    height: field(size, (u, v) => {
      const n = fbm(u, v, density, spec.seed);
      const tuft = vnoise(u * density * 3, v * density * 3, density * 3, spec.seed + 7);
      return Math.min(1, 0.7 + (n - 0.5) * 0.5 * spec.weave + (tuft - 0.5) * 0.3 * spec.weave);
    }),
  });

/** Lawn and groundcover with sun patches. */
const grass: Builder = (spec, size) => ({
  height: field(size, (u, v) => {
    const n = fbm(u, v, 36, spec.seed);
    const patch = fbm(u, v, 3, spec.seed + 3);
    return Math.min(1, 0.4 + n * 0.42 * (0.5 + spec.grain * 0.8) + patch * 0.18);
  }),
  tint: field(size, (u, v) => fbm(u, v, 5, spec.seed + 8)),
});

/** Brushed metal: fine directional streaks. */
const brushed: Builder = (spec, size) => ({
  height: field(size, (u, v) => {
    const streak = vnoise(u * 4, v * 220, 220, spec.seed);
    return Math.min(1, 0.6 + (streak - 0.5) * 0.32 * (0.3 + spec.grain));
  }),
});

/* ------------------------------------------------------------------ *
 * Surface registry — the vocabulary material specs can name
 * ------------------------------------------------------------------ */

export const SURFACES: Record<string, Builder> = {
  flat,
  boards: boards(10, 4),
  "boards.wide": boards(10, 1),
  "boards.narrow": boards(16, 6),
  "boards.deck": boards(14, 3, 0.7),
  herringbone,
  "planks.wall": boards(3, 1, 0.55),
  "panels.large": tiles(2, 0.012, 0.05),
  "tiles.squares": tiles(6, 0.02, 0.06),
  "tiles.mosaic": tiles(16, 0.03, 0.03),
  "slabs.small": tiles(4, 0.008, 0.04),
  "stone.veined": stone(7, 0.13),
  "stone.travertine": stone(3, 0.22),
  "stone.slab": stone(4, 0.1),
  "plaster.troweled": stucco(5, 1),
  "plaster.bush": stucco(14, 0.4),
  "concrete.board": stucco(3, 0.5),
  "concrete.poured": stucco(7, 0.8),
  "weave.boucle": weave(46),
  "weave.linen": weave(70),
  "weave.canvas": weave(34),
  "wool.pile": pile(48),
  "wool.loop": pile(80),
  "leather.grain": stucco(26, 1.4),
  grass,
  "grass.striped": (spec, size) => ({
    height: field(size, (u, v) => {
      const stripe = Math.abs(Math.sin(v * Math.PI * 12)) * 0.18;
      return Math.min(1, 0.45 + fbm(u, v, 40, spec.seed) * 0.35 + stripe);
    }),
    tint: field(size, (u, v) => fbm(u, v, 6, spec.seed + 8)),
  }),
  "metal.brushed": brushed,
  "terrazzo.chips": (spec, size) => ({
    height: field(size, (u, v) => {
      const cell = Math.floor(u * 26) * 41 + Math.floor(v * 26);
      const chip = h2(cell, cell * 7, spec.seed);
      const body = fbm(u, v, 12, spec.seed) * 0.12;
      return Math.min(1, 0.58 + chip * 0.4 + body);
    }),
    tint: field(size, (u, v) => h2(Math.floor(u * 26), Math.floor(v * 26), spec.seed + 3)),
  }),
};

/* ------------------------------------------------------------------ *
 * Spec → three.js material
 * ------------------------------------------------------------------ */

function hexRgb(hex: string): [number, number, number] {
  const s = hex.replace("#", "");
  const full = s.length === 3 ? s.split("").map((c) => c + c).join("") : s;
  const n = parseInt(full, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);
  return [c, ctx];
}

/*
 * One tile per unit of UV. Geometry arrives with world-space planar UVs already
 * divided by the finish's `scale` (metres per repeat), so scaling again here
 * would square the tiling and make stone and plaster read as oversized blobs.
 */
function tex(c: HTMLCanvasElement, colorSpace: THREE.ColorSpace, anisotropy: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 1);
  t.colorSpace = colorSpace;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/** Height field → colour, normal and roughness maps for one spec. */
function buildMaps(spec: MaterialSpec, fields: Fields, size: number) {
  const { height, tint } = fields;
  const base = hexRgb(spec.color);
  const accent = hexRgb(spec.accent);

  const [cc, cx] = canvas(size);
  const img = cx.createImageData(size, size);
  for (let i = 0; i < height.length; i++) {
    const h = height[i];
    const shade = 0.58 + h * 0.66;
    const vein = tint ? Math.min(1, Math.max(0, (tint[i] - 0.52) * 2.2) * (0.25 + spec.veining)) : 0;
    const r = (base[0] + (accent[0] - base[0]) * vein) * shade;
    const g = (base[1] + (accent[1] - base[1]) * vein) * shade;
    const b = (base[2] + (accent[2] - base[2]) * vein) * shade;
    img.data[i * 4] = Math.min(255, srgb(Math.min(1, r)) * 255);
    img.data[i * 4 + 1] = Math.min(255, srgb(Math.min(1, g)) * 255);
    img.data[i * 4 + 2] = Math.min(255, srgb(Math.min(1, b)) * 255);
    img.data[i * 4 + 3] = 255;
  }
  cx.putImageData(img, 0, 0);

  const [rc, rx] = canvas(size);
  const rr = rx.createImageData(size, size);
  for (let i = 0; i < height.length; i++) {
    const rough = Math.min(1, Math.max(0, spec.roughness * (1.5 - height[i] * 0.75)));
    const v = rough * 255;
    rr.data[i * 4] = rr.data[i * 4 + 1] = rr.data[i * 4 + 2] = v;
    rr.data[i * 4 + 3] = 255;
  }
  rx.putImageData(rr, 0, 0);

  const [nc, nx] = canvas(size);
  const nimg = nx.createImageData(size, size);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  const gain = 2.2 * (size / DEFAULT_SIZE);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 2.2 at 512px (scaled proportionally at lower resolutions) avoids turning
      // timber and plaster grain into noisy specular speckles.
      const dx = (at(x + 1, y) - at(x - 1, y)) * gain;
      const dy = (at(x, y + 1) - at(x, y - 1)) * gain;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      nimg.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      nimg.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      nimg.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      nimg.data[i + 3] = 255;
    }
  }
  nx.putImageData(nimg, 0, 0);

  return { cc, rc, nc };
}

/* ------------------------------------------------------------------ *
 * Spec → cached material
 * ------------------------------------------------------------------ */

export function materialSignature(spec: MaterialSpec): string {
  const rest = Object.fromEntries(
    Object.entries(spec).filter(([key]) => key !== "id" && key !== "label" && key !== "group")
  );
  return `${spec.id}|${JSON.stringify(rest)}`;
}

export function needsSurfaceMaps(spec: MaterialSpec): boolean {
  return spec.surface !== "flat" && spec.transmission <= 0.02;
}

function createBaseMaterial(spec: MaterialSpec): THREE.MeshPhysicalMaterial {
  const glassy = spec.transmission > 0.02;
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    clearcoat: spec.clearcoat,
    clearcoatRoughness: Math.min(1, spec.roughness * 0.6),
    transmission: spec.transmission,
    ior: spec.ior,
    thickness: glassy ? Math.max(0.02, spec.scale * 0.04) : 0,
    transparent: spec.opacity < 1 || glassy,
    opacity: spec.opacity,
    sheen: spec.sheen,
    sheenColor: new THREE.Color(spec.accent),
    emissive: new THREE.Color(spec.emissive),
    emissiveIntensity: spec.emissiveIntensity,
    envMapIntensity: 0.85,
    side: THREE.FrontSide,
  });
}

function applyMaps(entry: CacheEntry, size: TextureSize, anisotropy: number): void {
  if (!needsSurfaceMaps(entry.spec)) {
    entry.hydratedSize = size;
    entry.anisotropy = anisotropy;
    return;
  }
  if (entry.hydratedSize === size && entry.anisotropy === anisotropy && entry.material.map) return;

  const m = entry.material;
  m.map?.dispose();
  m.roughnessMap?.dispose();
  m.normalMap?.dispose();

  const builder = SURFACES[entry.spec.surface] ?? flat;
  const { cc, rc, nc } = buildMaps(entry.spec, builder(entry.spec, size), size);
  m.map = tex(cc, THREE.SRGBColorSpace, anisotropy);
  m.roughnessMap = tex(rc, THREE.NoColorSpace, anisotropy);
  m.normalMap = tex(nc, THREE.NoColorSpace, anisotropy);
  m.normalScale = new THREE.Vector2(0.4, 0.4);
  m.needsUpdate = true;

  entry.hydratedSize = size;
  entry.anisotropy = anisotropy;
}

export function makeMaterial(spec: MaterialSpec, size: TextureSize = DEFAULT_SIZE, anisotropy = 8): THREE.MeshPhysicalMaterial {
  const entry: CacheEntry = {
    material: createBaseMaterial(spec),
    spec,
    hydratedSize: 0,
    anisotropy,
  };
  applyMaps(entry, size, anisotropy);
  return entry.material;
}

/**
 * Fast untextured PBR base material for stage 2 ("geometry") of progressive
 * loading so the first interactive frame never stalls on CPU texture synthesis.
 */
export function getMaterialBase(spec: MaterialSpec): THREE.MeshPhysicalMaterial {
  const key = materialSignature(spec);
  const hit = cache.get(key);
  if (hit) return hit.material;
  const entry: CacheEntry = {
    material: createBaseMaterial(spec),
    spec,
    hydratedSize: 0,
    anisotropy: 1,
  };
  cache.set(key, entry);
  return entry.material;
}

/** Synchronous full material lookup (used when immediate texture readiness is needed). */
export function getMaterial(
  spec: MaterialSpec,
  size: TextureSize = DEFAULT_SIZE,
  anisotropy = 8
): THREE.MeshPhysicalMaterial {
  const key = materialSignature(spec);
  const hit = cache.get(key);
  if (hit) {
    applyMaps(hit, size, anisotropy);
    return hit.material;
  }
  const entry: CacheEntry = {
    material: createBaseMaterial(spec),
    spec,
    hydratedSize: 0,
    anisotropy,
  };
  applyMaps(entry, size, anisotropy);
  cache.set(key, entry);
  return entry.material;
}

const nextFrame = () =>
  new Promise<void>((resolve) => {
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });

/**
 * Stage 3 ("textures") progressive hydration: builds one material's procedural
 * CanvasTextures per animation frame so camera interaction stays responsive.
 */
export async function hydrateMaterialTextures(
  specs: MaterialSpec[],
  options: {
    size?: TextureSize;
    anisotropy?: number;
    onProgress?: (done: number, total: number) => void;
    signal?: AbortSignal;
  } = {}
): Promise<void> {
  const size = options.size ?? DEFAULT_SIZE;
  const anisotropy = options.anisotropy ?? 8;

  const unique = new Map<string, MaterialSpec>();
  for (const spec of specs) {
    if (!needsSurfaceMaps(spec)) continue;
    const key = materialSignature(spec);
    if (!unique.has(key)) unique.set(key, spec);
  }

  const pending = [...unique.entries()];
  const total = pending.length;
  let done = 0;
  options.onProgress?.(0, total);

  for (const [key, spec] of pending) {
    if (options.signal?.aborted) return;
    let entry = cache.get(key);
    if (!entry) {
      entry = { material: createBaseMaterial(spec), spec, hydratedSize: 0, anisotropy };
      cache.set(key, entry);
    }
    if (entry.hydratedSize !== size || entry.anisotropy !== anisotropy || !entry.material.map) {
      applyMaps(entry, size, anisotropy);
      await nextFrame();
    }
    done++;
    options.onProgress?.(done, total);
  }
}

/** Estimate resident GPU texture memory (RGBA8 + mipmap chain ~4/3 multiplier). */
export function estimateTextureMemoryBytes(): number {
  let bytes = 0;
  const seen = new Set<THREE.Texture>();
  cache.forEach(({ material }) => {
    for (const map of [material.map, material.roughnessMap, material.normalMap]) {
      if (!map || seen.has(map)) continue;
      seen.add(map);
      const image = map.image as { width?: number; height?: number } | undefined;
      const w = image?.width ?? 0;
      const h = image?.height ?? 0;
      if (w > 0 && h > 0) {
        bytes += Math.round(w * h * 4 * (4 / 3));
      }
    }
  });
  return bytes;
}

export function disposeMaterials() {
  cache.forEach(({ material }) => {
    material.map?.dispose();
    material.roughnessMap?.dispose();
    material.normalMap?.dispose();
    material.dispose();
  });
  cache.clear();
}

/** How many compiled materials are resident — surfaced in the studio HUD. */
export const materialCacheSize = () => cache.size;
