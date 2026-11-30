import { dimensionsFor } from "@/lib/engine/catalog";
import { mergeRuns, placeOpenings, wallCandidates } from "@/lib/engine/walls";
import { closestOnSegment, distanceToOutline, pointInPoly, polyArea, shapePoints, type Poly } from "@/lib/geo/polygon";
import { levelById, roomById, type Opening, type Room, type SceneDocument, type SceneObject, type Vec2, type Wall } from "@/lib/scene/schema";

/**
 * Architectural & spatial validators for a SceneDocument.
 *
 * Pure and DOM-free: used by tests, Studio diagnostics, and AI tool validation.
 * Checks three core invariants:
 *   1. Walls and room footprints close cleanly without degenerate or crossing edges.
 *   2. Doors and openings sit on valid walls within span, alignment, and height limits.
 *   3. Placed objects fit inside their assigned room (and beneath its ceiling).
 */

export type ValidationSeverity = "error" | "warning";

export type ValidationIssue = {
  code:
    | "ROOM_OPEN_OR_DEGENERATE"
    | "ROOM_SELF_INTERSECTING"
    | "WALL_MISSING_LEVEL"
    | "WALL_TOO_SHORT"
    | "WALL_LOOP_OPEN"
    | "OPENING_MISSING_LEVEL"
    | "OPENING_MISSING_WALL"
    | "OPENING_OFF_WALL"
    | "OBJECT_MISSING_LEVEL"
    | "OBJECT_MISSING_ROOM"
    | "OBJECT_OUTSIDE_ROOM"
    | "OBJECT_EXCEEDS_CEILING";
  severity: ValidationSeverity;
  message: string;
  entityId?: string;
  levelId?: string;
};

export type ValidationReport = {
  ok: boolean;
  issues: ValidationIssue[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
};

const MIN_EDGE = 0.05;
const MIN_AREA = 0.05;
const LOOP_TOLERANCE = 0.05;

function ccw(a: Vec2, b: Vec2, c: Vec2): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const d1 = ccw(c, d, a);
  const d2 = ccw(c, d, b);
  const d3 = ccw(a, b, c);
  const d4 = ccw(a, b, d);
  return ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) && ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6));
}

function hasSelfIntersection(poly: Poly): boolean {
  const n = poly.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a1 = poly[i];
    const a2 = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      // Adjacent wrap-around edge (n - 1 -> 0) shares vertex 0 with edge (0 -> 1).
      if (i === 0 && j === n - 1) continue;
      const b1 = poly[j];
      const b2 = poly[(j + 1) % n];
      if (segmentsCross(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

function closePoints(a: Vec2, b: Vec2, tolerance = LOOP_TOLERANCE): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= tolerance;
}

/** Validate that room polygons and explicit wall loops close cleanly. */
export function validateWallClosure(doc: SceneDocument): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const level of doc.levels) {
    for (const room of level.rooms) {
      const poly = shapePoints(room.shape);
      if (poly.length < 3) {
        issues.push({
          code: "ROOM_OPEN_OR_DEGENERATE",
          severity: "error",
          entityId: room.id,
          levelId: level.id,
          message: `Room "${room.name}" has fewer than 3 vertices.`,
        });
        continue;
      }

      const selfIntersects = hasSelfIntersection(poly);
      if (selfIntersects) {
        issues.push({
          code: "ROOM_SELF_INTERSECTING",
          severity: "error",
          entityId: room.id,
          levelId: level.id,
          message: `Room "${room.name}" walls self-intersect.`,
        });
      }

      if (!selfIntersects && polyArea(poly) < MIN_AREA) {
        issues.push({
          code: "ROOM_OPEN_OR_DEGENERATE",
          severity: "error",
          entityId: room.id,
          levelId: level.id,
          message: `Room "${room.name}" has a degenerate footprint.`,
        });
        continue;
      }

      let hasShortEdge = false;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < MIN_EDGE) {
          hasShortEdge = true;
          break;
        }
      }
      if (hasShortEdge) {
        issues.push({
          code: "ROOM_OPEN_OR_DEGENERATE",
          severity: "error",
          entityId: room.id,
          levelId: level.id,
          message: `Room "${room.name}" has a zero-length or sub-50 mm wall edge.`,
        });
      }
    }
  }

  const loops = new Map<string, Wall[]>();
  for (const wall of doc.walls) {
    if (!levelById(doc, wall.levelId)) {
      issues.push({
        code: "WALL_MISSING_LEVEL",
        severity: "error",
        entityId: wall.id,
        levelId: wall.levelId,
        message: `Wall "${wall.id}" references missing level "${wall.levelId}".`,
      });
    }
    const len = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
    if (len < MIN_EDGE) {
      issues.push({
        code: "WALL_TOO_SHORT",
        severity: "error",
        entityId: wall.id,
        levelId: wall.levelId,
        message: `Wall "${wall.id}" is shorter than ${MIN_EDGE} m.`,
      });
    }
    if (wall.loopId) {
      const key = `${wall.levelId}:${wall.loopId}`;
      const list = loops.get(key);
      if (list) list.push(wall);
      else loops.set(key, [wall]);
    }
  }

  for (const [key, walls] of loops.entries()) {
    const levelId = walls[0]?.levelId;
    if (walls.length < 3) {
      issues.push({
        code: "WALL_LOOP_OPEN",
        severity: "error",
        entityId: key,
        levelId,
        message: `Wall loop "${key}" needs at least 3 segments to close.`,
      });
      continue;
    }

    const endpoints: Vec2[] = [];
    for (const wall of walls) {
      endpoints.push(wall.start, wall.end);
    }

    const openEnd = endpoints.some((pt) => {
      const degree = endpoints.filter((other) => closePoints(pt, other)).length;
      return degree < 2;
    });

    if (openEnd) {
      issues.push({
        code: "WALL_LOOP_OPEN",
        severity: "error",
        entityId: key,
        levelId,
        message: `Wall loop "${key}" does not close within ${LOOP_TOLERANCE} m.`,
      });
    }
  }

  return issues;
}

function openingMatchesExplicitWall(opening: Opening, wall: Wall): boolean {
  const dx = wall.end[0] - wall.start[0];
  const dz = wall.end[1] - wall.start[1];
  const len = Math.hypot(dx, dz);
  if (len < MIN_EDGE) return false;
  const nx = -dz / len;
  const nz = dx / len;
  const align = Math.abs(opening.normal[0] * nx + opening.normal[1] * nz);
  if (align < 0.85) return false;
  const proj = closestOnSegment([opening.position[0], opening.position[2]], wall.start, wall.end);
  return proj.distance <= 0.7;
}

/** Validate that doors, windows, and other wall openings sit cleanly on walls. */
export function validateOpeningsOnWalls(doc: SceneDocument): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const opening of doc.openings) {
    if (!levelById(doc, opening.levelId)) {
      issues.push({
        code: "OPENING_MISSING_LEVEL",
        severity: "error",
        entityId: opening.id,
        levelId: opening.levelId,
        message: `Opening "${opening.id}" references missing level "${opening.levelId}".`,
      });
      continue;
    }

    if (opening.wallId) {
      const wall = doc.walls.find((w) => w.id === opening.wallId && w.levelId === opening.levelId);
      if (!wall) {
        issues.push({
          code: "OPENING_MISSING_WALL",
          severity: "error",
          entityId: opening.id,
          levelId: opening.levelId,
          message: `Opening "${opening.id}" references missing wall "${opening.wallId}".`,
        });
      } else if (!openingMatchesExplicitWall(opening, wall)) {
        issues.push({
          code: "OPENING_OFF_WALL",
          severity: "error",
          entityId: opening.id,
          levelId: opening.levelId,
          message: `Opening "${opening.id}" does not sit on wall "${wall.id}".`,
        });
      }
    }
  }

  for (const level of doc.levels) {
    const levelOpenings = doc.openings.filter((o) => o.levelId === level.id && o.kind !== "skylight");
    if (levelOpenings.length === 0) continue;
    const runs = mergeRuns(wallCandidates(level, doc.walls));
    const build = placeOpenings(runs, levelOpenings);
    for (const skipped of build.skipped) {
      issues.push({
        code: "OPENING_OFF_WALL",
        severity: "error",
        entityId: skipped.id,
        levelId: level.id,
        message: `Opening "${skipped.id}" (${skipped.kind}) does not sit cleanly on any wall on level "${level.id}".`,
      });
    }
  }

  return issues;
}

function objectFootprintCorners(object: SceneObject): Vec2[] {
  const dims = dimensionsFor(object);
  const hw = dims.w / 2;
  const hd = dims.d / 2;
  const cos = Math.cos(object.rotation);
  const sin = Math.sin(object.rotation);
  const [cx, , cz] = object.position;
  const local: Vec2[] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  return local.map(([lx, lz]) => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos]);
}

function pointFitsRoom(poly: Poly, room: Room, point: Vec2, edgeGrace: number): boolean {
  return pointInPoly(poly, point) || distanceToOutline(poly, point) <= edgeGrace;
}

/** Validate that room-assigned objects fit within their room footprint and height. */
export function validateObjectsInRooms(doc: SceneDocument): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const object of doc.objects) {
    if (!levelById(doc, object.levelId)) {
      issues.push({
        code: "OBJECT_MISSING_LEVEL",
        severity: "error",
        entityId: object.id,
        levelId: object.levelId,
        message: `Object "${object.id}" references missing level "${object.levelId}".`,
      });
      continue;
    }

    if (!object.roomId) continue;

    const found = roomById(doc, object.roomId);
    if (!found || found.level.id !== object.levelId) {
      issues.push({
        code: "OBJECT_MISSING_ROOM",
        severity: "error",
        entityId: object.id,
        levelId: object.levelId,
        message: `Object "${object.id}" references missing room "${object.roomId}" on level "${object.levelId}".`,
      });
      continue;
    }

    const { room } = found;
    const poly = shapePoints(room.shape);
    const center: Vec2 = [object.position[0], object.position[2]];
    const cornerGrace = room.wallThickness / 2 + 0.12;
    const centerInside = pointFitsRoom(poly, room, center, 0.08);
    const corners = objectFootprintCorners(object);
    const allCornersFit = corners.every((corner) => pointFitsRoom(poly, room, corner, cornerGrace));

    if (!centerInside || !allCornersFit) {
      issues.push({
        code: "OBJECT_OUTSIDE_ROOM",
        severity: "error",
        entityId: object.id,
        levelId: object.levelId,
        message: `Object "${object.name ?? object.def}" (${object.id}) does not fit inside room "${room.name}".`,
      });
    }

    const dims = dimensionsFor(object);
    if (!room.openToSky && object.position[1] + dims.h > room.ceilingHeight + 0.15) {
      issues.push({
        code: "OBJECT_EXCEEDS_CEILING",
        severity: "error",
        entityId: object.id,
        levelId: object.levelId,
        message: `Object "${object.name ?? object.def}" (${object.id}) exceeds ceiling height of room "${room.name}".`,
      });
    }
  }

  return issues;
}

/** Run all scene validation checks and return a structured report. */
export function validateScene(doc: SceneDocument): ValidationReport {
  const issues: ValidationIssue[] = [
    ...validateWallClosure(doc),
    ...validateOpeningsOnWalls(doc),
    ...validateObjectsInRooms(doc),
  ];
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");
  return {
    ok: errors.length === 0,
    issues,
    errors,
    warnings,
  };
}
