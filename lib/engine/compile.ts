import * as THREE from "three";
import { OUTSIDE_KINDS } from "@/lib/schema/scene";
import type { Feature, Level, MaterialSpec, SceneDocument, SceneObject, Vec2, Vec3 } from "@/lib/schema/scene";
import { CARDINAL_NORMAL } from "@/lib/schema/geom";
import { hash01, offsetPoly, polyBounds, polyEdges, shapePoints, type Poly } from "@/lib/geo/polygon";
import { resolveMaterial } from "@/lib/materials/library";
import { blob, box, mergeParts, place, planarUV, prism, slab, strut } from "./mesh";
import {
  classifyRuns,
  mergeRuns,
  placeOpenings,
  runPieces,
  runPoint,
  runYaw,
  wallCandidates,
  type PlacedOpening,
  type WallRun,
} from "./walls";
import { CATALOG_BY_ID, generateObject } from "./catalog";
import type { Generated } from "./types";

/**
 * Compiler.
 *
 * Turns a SceneDocument into a small number of merged buffers — one per finish —
 * plus the lights the scene asks for. Merging by material is what keeps a whole
 * villa inside a reasonable frame budget: a level is a handful of draw calls no
 * matter how many rooms, openings or props authored it.
 *
 * Nothing here touches the scene graph. The viewer takes these buffers and dresses
 * them; export takes them and writes a GLB. Both see exactly the same geometry.
 */

export type GeometryRole = "opaque" | "glass" | "emissive" | "foliage" | "water";

/**
 * Shell is the building people stand in; roof is the horizontal lid — roof
 * slabs, parapets and room ceilings. The Studio hides the lid while editing so
 * the planner looks into the rooms instead of at a lid; the same buffers come
 * back in Walk and in exports.
 */
export type GeometryLayer = "shell" | "roof";

export type CompiledGeometry = {
  /** The finish this buffer wears. */
  materialId: string;
  /** Fully resolved spec — document overrides already folded in. */
  material: MaterialSpec;
  role: GeometryRole;
  layer: GeometryLayer;
  geometry: THREE.BufferGeometry;
  /** Ids of everything that contributed, so selection can find its buffer back. */
  sources: string[];
  levelId?: string;
};

export type CompiledLight = {
  position: Vec3;
  color: string;
  intensity: number;
  distance: number;
  cone?: { angle: number; penumbra: number };
  sourceId: string;
};

export type CompileStats = {
  levels: number;
  rooms: number;
  wallRuns: number;
  openings: number;
  placedOpenings: number;
  objects: number;
  features: number;
  buffers: number;
  triangles: number;
  lights: number;
};

export type CompiledScene = {
  geometries: CompiledGeometry[];
  lights: CompiledLight[];
  stats: CompileStats;
  /** Anything the compiler could not honour, phrased for the inspector. */
  notes: string[];
};

/** Glass, water and foliage all need different handling downstream, so tag them. */
export function roleOf(spec: MaterialSpec): GeometryRole {
  if (spec.group === "Water") return "water";
  if (spec.group === "Glass" || spec.transmission > 0.05 || spec.opacity < 0.999) return "glass";
  if (spec.emissiveIntensity > 0) return "emissive";
  if (spec.group === "Planting") return "foliage";
  return "opaque";
}

/** Extruded footprint standing on `base`, occupying [base, base + height]. */
export function solid(points: Poly, base: number, height: number): THREE.BufferGeometry | null {
  const geo = prism(points, height);
  if (!geo) return null;
  // prism() extrudes downwards from y = 0, so lift it onto its floor.
  geo.translate(0, base + height, 0);
  return geo;
}

/** Collects geometry per finish, then collapses each bucket into one buffer. */
export class Assembler {
  private buckets = new Map<
    string,
    { materialId: string; layer: GeometryLayer; parts: THREE.BufferGeometry[]; sources: Set<string>; levelId?: string }
  >();
  readonly lights: CompiledLight[] = [];
  readonly notes: string[] = [];
  private stats: CompileStats = {
    levels: 0,
    rooms: 0,
    wallRuns: 0,
    openings: 0,
    placedOpenings: 0,
    objects: 0,
    features: 0,
    buffers: 0,
    triangles: 0,
    lights: 0,
  };

  constructor(private doc: SceneDocument) {}

  /** Resolve a finish: document overrides beat the built-in library. */
  spec(id: string): MaterialSpec {
    return resolveMaterial(id, this.doc.materials.find((m) => m.id === id) ?? {});
  }

  /**
   * Add geometry. Local-space input plus a placement matrix keeps callers free of
   * transform maths and lets everything wearing the same finish merge.
   */
  add(
    materialId: string,
    geometry: THREE.BufferGeometry | null,
    matrix?: THREE.Matrix4,
    source = "site",
    levelId?: string,
    layer: GeometryLayer = "shell"
  ) {
    if (!geometry) return;
    const part = geometry.clone();
    if (matrix) part.applyMatrix4(matrix);
    const key = `${materialId}|${layer}`;
    const bucket = this.buckets.get(key);
    if (bucket) {
      bucket.parts.push(part);
      bucket.sources.add(source);
      bucket.levelId = bucket.levelId ?? levelId;
    } else this.buckets.set(key, { materialId, layer, parts: [part], sources: new Set([source]), levelId });
  }

  /** A box at a centre, optionally yawed — the bread-and-butter primitive here. */
  brick(
    materialId: string,
    size: [number, number, number],
    center: Vec3,
    rotationY = 0,
    source = "site",
    levelId?: string,
    layer: GeometryLayer = "shell"
  ) {
    this.add(materialId, box(size[0], size[1], size[2]), place(center, [0, rotationY, 0]), source, levelId, layer);
  }

  /** A box spanning [u0,u1] along a wall run, offset `v` across its centreline. */
  alongRun(
    run: WallRun,
    materialId: string,
    u0: number,
    u1: number,
    y0: number,
    y1: number,
    v: number,
    thickness: number,
    source: string
  ) {
    const length = u1 - u0;
    if (length <= 0.001 || y1 - y0 <= 0.001) return;
    const mid = runPoint(run, (u0 + u1) / 2, v);
    this.add(
      materialId,
      box(length, y1 - y0, thickness),
      place([mid[0], (y0 + y1) / 2, mid[1]], [0, runYaw(run), 0]),
      source,
      run.levelId
    );
  }

  light(light: Omit<CompiledLight, "sourceId">, sourceId: string) {
    this.lights.push({ ...light, sourceId });
  }

  bump(key: keyof CompileStats, by = 1) {
    this.stats[key] += by;
  }

  note(message: string) {
    if (!this.notes.includes(message)) this.notes.push(message);
  }

  build(): CompiledScene {
    const geometries: CompiledGeometry[] = [];
    let triangles = 0;
    for (const bucket of this.buckets.values()) {
      const merged = mergeParts(bucket.parts);
      bucket.parts.forEach((p) => p.dispose());
      if (!merged) continue;
      const material = this.spec(bucket.materialId);
      // World-space UVs at the finish's own tiling, so a 600 mm flag tiles the
      // same whether it landed on a floor, a wall or a hearth.
      const scaled = planarUV(merged, material.scale ?? 1);
      merged.dispose();
      const position = scaled.getAttribute("position");
      triangles += position ? position.count / 3 : 0;
      geometries.push({
        materialId: bucket.materialId,
        material,
        role: roleOf(material),
        layer: bucket.layer,
        geometry: scaled,
        sources: [...bucket.sources],
        levelId: bucket.levelId,
      });
    }
    geometries.sort((a, b) => a.materialId.localeCompare(b.materialId));
    return {
      geometries,
      lights: this.lights,
      notes: this.notes,
      stats: { ...this.stats, buffers: geometries.length, triangles: Math.round(triangles), lights: this.lights.length },
    };
  }
}

/* ── Site ──────────────────────────────────────────────────────────────────── */

function rectPoly(cx: number, cz: number, w: number, d: number): Poly {
  const hw = Math.max(0.05, w / 2);
  const hd = Math.max(0.05, d / 2);
  return [
    [cx - hw, cz - hd],
    [cx + hw, cz - hd],
    [cx + hw, cz + hd],
    [cx - hw, cz + hd],
  ];
}

function circlePoly(cx: number, cz: number, r: number, segments = 10): Poly {
  return Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] as Vec2;
  });
}

/** Yaw that turns +X onto a plan direction, in three.js' Y-rotation convention. */
function yawOf(dir: Vec2): number {
  return Math.atan2(-dir[1], dir[0]);
}

/** Everything outside the building envelope: ground, edges, water, planting. */
export function buildSite(asm: Assembler, doc: SceneDocument) {
  const site = doc.site;
  const [lw, ld] = site.lot.size;
  const outline = rectPoly(site.lot.center[0], site.lot.center[1], lw, ld);

  // A shallow prism rather than an infinite plane, so the camera can drop below
  // the terrace and still see a section of ground rather than the void. The top
  // sits 20 mm *below* the room floor plate: a flush top z-fights with the
  // floors, and anything higher lets grass show through interior floorboards.
  asm.add(site.lot.groundMaterial, solid(outline, -0.75, 0.73), undefined, "site");
  if (site.lot.relief > 0.35) asm.note("Pronounced lot relief is not modelled — the ground stays flat.");

  buildBoundary(asm, doc, outline);
  buildDrivewayAndPaths(asm, doc);
  buildTerrace(asm, doc);
  buildPool(asm, doc);
  for (const plant of site.planting) buildPlanting(asm, plant, doc.seed);
  buildSiteLights(asm, doc);
}

function buildBoundary(asm: Assembler, doc: SceneDocument, outline: Poly) {
  const { boundary, gate } = doc.site;
  if (boundary.kind === "none" || boundary.kind === "ghost") return;

  const ring = offsetPoly(outline, -Math.min(boundary.inset, 2));
  const gateNormal = CARDINAL_NORMAL[gate.edge];

  for (const edge of polyEdges(ring)) {
    const onGateEdge = edge.normal[0] * gateNormal[0] + edge.normal[1] * gateNormal[1] > 0.9;
    const half = edge.length / 2;
    const gateHalf = Math.min(half - 0.2, gate.width / 2);
    const centre = Math.max(-half + gateHalf, Math.min(half - gateHalf, gate.offset));
    const spans: [number, number][] =
      onGateEdge && gateHalf > 0.2
        ? [
            [-half, centre - gateHalf],
            [centre + gateHalf, half],
          ]
        : [[-half, half]];
    const yaw = yawOf(edge.dir);

    for (const [from, to] of spans) {
      const length = to - from;
      if (length < 0.05) continue;
      const mid: Vec2 = [edge.mid[0] + edge.dir[0] * ((from + to) / 2), edge.mid[1] + edge.dir[1] * ((from + to) / 2)];
      if (boundary.kind === "wall") {
        asm.brick(boundary.material, [length, boundary.height, 0.24], [mid[0], boundary.height / 2, mid[1]], yaw, "boundary");
        asm.brick(boundary.material, [length, 0.08, 0.34], [mid[0], boundary.height + 0.04, mid[1]], yaw, "boundary");
      } else if (boundary.kind === "hedge") {
        const count = Math.max(1, Math.round(length / 1.2));
        for (let i = 0; i < count; i++) {
          const t = (i + 0.5) / count - 0.5;
          const p: Vec2 = [mid[0] + edge.dir[0] * t * length, mid[1] + edge.dir[1] * t * length];
          asm.add("foliage.hedge", blob([p[0], boundary.height * 0.5, p[1]], [0.72, boundary.height * 0.55, 0.5], 10), undefined, "boundary");
        }
      } else {
        const posts = Math.max(2, Math.round(length / 1.8));
        for (let i = 0; i <= posts; i++) {
          const t = i / posts - 0.5;
          const p: Vec2 = [mid[0] + edge.dir[0] * t * length, mid[1] + edge.dir[1] * t * length];
          asm.brick(boundary.material, [0.08, boundary.height, 0.08], [p[0], boundary.height / 2, p[1]], yaw, "boundary");
        }
        for (const y of [boundary.height - 0.06, boundary.height * 0.55])
          asm.brick(boundary.material, [length, 0.045, 0.045], [mid[0], y, mid[1]], yaw, "boundary");
      }
    }

    if (!onGateEdge) continue;
    const gapCentre: Vec2 = [edge.mid[0] + edge.dir[0] * centre, edge.mid[1] + edge.dir[1] * centre];
    if (gate.pillars)
      for (const s of [-1, 1]) {
        const p: Vec2 = [gapCentre[0] + edge.dir[0] * s * (gate.width / 2 + 0.22), gapCentre[1] + edge.dir[1] * s * (gate.width / 2 + 0.22)];
        asm.brick(boundary.material, [0.42, boundary.height + 0.3, 0.42], [p[0], (boundary.height + 0.3) / 2, p[1]], yaw, "gate");
      }
    // Two sliding leaves, set slightly proud of the fence line.
    for (const s of [-1, 1])
      asm.brick(
        gate.material,
        [gate.width / 2 - 0.08, boundary.height * 0.86, 0.07],
        [gapCentre[0] + edge.dir[0] * s * gate.width * 0.25, boundary.height * 0.45, gapCentre[1] + edge.dir[1] * s * gate.width * 0.25],
        yaw,
        "gate"
      );
  }
}


function buildDrivewayAndPaths(asm: Assembler, doc: SceneDocument) {
  const { lot, driveway, gate, paths } = doc.site;
  const centre = lot.center;

  if (driveway.enabled) {
    const n = CARDINAL_NORMAL[driveway.edge];
    const inward: Vec2 = [-n[0], -n[1]];
    const along = Math.abs(n[0]) > 0.5 ? lot.size[0] / 2 : lot.size[1] / 2;
    const start: Vec2 = [centre[0] + n[0] * along + gate.offset * -inward[1], centre[1] + n[1] * along + gate.offset * inward[0]];
    const mid: Vec2 = [start[0] + inward[0] * (driveway.length / 2), start[1] + inward[1] * (driveway.length / 2)];
    const w = Math.abs(n[0]) > 0.5 ? driveway.length : driveway.width;
    const d = Math.abs(n[0]) > 0.5 ? driveway.width : driveway.length;
    asm.add(driveway.material, solid(rectPoly(mid[0], mid[1], w, d), 0, 0.09), undefined, "driveway");
  }

  for (const path of paths) {
    const dx = path.to[0] - path.from[0];
    const dz = path.to[1] - path.from[1];
    const length = Math.hypot(dx, dz);
    if (length < 0.2) continue;
    const yaw = yawOf([dx / length, dz / length]);
    const count = Math.max(1, Math.min(60, path.slabs));
    const pitch = length / count;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const step = solid(rectPoly(0, 0, Math.max(0.25, pitch - 0.07), path.width), 0, 0.07);
      asm.add(path.material, step, place([path.from[0] + dx * t, 0, path.from[1] + dz * t], [0, yaw, 0]), "path");
    }
  }
}

/** The rectangle that contains every room on every level — the envelope. */
export function buildingBounds(doc: SceneDocument) {
  const points: Vec2[] = doc.levels.flatMap((level) => level.rooms.flatMap((room) => shapePoints(room.shape)));
  const empty = { min: [0, 0] as Vec2, max: [0, 0] as Vec2, size: [0, 0] as Vec2, center: [0, 0] as Vec2 };
  return points.length === 0 ? empty : polyBounds(points);
}

function buildTerrace(asm: Assembler, doc: SceneDocument) {
  const { terrace } = doc.site;
  if (!terrace.enabled) return;
  const bounds = buildingBounds(doc);
  if (bounds.size[0] <= 0) return;

  const n = CARDINAL_NORMAL[terrace.edge];
  const across = Math.abs(n[0]) > 0.5 ? bounds.size[1] : bounds.size[0];
  const width = Math.min(terrace.width, Math.max(3, across));
  const halfOut = (Math.abs(n[0]) > 0.5 ? bounds.size[0] : bounds.size[1]) / 2;
  const centre: Vec2 = [
    bounds.center[0] + n[0] * (halfOut + terrace.gap + terrace.depth / 2),
    bounds.center[1] + n[1] * (halfOut + terrace.gap + terrace.depth / 2),
  ];
  const w = Math.abs(n[0]) > 0.5 ? terrace.depth : width;
  const d = Math.abs(n[0]) > 0.5 ? width : terrace.depth;

  // Sits 30 mm below the interior floor so the threshold still reads as one.
  const floorY = (doc.levels[0]?.elevation ?? 0) - 0.03;
  asm.add(terrace.material, solid(rectPoly(centre[0], centre[1], w, d), floorY - 0.16, 0.16), undefined, "terrace");

  if (terrace.steps) {
    const outerX = centre[0] + n[0] * (terrace.depth / 2 + 0.25);
    const outerZ = centre[1] + n[1] * (terrace.depth / 2 + 0.25);
    for (let i = 0; i < 2; i++)
      asm.brick(
        terrace.material,
        [Math.abs(n[0]) > 0.5 ? 0.35 : 2.4, 0.08, Math.abs(n[0]) > 0.5 ? 2.4 : 0.35],
        [outerX + n[0] * i * 0.35, floorY - 0.16 - 0.08 - i * 0.08, outerZ + n[1] * i * 0.35],
        0,
        "terrace"
      );
  }

  if (terrace.planters) {
    const side: Vec2 = Math.abs(n[0]) > 0.5 ? [0, 1] : [1, 0];
    for (const s of [-1, 1]) {
      const px = centre[0] + side[0] * s * (width / 2 - 0.6) + n[0] * (terrace.depth / 2 - 0.6);
      const pz = centre[1] + side[1] * s * (width / 2 - 0.6) + n[1] * (terrace.depth / 2 - 0.6);
      asm.brick("concrete.grey", [1.1, 0.5, 1.1], [px, floorY - 0.16 + 0.25, pz], 0, "terrace");
      asm.add("foliage.olive", blob([px, floorY + 0.55, pz], [0.55, 0.45, 0.55], 10), undefined, "terrace");
    }
  }

  if (terrace.pergola) {
    const pergola = synthetic("pergola", [centre[0], floorY, centre[1]], 0, [Math.max(4, w), 2.6, Math.max(3, d)], {
      primary: doc.site.exterior.trim,
      accent: doc.site.exterior.accent,
    });
    addGenerated(asm, generateObject(pergola), pergola);
  }
}
function buildPool(asm: Assembler, doc: SceneDocument) {
  const { pool } = doc.site;
  if (!pool.enabled) return;
  const [px, pz] = pool.center;
  const [pw, pd] = pool.size;
  const depth = pool.depth;
  const t = 0.14;

  // A basin built from a floor and four walls rather than one solid block: the
  // water surface is then the only thing light reaches, so the pool reads deep.
  asm.add(pool.coping, solid(rectPoly(px, pz, pw, pd), -depth, 0.1), undefined, "pool");
  for (const s of [-1, 1]) {
    asm.brick(pool.coping, [pw + 2 * t, depth, t], [px, -depth / 2, pz + s * (pd / 2 + t / 2)], 0, "pool");
    asm.brick(pool.coping, [t, depth, pd], [px + s * (pw / 2 + t / 2), -depth / 2, pz], 0, "pool");
  }
  for (const s of [-1, 1]) {
    asm.brick(pool.coping, [pw + 2 * t + 0.7, 0.08, 0.35], [px, 0.02, pz + s * (pd / 2 + t + 0.175)], 0, "pool");
    asm.brick(pool.coping, [0.35, 0.08, pd + 2 * t + 0.7], [px + s * (pw / 2 + t + 0.175), 0.02, pz], 0, "pool");
  }
  asm.add(pool.water, solid(rectPoly(px, pz, pw, pd), -depth + 0.08, depth - 0.12), undefined, "pool");

  // Deck: a ring of timber around the coping.
  const ring = 2.2;
  for (const s of [-1, 1]) {
    asm.add(pool.deck, solid(rectPoly(px, pz + s * (pd / 2 + t + 0.35 + ring / 2), pw + 2 * t + 0.7 + 2 * ring, ring), -0.02, 0.1), undefined, "deck");
    asm.add(pool.deck, solid(rectPoly(px + s * (pw / 2 + t + 0.35 + ring / 2), pz, ring, pd + 2 * t + 0.7), -0.02, 0.1), undefined, "deck");
  }

  if (pool.spa) {
    const sx = px + pw / 2 + 2.6;
    asm.add(pool.coping, solid(circlePoly(sx, pz, 1.25, 12), -1.0, 1.06), undefined, "pool");
    asm.add(pool.water, solid(circlePoly(sx, pz, 1.1, 12), -0.94, 0.9), undefined, "pool");
  }

  if (doc.site.lighting.poolGlow)
    asm.light({ position: [px, -0.25, pz], color: "#63c8f5", intensity: 8, distance: Math.max(pw, pd) * 1.6 }, "pool");
}

/** Canopy shapes per species — the silhouette is what sells the planting. */
const PLANT_SHAPE: Record<string, { canopy: [number, number, number]; trunk: number; foliage: string }> = {
  olive: { canopy: [1.7, 1.3, 1.6], trunk: 1.5, foliage: "foliage.olive" },
  fig: { canopy: [2.1, 1.6, 2.0], trunk: 1.1, foliage: "foliage.olive" },
  birch: { canopy: [1.5, 2.4, 1.5], trunk: 3.4, foliage: "foliage.olive" },
  cypress: { canopy: [0.9, 3.6, 0.9], trunk: 0.6, foliage: "foliage.hedge" },
  palm: { canopy: [2.0, 0.9, 2.0], trunk: 3.2, foliage: "foliage.palm" },
  agave: { canopy: [0.7, 0.5, 0.7], trunk: 0, foliage: "foliage.palm" },
  hedge: { canopy: [1.4, 0.9, 0.9], trunk: 0, foliage: "foliage.hedge" },
  shrub: { canopy: [0.8, 0.65, 0.8], trunk: 0, foliage: "foliage.hedge" },
  "ornamental-grass": { canopy: [0.6, 0.7, 0.6], trunk: 0, foliage: "foliage.palm" },
  topiary: { canopy: [0.75, 0.95, 0.75], trunk: 0.4, foliage: "foliage.hedge" },
};

type Planting = SceneDocument["site"]["planting"][number];

function buildPlanting(asm: Assembler, plant: Planting, seed: number) {
  const shape = PLANT_SHAPE[plant.kind] ?? PLANT_SHAPE.shrub;
  const count = Math.max(1, Math.min(40, plant.scatter));
  for (let i = 0; i < count; i++) {
    const spreadA = hash01(plant.seed + seed, i * 3) - 0.5;
    const spreadB = hash01(plant.seed + seed, i * 3 + 1) - 0.5;
    const px = plant.position[0] + spreadA * 2 * plant.radius;
    const pz = plant.position[1] + spreadB * 2 * plant.radius;
    const scale = plant.scale * (0.85 + hash01(plant.seed + seed, i * 3 + 2) * 0.3);
    const [rx, ry, rz] = shape.canopy;
    if (shape.trunk > 0)
      asm.add("bark.textured", strut([px, 0, pz], [px, shape.trunk * scale, pz], 0.07 * scale, 6), undefined, plant.id);
    asm.add(
      shape.foliage,
      blob([px, (shape.trunk + ry * 0.75) * scale, pz], [rx * 0.5 * scale, ry * 0.55 * scale, rz * 0.5 * scale], 12),
      undefined,
      plant.id
    );
    // A second smaller mass off-centre stops canopies reading as billiard balls.
    if (ry > 1.2)
      asm.add(
        shape.foliage,
        blob([px + rx * 0.28 * scale, (shape.trunk + ry * 0.45) * scale, pz - rz * 0.22 * scale], [rx * 0.34 * scale, ry * 0.4 * scale, rz * 0.34 * scale], 10),
        undefined,
        plant.id
      );
  }
}

/** The exterior rig the site flags ask for: uplights, path studs, an accent wash. */
function buildSiteLights(asm: Assembler, doc: SceneDocument) {
  const siteLighting = doc.site.lighting;
  const { paths, terrace, exterior } = doc.site;
  const bounds = buildingBounds(doc);
  if (bounds.size[0] <= 0) return;
  const floorY = doc.levels[0]?.elevation ?? 0;
  const edge = terrace.enabled ? terrace.edge : "south";
  const n = CARDINAL_NORMAL[edge];
  const outHalf = Math.abs(n[0]) > 0.5 ? bounds.size[0] / 2 : bounds.size[1] / 2;
  const across = Math.abs(n[0]) > 0.5 ? bounds.size[1] : bounds.size[0];

  if (siteLighting.facadeUp) {
    const count = Math.max(2, Math.min(6, Math.round(across / 3.5)));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count - 0.5;
      const along: Vec2 = Math.abs(n[0]) > 0.5 ? [0, t * across] : [t * across, 0];
      asm.light(
        {
          position: [bounds.center[0] + n[0] * (outHalf + 0.5) + along[0], floorY + 0.15, bounds.center[1] + n[1] * (outHalf + 0.5) + along[1]],
          color: "#ffd9a8",
          intensity: 6,
          distance: 9,
          cone: { angle: 0.55, penumbra: 0.7 },
        },
        "facade-up"
      );
    }
  }

  if (siteLighting.path)
    for (const path of paths.slice(0, 2)) {
      const dx = path.to[0] - path.from[0];
      const dz = path.to[1] - path.from[1];
      const length = Math.hypot(dx, dz);
      if (length < 1) continue;
      const count = Math.max(2, Math.min(8, Math.round(length / 3)));
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        asm.light({ position: [path.from[0] + dx * t, floorY + 0.35, path.from[1] + dz * t], color: "#ffe4c4", intensity: 1.6, distance: 5 }, "path-light");
      }
    }

  if (siteLighting.accentWash && terrace.enabled)
    asm.light(
      {
        position: [bounds.center[0] + n[0] * (outHalf + 2.5), floorY + 2.6, bounds.center[1] + n[1] * (outHalf + 2.5)],
        color: exterior.accent === "metal.brass" ? "#ffd9a0" : "#fff0dd",
        intensity: 10,
        distance: 14,
        cone: { angle: 0.7, penumbra: 0.8 },
      },
      "accent-wash"
    );
}

/* ── Levels: floors, walls, openings, roofs ────────────────────────────────── */

/** Frame, glazing or leaves — one assembly per opening kind, in the run's frame. */
function buildOpening(asm: Assembler, run: WallRun, o: PlacedOpening, doc: SceneDocument, wallFinish: string) {
  const t = run.thickness;
  const u0 = run.u0 + o.u0;
  const u1 = run.u0 + o.u1;
  const width = u1 - u0;
  const height = o.head - o.sill;
  const frameDepth = Math.min(t, 0.1);
  const section = Math.min(0.07, Math.max(0.03, width * 0.03));

  // Perimeter frame, set into the aperture rather than plastered over it.
  asm.alongRun(run, o.frameMaterial, u0, u0 + section, o.sill, o.head, 0, frameDepth, o.src.id);
  asm.alongRun(run, o.frameMaterial, u1 - section, u1, o.sill, o.head, 0, frameDepth, o.src.id);
  asm.alongRun(run, o.frameMaterial, u0 + section, u1 - section, o.head - section, o.head, 0, frameDepth, o.src.id);

  const glazed = o.src.kind !== "arch" && o.src.kind !== "garage-door";
  const leaf = o.door && o.src.kind !== "slider" && o.src.kind !== "bifold";
  const exterior = run.kind === "exterior";

  if (glazed && !leaf && !o.door) {
    // Windows sit inside the reveal; curtain glazing sits flush with the face.
    const v = o.src.kind === "window" || o.src.kind === "clerestory" ? t / 2 - 0.05 : 0;
    asm.alongRun(run, o.glassMaterial, u0 + section, u1 - section, o.sill + section, o.head - section, v, 0.02, o.src.id);
    const every = o.src.mullionEvery;
    if (every > 0.4) {
      const count = Math.max(0, Math.floor(width / every) - 1);
      for (let i = 1; i <= count; i++)
        asm.alongRun(run, o.frameMaterial, u0 + (width * i) / (count + 1) - 0.03, u0 + (width * i) / (count + 1) + 0.03, o.sill, o.head, v, frameDepth, o.src.id);
    }
  }

  if (o.door) {
    const leafFinish = exterior ? doc.site.exterior.trim : wallFinish;
    if (o.src.kind === "slider" || o.src.kind === "bifold") {
      const panels = o.src.kind === "slider" ? 2 : Math.max(2, Math.round(width / 0.8));
      const panelWidth = width / panels;
      for (let i = 0; i < panels; i++)
        asm.alongRun(
          run,
          o.glassMaterial,
          u0 + i * panelWidth + 0.015,
          u0 + (i + 1) * panelWidth - 0.015,
          o.sill + 0.02,
          o.head - 0.02,
          i % 2 === 0 ? t / 4 : -t / 4,
          0.03,
          o.src.id
        );
    } else if (o.src.kind === "garage-door") {
      for (let i = 0; i < 4; i++)
        asm.alongRun(run, leafFinish, u0 + 0.03, u1 - 0.03, o.sill + (height * i) / 4 + 0.01, o.sill + (height * (i + 1)) / 4 - 0.01, 0, 0.06, o.src.id);
    } else if (exterior) {
      // Exterior leaves stay shut. Interior doors are cased openings: a closed
      // leaf turns a walkable tour into a row of sealed rooms, and the document
      // has no hinge state to draw one open honestly.
      const leaves = o.src.kind === "double" ? 2 : 1;
      const leafWidth = width / leaves;
      for (let i = 0; i < leaves; i++) {
        const from = u0 + i * leafWidth;
        asm.alongRun(run, leafFinish, from + 0.03, from + leafWidth - 0.03, o.sill, o.head - 0.03, 0, 0.055, o.src.id);
        // A handle bar, so a closed door still reads as something you can open.
        const hx = i === 0 ? from + leafWidth - 0.12 : from + 0.12;
        asm.alongRun(run, doc.site.exterior.accent, hx - 0.02, hx + 0.02, o.sill + height * 0.42, o.sill + height * 0.52, t / 2 + 0.03, 0.05, o.src.id);
      }
    }
  }

  // Sill panel and a projected nose on anything with a threshold above the floor.
  if (o.sill - run.base > 0.05) {
    asm.alongRun(run, o.frameMaterial, u0, u1, o.sill - 0.03, o.sill, 0, frameDepth, o.src.id);
    if (exterior) asm.alongRun(run, doc.site.exterior.trim, u0 - 0.05, u1 + 0.05, o.sill - 0.05, o.sill + 0.01, t / 2 + 0.02, 0.14, o.src.id);
  }
}

/* ── Levels ────────────────────────────────────────────────────────────────── */

/** Floors, slab edges, ceilings, walls and everything punched into them. */
export function buildLevel(asm: Assembler, doc: SceneDocument, level: Level, isTop: boolean) {
  const outlines = level.rooms.map((room) => shapePoints(room.shape));

  for (const room of level.rooms) {
    const points = shapePoints(room.shape);
    const outside = OUTSIDE_KINDS.includes(room.kind);
    asm.add(room.floorMaterial, solid(points, level.elevation - 0.22, 0.22), undefined, room.id, level.id);
    // The slab, 50 mm proud of the floor plate — reads as a plinth from outside.
    // Its top sits 10 mm *below* the finished floor: coincident faces z-fight and
    // let the slab material show through the timbers.
    asm.add(level.slabMaterial, solid(offsetPoly(points, 0.05), level.elevation - 0.32, 0.31), undefined, room.id, level.id);
    if (!outside && !room.openToSky)
      asm.add(
        room.ceilingMaterial || level.ceilingMaterial,
        solid(points, level.elevation + room.ceilingHeight, 0.12),
        undefined,
        room.id,
        level.id,
        "roof"
      );
  }

  const runs = mergeRuns(wallCandidates(level, doc.walls));
  classifyRuns(runs, outlines);
  const build = placeOpenings(
    runs,
    doc.openings.filter((o) => o.levelId === level.id && o.kind !== "skylight")
  );
  for (const dropped of build.skipped) asm.note(`Opening "${dropped.id}" found no wall to sit in and was skipped.`);

  for (const run of runs) {
    const room = level.rooms.find((r) => r.id === run.roomId);
    const explicitWall = doc.walls.find((w) => w.id === run.roomId);
    const finish =
      run.kind === "exterior"
        ? doc.site.exterior.facade
        : room?.wallMaterial ?? explicitWall?.material ?? doc.site.exterior.facade;
    for (const piece of runPieces(run)) asm.alongRun(run, finish, piece.u0, piece.u1, piece.y0, piece.y1, 0, run.thickness, run.id);

    // A shadow reveal at the floor line on the public face of the building.
    if (run.kind === "exterior" && doc.site.exterior.bands)
      for (const piece of runPieces(run)) {
        if (piece.y1 - piece.y0 < 0.5) continue;
        for (const v of [-(run.thickness / 2 + 0.012), run.thickness / 2 + 0.012])
          asm.alongRun(run, doc.site.exterior.trim, piece.u0, piece.u1, run.base, Math.min(piece.y1, run.base + 0.14), v, 0.024, run.id);
      }

    for (const opening of run.openings) buildOpening(asm, run, opening, doc, finish);
  }

  asm.bump("wallRuns", runs.length);
  asm.bump("placedOpenings", build.placed);
  if (isTop) buildRoof(asm, doc, level);
}

function buildRoof(asm: Assembler, doc: SceneDocument, level: Level) {
  const roof = level.roof;
  if (roof.kind === "none") return;
  const pitch = (roof.pitch * Math.PI) / 180;

  // One roof over the whole indoor footprint, not one per room. A slab and
  // parapet per room puts a 0.5 m wall on every party line, which reads as a
  // comb from above — and no building is roofed that way.
  const indoor = level.rooms.filter((room) => !OUTSIDE_KINDS.includes(room.kind) && !room.openToSky);
  const points = indoor.flatMap((room) => shapePoints(room.shape));
  const ceiling = Math.max(level.elevation + 2.4, ...indoor.map((room) => level.elevation + room.ceilingHeight));

  if (points.length >= 3) {
    const b = polyBounds(points);
    const w = b.size[0] + roof.overhang * 2;
    const d = b.size[1] + roof.overhang * 2;
    const [cx, cz] = b.center;
    const top = ceiling;

    if (indoor.some((room) => level.elevation + room.ceilingHeight < ceiling - 0.4))
      asm.note("Rooms on this level have different ceiling heights — the roof is set to the tallest.");

    if (roof.kind === "flat" || roof.kind === "parapet") {
      // Sit the roof on the ceiling slab (its top is at `top + 0.12`) instead of
      // sharing a face with it, which made grey patches flicker through ceilings.
      const roofY = top + 0.12 + roof.ridgeLift;
      asm.add(roof.material, solid(rectPoly(cx, cz, w, d), roofY, 0.18), undefined, level.id, level.id, "roof");
      if (roof.kind === "parapet")
        for (const e of polyEdges(rectPoly(cx, cz, w, d)))
          asm.brick(roof.material, [e.length, 0.42, 0.16], [e.mid[0], roofY + 0.37, e.mid[1]], yawOf(e.dir), level.id, level.id, "roof");
    } else if (roof.kind === "parasol") {
      asm.add(roof.material, solid(rectPoly(cx, cz, w, d), top + 0.55, 0.16), undefined, level.id, level.id, "roof");
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          asm.brick(roof.material, [0.16, 0.62, 0.16], [cx + sx * (w / 2 - 0.2), top + 0.26, cz + sz * (d / 2 - 0.2)], 0, level.id, level.id, "roof");
    } else {
      // Pitched: panels hinged along the ridge, eaves sitting on the wall head.
      if (roof.kind === "hip") asm.note("Hipped roofs are built as gables — the four-way hip is not modelled.");
      const short = Math.min(w, d);
      const longIsX = w >= d;
      const rise =
        roof.kind === "mono"
          ? Math.max(0.3, short * Math.tan(pitch) + roof.ridgeLift)
          : Math.max(0.25, (short / 2) * Math.tan(pitch) + roof.ridgeLift);
      const sides = roof.kind === "mono" ? [1] : [-1, 1];
      const flip = roof.kind === "butterfly" ? -1 : 1;

      for (const s of sides) {
        const run = roof.kind === "mono" ? short : short / 2;
        const slant = Math.hypot(run, rise);
        const angle = Math.atan2(rise, run);
        const size: [number, number, number] = longIsX ? [w, 0.16, slant] : [slant, 0.16, d];
        const rotation: [number, number, number] = longIsX ? [s * angle * flip, 0, 0] : [0, 0, -s * angle * flip];
        const offset = roof.kind === "mono" ? 0 : (s * short) / 4;
        const centre: Vec3 = longIsX ? [cx, top + rise / 2, cz + offset] : [cx + offset, top + rise / 2, cz];
        asm.add(roof.material, slab(size, [0, 0, 0], rotation), place(centre), level.id, level.id, "roof");
      }

      // Gable ends close the triangle; the fascia caps the eaves.
      if ((roof.kind === "gable" || roof.kind === "butterfly") && roof.pitch > 2)
        for (const s of [-1, 1])
          asm.brick(
            doc.site.exterior.facade,
            longIsX ? [0.08, rise, short] : [short, rise, 0.08],
            longIsX ? [cx + s * (w / 2), top + rise / 2, cz] : [cx, top + rise / 2, cz + s * (d / 2)],
            0,
            level.id,
            level.id,
            "roof"
          );
      const eaveY = roof.kind === "mono" ? top + rise / 2 : top + 0.12;
      for (const s of [-1, 1])
        asm.brick(
          roof.material,
          longIsX ? [w, 0.24, 0.06] : [0.06, 0.24, d],
          longIsX ? [cx, eaveY, cz + (s * d) / 2] : [cx + (s * w) / 2, eaveY, cz],
          0,
          level.id,
          level.id,
          "roof"
        );
    }
  }

  for (const light of doc.openings.filter((o) => o.levelId === level.id && o.kind === "skylight")) {
    const y = light.position[1] > 0.1 ? light.position[1] : ceiling + 0.05;
    asm.brick(level.roof.material, [light.width + 0.26, 0.3, light.width + 0.26], [light.position[0], y + 0.05, light.position[2]], 0, light.id, level.id, "roof");
    asm.brick(light.glassMaterial, [light.width, 0.06, light.width], [light.position[0], y + 0.2, light.position[2]], 0, light.id, level.id, "roof");
  }
}

/* ── Objects and features ──────────────────────────────────────────────────── */

/** A feature becomes a synth object at compile time: one pipeline, one look. */
export function synthetic(
  def: string,
  position: Vec3,
  rotation = 0,
  size?: Vec3,
  materials: Record<string, string> = {},
  id = def,
  levelId = "l00"
): SceneObject {
  return {
    id,
    def,
    kind: "fixture",
    position,
    rotation,
    size,
    materials,
    levelId,
    locked: true,
    hidden: false,
  };
}

/**
 * Merge a generated form into the buckets. Geometry arrives in local space, so
 * the instance's own placement matrix is applied here; the per-instance world
 * matrix that used to live in the renderer is gone — geometry has to be baked.
 */
export function addGenerated(asm: Assembler, generated: Generated, spec?: SceneObject): void {
  const entry = spec ? CATALOG_BY_ID.get(spec.def) : undefined;
  const mats = spec?.materials ?? {};
  const primary = mats.primary ?? entry?.primary ?? "wood.oak.wide";
  const accent = mats.accent ?? entry?.accent ?? "metal.anodised";
  const foliage = mats.foliage ?? "foliage.olive";
  const glow = mats.glow ?? "bulb.warm";
  const matrix = spec ? place(spec.position, [0, spec.rotation, 0]) : undefined;
  const id = spec?.id ?? "generated";
  const levelId = spec?.levelId;

  for (const g of generated.primary) asm.add(primary, g, matrix, id, levelId);
  for (const g of generated.hard) asm.add(accent, g, matrix, id, levelId);
  for (const g of generated.foliage) asm.add(foliage, g, matrix, id, levelId);
  for (const g of generated.glow) asm.add(glow, g, matrix, id, levelId);

  const yaw = spec?.rotation ?? 0;
  const origin = spec?.position ?? [0, 0, 0];
  for (const light of generated.lights) {
    const [lx, ly, lz] = light.position;
    const lifted: Omit<CompiledLight, "sourceId"> = {
      position: [origin[0] + lx * Math.cos(yaw) + lz * Math.sin(yaw), origin[1] + ly, origin[2] - lx * Math.sin(yaw) + lz * Math.cos(yaw)],
      color: light.color,
      intensity: light.intensity,
      distance: light.distance,
      ...(light.cone ? { cone: light.cone } : {}),
    };
    if (!light.kind || light.kind === "point" || light.kind === "spot") asm.light(lifted, id);
    else if (light.position[1] > 0.6)
      // Surface fixtures wash downward; the emissive bucket already glows.
      asm.light({ ...lifted, color: "#fff4e2", intensity: lifted.intensity * 0.16, distance: 9, cone: { angle: 0.9, penumbra: 0.8 } }, id);
    else asm.light({ ...lifted, intensity: lifted.intensity * 0.08, distance: 4.5 }, id);
  }
}

/** A catalogue object, baked into the shared buffers at its authored transform. */
export function buildObject(asm: Assembler, spec: SceneObject): void {
  if (spec.hidden) return;
  if (spec.glb) asm.note(`Imported asset "${spec.name ?? spec.glb}" fell back to its synth stand-in.`);
  addGenerated(asm, generateObject(spec), spec);
}

/* ── Features ──────────────────────────────────────────────────────────────────── */

/**
 * Features are parametric architecture rather than products: they resize with
 * the room that contains them. Most already have a catalogue generator that
 * fits; the handful that do not are built here, because a flight of stairs is
 * the difference between a villa and a box.
 */
const FEATURE_DEF: Record<Feature["kind"], { def: string | null; note?: string }> = {
  "stair-straight": { def: null },
  "stair-u": { def: null, note: "U-shaped flights are built as a single straight run." },
  "stair-spiral": { def: null, note: "Spiral flights are built as a single straight run." },
  "stair-floating": { def: null },
  island: { def: "kitchen-island" },
  peninsula: { def: "counter", note: "A peninsula is built as a straight counter run." },
  "counter-run": { def: "counter" },
  "tall-units": { def: "wardrobe" },
  "upper-units": { def: "wardrobe" },
  "wardrobe-run": { def: "wardrobe" },
  "vanity-single": { def: "cabinet-bathroom" },
  "vanity-double": { def: "vanity-double" },
  "bathtub-freestanding": { def: "bath-tub" },
  "shower-wet": { def: "shower-wet" },
  "wc-suite": { def: "toilet", note: "A WC suite is built as its closest element." },
  fireplace: { def: "fireplace-mass" },
  "media-wall": { def: "media-unit" },
  bookwall: { def: "bookshelf" },
  "bar-counter": { def: "counter" },
  column: { def: "column" },
  arch: { def: "arch" },
  "screen-slatted": { def: "screen" },
  "partition-glass": { def: "partition" },
  "rail-balustrade": { def: "railing" },
  mezzanine: { def: null },
  "skylight-trough": { def: null },
  "planter-long": { def: "planter" },
  podium: { def: "plinth" },
};

/** Feature materials arrive under loose authoring keys; collapse them onto the
 *  two slots every generator understands, keeping any specialist slot. */
function featureMaterials(m: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const primary = m.primary ?? m.cabinetry ?? m.joinery ?? m.wood ?? m.timber ?? m.fabric ?? m.stone ?? m.plaster ?? m.finish;
  const accent = m.accent ?? m.metal ?? m.hardware ?? m.handle ?? m.glass ?? m.stone;
  if (primary) out.primary = primary;
  if (accent) out.accent = accent;
  if (m.glass) out.glass = m.glass;
  if (m.foliage ?? m.plant) out.foliage = m.foliage ?? m.plant;
  if (m.glow ?? m.light ?? m.emissive) out.glow = m.glow ?? m.light ?? m.emissive;
  return out;
}

/** One feature, baked into the shared buffers at its authored transform. */
export function buildFeature(asm: Assembler, f: Feature, ceilingY: number): void {
  const mapped = FEATURE_DEF[f.kind];
  if (!mapped) {
    asm.note(`Feature "${f.id}" has unknown kind "${f.kind}" and was skipped.`);
    return;
  }
  if (mapped.note) asm.note(`${f.kind} "${f.id}": ${mapped.note}`);

  if (f.kind === "mezzanine") return buildMezzanine(asm, f);
  if (f.kind === "skylight-trough") return buildRooflight(asm, f, ceilingY);
  if (f.kind.startsWith("stair-")) return buildStair(asm, f);

  const spec = synthetic(mapped.def ?? f.kind, f.position, f.rotation, [f.w, f.h, f.d], featureMaterials(f.materials), f.id, f.levelId);
  addGenerated(asm, generateObject(spec), spec);
}

/** Bake a freshly built local-space geometry into a feature's world transform. */
function bake(geo: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  return geo.applyMatrix4(matrix);
}

/** A local placement applied after a feature's own transform. */
function at(position: Vec3, base: THREE.Matrix4): THREE.Matrix4 {
  return base.clone().multiply(place(position));
}

/**
 * A flight of stairs: treads, risers, two stringers and a rail. `w` is the plan
 * run, `d` the width, `h` the total rise; tread count comes from params or from
 * a comfortable 180 mm rise.
 */
function buildStair(asm: Assembler, f: Feature): void {
  const rise = Math.max(0.6, f.h);
  const run = Math.max(0.8, f.w);
  const width = Math.max(0.6, f.d);
  const steps = Math.max(3, Math.min(40, Math.round(f.params.treads ?? rise / 0.18)));
  const stepRise = rise / steps;
  const stepRun = run / steps;
  const stone = f.materials.stone ?? f.materials.primary ?? "concrete.grey";
  const steel = f.materials.metal ?? f.materials.accent ?? "metal.anodised";
  const floating = f.kind === "stair-floating";
  const m = place(f.position, [0, f.rotation, 0]);

  for (let i = 0; i < steps; i++) {
    const top = (i + 1) * stepRise;
    const centre = (i + 0.5) * stepRun;
    asm.add(stone, bake(slab([stepRun + 0.02, 0.05, width], [centre, top - 0.025, 0], [0, 0, 0], 0.012), m), undefined, f.id, f.levelId);
    if (!floating && i < steps - 1)
      asm.add(stone, bake(box(0.03, stepRise - 0.05, width), at([centre + stepRun / 2, top - stepRise / 2 - 0.025, 0], m)), undefined, f.id, f.levelId);
  }

  const slope = Math.hypot(run, rise);
  const angle = Math.atan2(rise, run);
  for (const s of [-1, 1]) {
    const z = s * (width / 2 + 0.05);
    asm.add(steel, bake(slab([slope, 0.22, 0.05], [run / 2, rise / 2 - 0.15, z], [0, 0, angle]), m), undefined, f.id, f.levelId);
    asm.add(steel, bake(strut([0, 0.95, z], [run, rise + 0.95, z], 0.026, 8), m), undefined, f.id, f.levelId);
    const posts = Math.max(2, Math.round(slope / 1.1));
    for (let i = 0; i <= posts; i++) {
      const t = (i / posts) * run;
      const y = t * Math.tan(angle);
      asm.add(steel, bake(strut([t, y, z], [t, y + 0.95, z], 0.018, 6), m), undefined, f.id, f.levelId);
    }
  }
}

/** A mezzanine: a deck, its fascia, columns and a guard on the three open sides. */
function buildMezzanine(asm: Assembler, f: Feature): void {
  const w = Math.max(1, f.w);
  const d = Math.max(1, f.d);
  const rise = Math.max(1.8, f.h);
  const deck = f.materials.primary ?? f.materials.wood ?? "wood.oak.wide";
  const steel = f.materials.metal ?? f.materials.accent ?? "metal.anodised";
  const m = place(f.position, [0, f.rotation, 0]);

  asm.add(deck, bake(slab([w, 0.16, d], [0, rise - 0.08, 0], [0, 0, 0], 0.01), m), undefined, f.id, f.levelId);
  asm.add(steel, bake(box(w + 0.06, 0.1, d + 0.06), at([0, rise - 0.19, 0], m)), undefined, f.id, f.levelId);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      asm.add(
        steel,
        bake(strut([sx * (w / 2 - 0.2), 0, sz * (d / 2 - 0.2)], [sx * (w / 2 - 0.2), rise - 0.19, sz * (d / 2 - 0.2)], 0.06, 8), m),
        undefined,
        f.id,
        f.levelId
      );

  // Guard the three open sides; the -Z edge is taken as the wall the stair lands in.
  const guard = (length: number, offset: Vec3, yaw: number) => {
    const spec = synthetic(
      "railing",
      [f.position[0] + offset[0], f.position[1] + rise, f.position[2] + offset[2]],
      f.rotation + yaw,
      [length, 1.0, 0.1],
      { accent: steel },
      f.id,
      f.levelId
    );
    addGenerated(asm, generateObject(spec), spec);
  };
  guard(w, [0, 0, -d / 2], 0);
  guard(d, [-w / 2, 0, 0], Math.PI / 2);
  guard(d, [w / 2, 0, 0], Math.PI / 2);
}

/** A rooflight: a kerf upstand, a glazed lid and the light it lets through. */
function buildRooflight(asm: Assembler, f: Feature, ceilingY: number): void {
  const w = Math.max(0.4, f.w);
  const d = Math.max(0.4, f.d);
  const y = f.position[1] > 0.2 ? f.position[1] : ceilingY;
  const frame = f.materials.metal ?? f.materials.primary ?? "metal.anodised";
  const glass = f.materials.glass ?? "glass.clear";
  for (const s of [-1, 1]) {
    asm.brick(frame, [w + 0.3, 0.34, 0.15], [f.position[0], y + 0.17, f.position[2] + s * (d / 2 + 0.075)], 0, f.id, f.levelId);
    asm.brick(frame, [0.15, 0.34, d + 0.3], [f.position[0] + s * (w / 2 + 0.075), y + 0.17, f.position[2]], 0, f.id, f.levelId);
  }
  asm.add(glass, solid(rectPoly(f.position[0], f.position[2], w, d), y + 0.26, 0.05), undefined, f.id, f.levelId);
  asm.light(
    { position: [f.position[0], y - 0.15, f.position[2]], color: "#eaf2ff", intensity: Math.min(40, w * d * 7), distance: Math.max(w, d) * 3 },
    f.id
  );
}


/* ── Entry points ──────────────────────────────────────────────────────────── */

/** Highest finished ceiling on a level — the plane roof-mounted features sit under. */
function ceilingHeight(doc: SceneDocument, levelId: string): number {
  const level = doc.levels.find((l) => l.id === levelId) ?? doc.levels[0];
  if (!level) return 3;
  return Math.max(level.elevation + 2.4, ...level.rooms.map((r) => level.elevation + r.ceilingHeight));
}

/** Compile a document from scratch: every buffer, light, stat and note. */
export function compileDocument(doc: SceneDocument): CompiledScene {
  const asm = new Assembler(doc);
  asm.bump("levels", doc.levels.length);
  buildSite(asm, doc);
  doc.levels.forEach((level, i) => {
    asm.bump("rooms", level.rooms.length);
    buildLevel(asm, doc, level, i === doc.levels.length - 1);
  });
  for (const object of doc.objects) buildObject(asm, object);
  asm.bump("objects", doc.objects.filter((o) => !o.hidden).length);
  for (const feature of doc.features) buildFeature(asm, feature, ceilingHeight(doc, feature.levelId));
  asm.bump("features", doc.features.length);
  asm.bump("openings", doc.openings.length);
  return asm.build();
}

// Keyed on document identity, so a mutated document can never be served from it.
let cache: { doc: SceneDocument; at: number; value: CompiledScene } | null = null;

/** The single entry point the renderer uses. */
export function compileScene(doc: SceneDocument): CompiledScene {
  if (cache && cache.doc === doc && cache.at === doc.updatedAt) return cache.value;
  const value = compileDocument(doc);
  cache = { doc, at: doc.updatedAt, value };
  return value;
}

/**
 * Stage is a camera and LOD concern, not a geometry one — the same buffer set
 * serves all four. Kept as a distinct entry point so the viewer keeps its
 * `compileStage(doc, stage)` call and stages can diverge later.
 */
export function compileStage(doc: SceneDocument, _stage: "plan" | "dollhouse" | "walk" | "photo"): CompiledScene {
  void _stage;
  return compileScene(doc);
}

/** Frees the GPU buffers a compiled scene owns and drops it from the cache. */
export function disposeCompiled(scene: CompiledScene): void {
  if (cache?.value === scene) cache = null;
  for (const entry of scene.geometries) entry.geometry.dispose();
}

