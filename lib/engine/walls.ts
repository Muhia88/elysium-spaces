import type { Level, Opening, Vec2, Wall } from "@/lib/schema/scene";
import { shapePoints, polyEdges, pointInPoly, type Poly } from "@/lib/geo/polygon";

/**
 * Wall extraction.
 *
 * Walls are never authored — they fall out of room outlines. Every room edge
 * becomes a wall candidate; two rooms that share an edge produce two candidates
 * on the same supporting line, which get merged into one run carrying the thicker
 * build-up. Each run is then classified exterior or party by probing the space on
 * both sides of it, and openings are projected onto the run they sit in — so a
 * door or a full-height slider is a hole in a run, not a separate object.
 *
 * A run is stored parametrically: a canonical unit direction (ux, uz), the signed
 * perpendicular offset of its centreline, and the [u0, u1] span it occupies along
 * that line. That makes merging, opening placement and mitering arithmetic-free.
 */

export type WallKind = "exterior" | "party" | "screen";

export type PlacedOpening = {
  id: string;
  kind: Opening["kind"];
  /** Along-run position of each jamb. */
  u0: number;
  u1: number;
  /** Absolute heights of the threshold and the head. */
  sill: number;
  head: number;
  /** Coplanar centre, ready for a frame / leaf / glass builder. */
  center: Vec2;
  normal: Vec2;
  frameMaterial: string;
  glassMaterial: string;
  /** True for anything you walk through — the compiler picks the assembly. */
  door: boolean;
  /** The authored opening, kept so a rejected one can be reported verbatim. */
  src: Opening;
};

export type WallRun = {
  id: string;
  ux: number;
  uz: number;
  /** Signed perpendicular offset: every centreline point p satisfies p·n = offset. */
  offset: number;
  u0: number;
  u1: number;
  /** Unit normal of the face that faces away from what the wall shelters. */
  normal: Vec2;
  thickness: number;
  base: number;
  top: number;
  kind: WallKind;
  roomId: string;
  levelId: string;
  openings: PlacedOpening[];
};

export function runLength(run: WallRun): number {
  return run.u1 - run.u0;
}

/** Point on a run's centreline: `u` along the run, `v` across it along `normal`. */
export function runPoint(run: WallRun, u: number, v = 0): Vec2 {
  const nx = -run.uz;
  const nz = run.ux;
  return [run.ux * u + run.offset * nx + nx * v, run.uz * u + run.offset * nz + nz * v];
}

/** Yaw that turns +X onto the run's direction (three.js Y rotation). */
export function runYaw(run: WallRun): number {
  return Math.atan2(-run.uz, run.ux);
}

export type Candidate = {
  ux: number;
  uz: number;
  offset: number;
  u0: number;
  u1: number;
  /** Normal of the owning room's boundary at this edge, in canonical form. */
  outward: number;
  thickness: number;
  base: number;
  top: number;
  roomId: string;
  levelId: string;
  interior: boolean;
};

/** Fold a direction into [0, π) so A→B and B→A collapse onto the same line. */
function canonicalize(dir: Vec2) {
  let angle = Math.atan2(dir[1], dir[0]);
  if (angle < 0) angle += Math.PI;
  if (angle >= Math.PI) angle -= Math.PI;
  const ux = Math.cos(angle);
  const uz = Math.sin(angle);
  return { ux, uz, angle };
}

/** 0.5° × 10 mm buckets: tight enough to keep distinct walls apart. */
function lineKey(angle: number, offset: number) {
  return `${Math.round((angle * 180) / 0.5)}|${Math.round(offset * 100)}`;
}

/** One candidate per room edge (plus any authored standalone walls) for a storey. */
export function wallCandidates(level: Level, explicitWalls: Wall[] = []): Candidate[] {
  const out: Candidate[] = [];
  for (const room of level.rooms) {
    if (room.wallThickness <= 0) continue;
    for (const e of polyEdges(shapePoints(room.shape))) {
      if (e.length < 0.05) continue;
      const { ux, uz, angle } = canonicalize(e.dir);
      const forward = e.dir[0] * ux + e.dir[1] * uz >= 0;
      const a = forward ? e.a : e.b;
      const t0 = a[0] * ux + a[1] * uz;
      const b = forward ? e.b : e.a;
      const t1 = b[0] * ux + b[1] * uz;
      // Wall height carries half the build-up so a parapet reads over the slab.
      const height = Math.max(0.6, room.ceilingHeight + room.wallThickness / 2);
      out.push({
        ux,
        uz,
        offset: a[0] * -uz + a[1] * ux,
        u0: Math.min(t0, t1),
        u1: Math.max(t0, t1),
        outward: e.normal[0] * -uz + e.normal[1] * ux >= 0 ? 1 : -1,
        thickness: room.wallThickness,
        base: level.elevation,
        top: level.elevation + height,
        roomId: room.id,
        levelId: level.id,
        interior: room.interior,
      });
      void angle;
    }
  }
  for (const wall of explicitWalls) {
    if (wall.levelId !== level.id || wall.thickness <= 0) continue;
    const dx = wall.end[0] - wall.start[0];
    const dz = wall.end[1] - wall.start[1];
    const length = Math.hypot(dx, dz);
    if (length < 0.05) continue;
    const { ux, uz } = canonicalize([dx / length, dz / length]);
    const t0 = wall.start[0] * ux + wall.start[1] * uz;
    const t1 = wall.end[0] * ux + wall.end[1] * uz;
    out.push({
      ux,
      uz,
      offset: wall.start[0] * -uz + wall.start[1] * ux,
      u0: Math.min(t0, t1),
      u1: Math.max(t0, t1),
      outward: 1,
      thickness: wall.thickness,
      base: level.elevation,
      top: level.elevation + wall.height,
      roomId: wall.roomId ?? wall.id,
      levelId: level.id,
      interior: wall.interior,
    });
  }
  return out;
}

/** Merge candidates on the same supporting line whose spans touch or overlap. */
export function mergeRuns(candidates: Candidate[]): WallRun[] {
  const buckets = new Map<string, Candidate[]>();
  for (const c of candidates) {
    const key = lineKey(Math.atan2(c.uz, c.ux), c.offset);
    const list = buckets.get(key);
    if (list) list.push(c);
    else buckets.set(key, [c]);
  }

  const runs: WallRun[] = [];
  for (const group of buckets.values()) {
    const sorted = [...group].sort((p, q) => p.u0 - q.u0);
    let cur: (Candidate & { screen: boolean }) | null = null;

    const flush = () => {
      if (!cur) return;
      runs.push({
        id: `wall:${cur.levelId}:${Math.round(cur.u0 * 50)}:${Math.round(cur.u1 * 50)}`,
        ux: cur.ux,
        uz: cur.uz,
        offset: cur.offset,
        u0: cur.u0,
        u1: cur.u1,
        normal: [-cur.uz, cur.ux],
        thickness: cur.thickness,
        base: cur.base,
        top: cur.top,
        kind: cur.screen ? "screen" : "party",
        roomId: cur.roomId,
        levelId: cur.levelId,
        openings: [],
      });
      cur = null;
    };

    for (const c of sorted) {
      if (cur && c.u0 <= cur.u1 + 0.02) {
        // Shared edge or butt joint: grow the span, keep the heavier build-up.
        cur.u1 = Math.max(cur.u1, c.u1);
        cur.top = Math.max(cur.top, c.top);
        cur.base = Math.min(cur.base, c.base);
        cur.screen = cur.screen && c.interior;
        if (c.thickness > cur.thickness) {
          cur.thickness = c.thickness;
          cur.roomId = c.roomId;
        }
        continue;
      }
      flush();
      cur = { ...c, screen: c.interior };
    }
    flush();
  }
  return runs;
}

/**
 * Decide which face of each run is the weather side by probing a short distance
 * either way against the level's room outlines. The stored normal always points
 * away from whatever the wall shelters.
 */
export function classifyRuns(runs: WallRun[], outlines: Poly[]): void {
  // Inside any room counts as inside the building, so party walls read correctly.
  const sheltered = (p: Vec2) => outlines.some((o) => pointInPoly(o, p));
  for (const run of runs) {
    const centre = runPoint(run, (run.u0 + run.u1) / 2);
    const n: Vec2 = [-run.uz, run.ux];
    const gap = run.thickness / 2 + 0.2;
    const plus = sheltered([centre[0] + n[0] * gap, centre[1] + n[1] * gap]);
    const minus = sheltered([centre[0] - n[0] * gap, centre[1] - n[1] * gap]);
    if (!plus && minus) run.normal = n;
    else if (!minus && plus) run.normal = [-n[0], -n[1]];
    else {
      run.normal = plus ? [-n[0], -n[1]] : n;
      if (!plus && !minus && run.kind === "party") run.kind = "exterior";
    }
  }
}

export type WallBuild = {
  runs: WallRun[];
  /** Openings that found no wall to sit in — surfaced in the inspector. */
  skipped: Opening[];
  placed: number;
};

/**
 * Project each opening onto the run it belongs to. An opening has to agree with
 * the run's direction and sit within `tolerance` of its centreline; it is then
 * snapped onto the wall so frames and reveals always line up.
 */
/** Anything measured from the finished floor rather than set on a sill. */
const DOOR_KINDS = new Set<Opening["kind"]>(["door", "double", "slider", "bifold", "arch", "garage-door"]);

export function placeOpenings(runs: WallRun[], openings: Opening[], tolerance = 0.7): WallBuild {
  const skipped: Opening[] = [];
  let placed = 0;

  for (const opening of openings) {
    if (opening.kind === "skylight") continue; // resolved by the roof builder
    const px = opening.position[0];
    const pz = opening.position[2];

    let best: { run: WallRun; u: number; distance: number } | null = null;
    for (const run of runs) {
      // Direction agreement also rejects openings authored for a cross wall.
      const align = Math.abs(opening.normal[0] * -run.uz + opening.normal[1] * run.ux);
      if (align < 0.85) continue;
      const ax = run.ux * run.u0 + run.offset * -run.uz;
      const az = run.uz * run.u0 + run.offset * run.ux;
      const vx = px - ax;
      const vz = pz - az;
      const u = vx * run.ux + vz * run.uz;
      if (u < -0.02 || u > runLength(run) + 0.02) continue;
      const distance = Math.abs(vx * -run.uz + vz * run.ux);
      if (distance > tolerance) continue;
      if (!best || distance < best.distance) best = { run, u, distance };
    }
    if (!best) {
      skipped.push(opening);
      continue;
    }

    const run = best.run;
    const length = runLength(run);
    const half = Math.max(0.05, opening.width / 2);
    const u0 = Math.max(0, Math.min(best.u - half, length - 0.02));
    const u1 = Math.min(length, Math.max(best.u + half, u0 + 0.02));
    run.openings.push({
      id: opening.id,
      kind: opening.kind,
      u0,
      u1,
      sill: run.base + opening.sill,
      head: run.base + opening.sill + opening.height,
      center: runPoint(run, (u0 + u1) / 2),
      normal: run.normal,
      frameMaterial: opening.frameMaterial,
      glassMaterial: opening.glassMaterial,
      door: DOOR_KINDS.has(opening.kind),
      src: opening,
    });
    placed++;
  }

  for (const run of runs) {
    run.openings.sort((p, q) => p.u0 - q.u0);
    const kept: PlacedOpening[] = [];
    let cursor = -Infinity;
    for (const o of run.openings) {
      // Overlaps and openings taller than the storey get reported, not mangled.
      if (o.u0 < cursor + 0.08 || o.head > run.top + 1e-3) {
        skipped.push(o.src);
        continue;
      }
      kept.push(o);
      cursor = o.u1;
    }
    run.openings = kept;
  }

  return { runs, skipped, placed };
}

/**
 * The solid rectangles left once a run's openings are punched out, in the run's
 * local space (u along the wall from its origin, y absolute). Sill panels and
 * headers fall out of the same walk, which is why a window with a 0.5 m sill is
 * still one wall rather than three objects.
 */
export function runPieces(
  run: WallRun,
  headDepth = 0
): { u0: number; u1: number; y0: number; y1: number }[] {
  const top = run.top + headDepth;
  const pieces: { u0: number; u1: number; y0: number; y1: number }[] = [];
  let cursor = run.u0;
  for (const o of run.openings) {
    const u0 = run.u0 + o.u0;
    const u1 = run.u0 + o.u1;
    if (u0 - cursor > 0.004) pieces.push({ u0: cursor, u1: u0, y0: run.base, y1: top });
    if (o.sill - run.base > 0.004) pieces.push({ u0, u1, y0: run.base, y1: o.sill });
    if (top - o.head > 0.004) pieces.push({ u0, u1, y0: o.head, y1: top });
    cursor = Math.max(cursor, u1);
  }
  if (run.u1 - cursor > 0.004) pieces.push({ u0: cursor, u1: run.u1, y0: run.base, y1: top });
  return pieces;
}
