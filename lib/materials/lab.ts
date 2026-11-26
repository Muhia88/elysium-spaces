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

const SIZE = 512;
const cache = new Map<string, THREE.MeshPhysicalMaterial>();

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

function field(fn: (u: number, v: number) => number): Float32Array {
  const out = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) out[y * SIZE + x] = fn(x / SIZE, v);
  }
  return out;
}

export type Builder = (spec: MaterialSpec) => Fields;

const flat: Builder = (spec) => ({
  height: field((u, v) => 0.72 + (fbm(u, v, 6, spec.seed) - 0.5) * spec.grain * 0.14),
});

/** Timber boards with butt joints, grain streaks and a touch of bow. */
const boards =
  (rows: number, perRow: number, strength = 1): Builder =>
  (spec) => ({
    height: field((u, v) => {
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
const herringbone: Builder = (spec) => ({
  height: field((u, v) => {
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
  (spec) => ({
    height: field((u, v) => {
      const gx = (u * cells) % 1;
      const gy = (v * cells) % 1;
      const cell = Math.floor(u * cells) * 37 + Math.floor(v * cells);
      const edge = Math.min(gx, 1 - gx, gy, 1 - gy) * 2;
      const gap = Math.min(1, edge / (grout * 2)) ** 0.45;
      const lap = (h2(cell, cell * 3, spec.seed) - 0.5) * lippage;
      const body = fbm(u, v, 7, spec.seed + cell) * spec.grain * 0.3;
      return Math.max(0, Math.min(1, gap * (0.8 + body) + lap + 0.14));
    }),
    tint: field((u, v) => fbm(u, v, 3, spec.seed + 4)),
  }),

  /** Marble / travertine: warped veins over a soft body. */
  stone =
    (veinFreq: number, veinPower = 0.14): Builder =>
    (spec) => ({
      height: field((u, v) => {
        const warp = fbm(u, v, 4, spec.seed + 11) - 0.5;
        const band = Math.sin((u + v * 0.32 + warp * spec.veining * 2.1) * Math.PI * veinFreq);
        const vein = Math.pow(Math.max(0, Math.abs(band) - (1 - veinPower)) / veinPower, 0.7);
        const body = fbm(u, v, 9, spec.seed) * 0.2 * (1 - spec.veining * 0.3);
        return Math.min(1, 0.74 + body + vein * 0.4);
      }),
      tint: field((u, v) => ridged(u, v, 6, spec.seed + 2)),
    });

/** Troweled plaster / board-formed concrete. */
const stucco =
  (scale: number, swirl = 1): Builder =>
  (spec) => ({
    height: field((u, v) => {
      const cloud = fbm(u, v, scale, spec.seed) * 0.5 + fbm(u, v, scale * 3, spec.seed + 5) * 0.26;
      const drag = vnoise(u * scale * 4, v * scale * 1.2, scale * 4, spec.seed + 9) * spec.grain * 0.18 * swirl;
      return Math.min(1, 0.66 + cloud * 0.4 + drag);
    }),
  });

/** Woven upholstery and linen. */
const weave =
  (threads: number): Builder =>
  (spec) => ({
    height: field((u, v) => {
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
  (spec) => ({
    height: field((u, v) => {
      const n = fbm(u, v, density, spec.seed);
      const tuft = vnoise(u * density * 3, v * density * 3, density * 3, spec.seed + 7);
      return Math.min(1, 0.7 + (n - 0.5) * 0.5 * spec.weave + (tuft - 0.5) * 0.3 * spec.weave);
    }),
  });

/** Lawn and groundcover with sun patches. */
const grass: Builder = (spec) => ({
  height: field((u, v) => {
    const n = fbm(u, v, 36, spec.seed);
    const patch = fbm(u, v, 3, spec.seed + 3);
    return Math.min(1, 0.4 + n * 0.42 * (0.5 + spec.grain * 0.8) + patch * 0.18);
  }),
  tint: field((u, v) => fbm(u, v, 5, spec.seed + 8)),
});

/** Brushed metal: fine directional streaks. */
const brushed: Builder = (spec) => ({
  height: field((u, v) => {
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
  "grass.striped": (spec) => ({
    height: field((u, v) => {
      const stripe = Math.abs(Math.sin(v * Math.PI * 12)) * 0.18;
      return Math.min(1, 0.45 + fbm(u, v, 40, spec.seed) * 0.35 + stripe);
    }),
    tint: field((u, v) => fbm(u, v, 6, spec.seed + 8)),
  }),
  "metal.brushed": brushed,
  "terrazzo.chips": (spec) => ({
    height: field((u, v) => {
      const cell = Math.floor(u * 26) * 41 + Math.floor(v * 26);
      const chip = h2(cell, cell * 7, spec.seed);
      const body = fbm(u, v, 12, spec.seed) * 0.12;
      return Math.min(1, 0.58 + chip * 0.4 + body);
    }),
    tint: field((u, v) => h2(Math.floor(u * 26), Math.floor(v * 26), spec.seed + 3)),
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

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, SIZE, SIZE);
  return [c, ctx];
}

/*
 * One tile per unit of UV. Geometry arrives with world-space planar UVs already
 * divided by the finish's `scale` (metres per repeat), so scaling again here
 * would square the tiling and make stone and plaster read as oversized blobs.
 */
function tex(c: HTMLCanvasElement, colorSpace: THREE.ColorSpace): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 1);
  t.colorSpace = colorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/** Height field → colour, normal and roughness maps for one spec. */
function buildMaps(spec: MaterialSpec, fields: Fields) {
  const { height, tint } = fields;
  const base = hexRgb(spec.color);
  const accent = hexRgb(spec.accent);

  const [cc, cx] = canvas();
  const img = cx.createImageData(SIZE, SIZE);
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

  const [rc, rx] = canvas();
  const rr = rx.createImageData(SIZE, SIZE);
  for (let i = 0; i < height.length; i++) {
    const rough = Math.min(1, Math.max(0, spec.roughness * (1.5 - height[i] * 0.75)));
    const v = rough * 255;
    rr.data[i * 4] = rr.data[i * 4 + 1] = rr.data[i * 4 + 2] = v;
    rr.data[i * 4 + 3] = 255;
  }
  rx.putImageData(rr, 0, 0);

  const [nc, nx] = canvas();
  const nimg = nx.createImageData(SIZE, SIZE);
  const at = (x: number, y: number) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      // 2.2, not 5.5: the old gain turned every grain into a mirror-like ridge
      // and made timber, plaster and travertine read as wet plastic.
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * SIZE + x) * 4;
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

export function makeMaterial(spec: MaterialSpec): THREE.MeshPhysicalMaterial {
  const glassy = spec.transmission > 0.02;
  const needMaps = spec.surface !== "flat" && !glassy;
  const m = new THREE.MeshPhysicalMaterial({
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

  if (needMaps) {
    const builder = SURFACES[spec.surface] ?? flat;
    const { cc, rc, nc } = buildMaps(spec, builder(spec));
    m.map = tex(cc, THREE.SRGBColorSpace);
    m.roughnessMap = tex(rc, THREE.NoColorSpace);
    m.normalMap = tex(nc, THREE.NoColorSpace);
    // 0.4 rather than 1: at grazing angles a stronger normal map turns the
    // timber and stone grain into a field of white specular speckles.
    m.normalScale = new THREE.Vector2(0.4, 0.4);
  }
  return m;
}

/** Memoised by the whole spec, so edits produce a fresh material once. */
export function getMaterial(spec: MaterialSpec): THREE.MeshPhysicalMaterial {
  const key = materialSignature(spec);
  const hit = cache.get(key);
  if (hit) return hit;
  const made = makeMaterial(spec);
  cache.set(key, made);
  return made;
}

export function disposeMaterials() {
  cache.forEach((m) => {
    m.map?.dispose();
    m.roughnessMap?.dispose();
    m.normalMap?.dispose();
    m.dispose();
  });
  cache.clear();
}

/** How many compiled materials are resident — surfaced in the studio HUD. */
export const materialCacheSize = () => cache.size;



