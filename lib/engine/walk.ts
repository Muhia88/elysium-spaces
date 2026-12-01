import type { Level, SceneDocument, Vec2, Vec3 } from "@/lib/schema/scene";
import { shapePoints } from "@/lib/geo/polygon";
import { classifyRuns, mergeRuns, placeOpenings, runPieces, runPoint, wallCandidates } from "./walls";

export const WALK_EYE_HEIGHT = 1.6;
export const GLIDE_DURATION_MS = 700;
export const OPENING_GLIDE_DURATION_MS = 2400;
export const CROSSFADE_DURATION_MS = 400;
export const WALK_PLAYER_RADIUS = 0.32;

/**
 * Oriented 2D rectangle in plan space (XZ), representing a solid wall piece
 * or balustrade that blocks pedestrian movement at eye level.
 */
export type WalkCollider = {
  id: string;
  /** World-space centre [x, z]. */
  cx: number;
  cz: number;
  /** Unit tangent along the collider length. */
  ux: number;
  uz: number;
  /** Half-length along (ux, uz) and half-thickness perpendicular to it. */
  halfU: number;
  halfV: number;
};

export type WalkBounds = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

export type HotspotNode = {
  id: string;
  label: string;
  position: Vec3;
  look?: Vec3;
  kind: "stop" | "room";
  stopId?: string;
  roomId?: string;
};

/** Symmetric cubic easing for the 700 ms stop/hotspot glide. */
export function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Fade hotspot floor rings out smoothly as the camera approaches them so they
 * never visually clutter the foreground beneath the viewer's feet.
 */
export function ringProximityOpacity(distanceMeters: number, fadeEnd = 0.85, fadeStart = 2.6): number {
  if (distanceMeters <= fadeEnd) return 0;
  if (distanceMeters >= fadeStart) return 1;
  const t = (distanceMeters - fadeEnd) / (fadeStart - fadeEnd);
  return t * t * (3 - 2 * t);
}

/** Lot boundary clamped slightly inside perimeter wall/edge. */
export function buildWalkBounds(doc: SceneDocument): WalkBounds {
  const [w, d] = doc.site.lot.size;
  const [cx, cz] = doc.site.lot.center;
  const margin = doc.site.boundary.kind === "none" ? 0.5 : Math.min(2.2, doc.site.boundary.inset + 0.45);
  return {
    minX: cx - Math.max(2, w / 2 - margin),
    maxX: cx + Math.max(2, w / 2 - margin),
    minZ: cz - Math.max(2, d / 2 - margin),
    maxZ: cz + Math.max(2, d / 2 - margin),
  };
}

/**
 * Build pedestrian colliders directly from compiled wall runs + openings.
 * Doors and sliders leave open floor-to-head spans so the walker passes right
 * through doorways while stopping cleanly against solid walls and window sills.
 */
export function buildWalkColliders(doc: SceneDocument, levelId?: string): WalkCollider[] {
  const level: Level | undefined =
    (levelId ? doc.levels.find((l) => l.id === levelId) : undefined) ?? doc.levels[0];
  if (!level) return [];

  const outlines = level.rooms.map((room) => shapePoints(room.shape));
  const runs = mergeRuns(wallCandidates(level, doc.walls));
  classifyRuns(runs, outlines);
  placeOpenings(
    runs,
    doc.openings.filter((o) => o.levelId === level.id && o.kind !== "skylight")
  );

  const colliders: WalkCollider[] = [];
  const hipLow = level.elevation + 0.28;
  const headHigh = level.elevation + 1.85;

  for (const run of runs) {
    for (const piece of runPieces(run)) {
      // Only solid segments spanning pedestrian torso height block movement.
      // Door headers (y0 >= 2.0) and open door thresholds pass cleanly.
      if (piece.y1 <= hipLow || piece.y0 >= headHigh) continue;
      const length = piece.u1 - piece.u0;
      if (length < 0.05) continue;
      const mid = runPoint(run, (piece.u0 + piece.u1) / 2, 0);
      colliders.push({
        id: `${run.id}:${Math.round(piece.u0 * 100)}`,
        cx: mid[0],
        cz: mid[1],
        ux: run.ux,
        uz: run.uz,
        halfU: length / 2,
        halfV: Math.max(0.05, run.thickness / 2),
      });
    }
  }

  // Include balustrades / terrace rails / screens on this level so walkers stay safe.
  for (const feature of doc.features) {
    if (feature.levelId !== level.id) continue;
    if (feature.kind !== "rail-balustrade" && feature.kind !== "screen-slatted" && feature.kind !== "partition-glass") {
      continue;
    }
    const ux = Math.cos(-feature.rotation);
    const uz = Math.sin(-feature.rotation);
    colliders.push({
      id: `feat:${feature.id}`,
      cx: feature.position[0],
      cz: feature.position[2],
      ux,
      uz,
      halfU: Math.max(0.1, feature.w / 2),
      halfV: Math.max(0.06, feature.d / 2),
    });
  }

  return colliders;
}

/**
 * Push a circle of `radius` out of all oriented wall colliders with iterative
 * relaxation so sliding diagonally along walls and corners stays smooth.
 */
export function resolveWalkCollision(
  colliders: readonly WalkCollider[],
  bounds: WalkBounds,
  targetXZ: Vec2,
  radius = WALK_PLAYER_RADIUS
): Vec2 {
  let x = Math.min(bounds.maxX, Math.max(bounds.minX, targetXZ[0]));
  let z = Math.min(bounds.maxZ, Math.max(bounds.minZ, targetXZ[1]));

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const dx = x - c.cx;
      const dz = z - c.cz;

      // Local coordinates along tangent (u) and normal (v = -uz, ux)
      const u = dx * c.ux + dz * c.uz;
      const v = dx * -c.uz + dz * c.ux;

      const clampedU = Math.min(c.halfU, Math.max(-c.halfU, u));
      const clampedV = Math.min(c.halfV, Math.max(-c.halfV, v));

      const distU = u - clampedU;
      const distV = v - clampedV;
      const distSq = distU * distU + distV * distV;

      if (distSq >= radius * radius) continue;

      let pushU = 0;
      let pushV = 0;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist;
        pushU = (distU / dist) * overlap;
        pushV = (distV / dist) * overlap;
      } else {
        // Center landed inside the wall rectangle — push out along shallowest face.
        const penU = c.halfU - Math.abs(u);
        const penV = c.halfV - Math.abs(v);
        if (penV <= penU) {
          pushV = (v >= 0 ? 1 : -1) * (penV + radius);
        } else {
          pushU = (u >= 0 ? 1 : -1) * (penU + radius);
        }
      }

      x += pushU * c.ux + pushV * -c.uz;
      z += pushU * c.uz + pushV * c.ux;
    }

    x = Math.min(bounds.maxX, Math.max(bounds.minX, x));
    z = Math.min(bounds.maxZ, Math.max(bounds.minZ, z));
  }

  return [x, z];
}

/**
 * Walkable floor rings derived from the document's walk camera stops (plus
 * room centers for any walkable room without an existing stop nearby).
 */
export function computeHotspotNodes(doc: SceneDocument, levelId?: string): HotspotNode[] {
  const level = (levelId ? doc.levels.find((l) => l.id === levelId) : undefined) ?? doc.levels[0];
  const baseY = level?.elevation ?? 0;
  const nodes: HotspotNode[] = [];

  for (const stop of doc.camera.stops) {
    if (stop.kind === "aerial" || stop.kind === "orbit") continue;
    if (level && stop.levelId !== level.id) continue;
    nodes.push({
      id: `hotspot_${stop.id}`,
      label: stop.label,
      position: [stop.position[0], baseY, stop.position[2]],
      look: stop.look,
      kind: "stop",
      stopId: stop.id,
      roomId: stop.roomId,
    });
  }

  if (level) {
    for (const room of level.rooms) {
      const pts = shapePoints(room.shape);
      if (pts.length < 3) continue;
      let cx = 0;
      let cz = 0;
      for (const p of pts) {
        cx += p[0];
        cz += p[1];
      }
      cx /= pts.length;
      cz /= pts.length;

      const tooClose = nodes.some((n) => Math.hypot(n.position[0] - cx, n.position[2] - cz) < 1.8);
      if (!tooClose) {
        nodes.push({
          id: `hotspot_room_${room.id}`,
          label: room.name,
          position: [cx, baseY, cz],
          kind: "room",
          roomId: room.id,
        });
      }
    }
  }

  return nodes;
}

/** Compute yaw (rad) and pitch (rad) looking from `eye` to `target`. */
export function yawPitchFromLook(eye: Vec3, target: Vec3): { yaw: number; pitch: number } {
  const dx = target[0] - eye[0];
  const dy = target[1] - eye[1];
  const dz = target[2] - eye[2];
  const horiz = Math.max(1e-5, Math.hypot(dx, dz));
  // Standard Three.js FPS camera look convention: forward = (-sin(yaw), 0, -cos(yaw))
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.max(-1.3, Math.min(1.3, Math.atan2(dy, horiz)));
  return { yaw, pitch };
}

/** Resolve the front-door / entry walk stop for opening a tour. */
export function resolveEntryStop(doc: SceneDocument) {
  const stops = doc.camera.stops;
  if (stops.length === 0) return null;
  const preferred = doc.camera.start
    ? stops.find((s) => s.id === doc.camera.start && s.kind !== "aerial")
    : undefined;
  return preferred ?? stops.find((s) => s.kind !== "aerial") ?? stops[0];
}

/** Resolve or synthesize an elevated aerial vantage for the opening 2.4 s glide. */
export function computeOpeningAerialPose(doc: SceneDocument): { position: Vec3; look: Vec3 } {
  const aerial = doc.camera.stops.find((s) => s.kind === "aerial");
  if (aerial) {
    return { position: aerial.position, look: aerial.look };
  }
  const entry = resolveEntryStop(doc);
  if (entry) {
    return {
      position: [entry.position[0] + 14, 14, entry.position[2] + 12],
      look: entry.look,
    };
  }
  return { position: [12, 14, 14], look: [0, 0.8, 0] };
}

