import { z } from "zod";
import {
  CameraStop,
  MediaAsset,
  Room,
  RoomKind,
  SceneDocument,
  StopKind,
  Style,
} from "@/lib/schema/scene";
import { MATERIAL_BY_ID } from "@/lib/materials/library";
import { pointInPoly, shapePoints } from "@/lib/geo/polygon";
import { floorFor, paletteOf, wallFor } from "@/lib/scene/palette";
import { uid } from "@/lib/scene/id";

/**
 * Turning a model's reading of a photograph set into a document.
 *
 * This is an *interpretation* pipeline, not a scan. The model describes rooms
 * as rectangles in metres; the builder turns those into the same document the
 * Studio edits, so everything downstream — the compiler, the tour, undo — works
 * unchanged. It is deliberately conservative: no openings, no furniture and no
 * guesses about doors, because a wrong wall is worse than a missing one.
 *
 * Pure and DOM-free so it can be unit-tested in Node.
 */

const ROOM_KINDS = RoomKind.options;
const STOP_KINDS = StopKind.options;

const RectHint = z.object({
  x: z.number().finite(),
  z: z.number().finite(),
  w: z.number().finite().positive().max(24, "a room wider than 24 m is not a room"),
  d: z.number().finite().positive().max(24, "a room deeper than 24 m is not a room"),
});

const RoomHint = z.object({
  name: z.string().min(1).max(60),
  kind: z.enum(ROOM_KINDS),
  rect: RectHint,
  /** Free-text finish the model read off the photograph. */
  floor: z.string().max(60).optional(),
  wall: z.string().max(60).optional(),
});

const Vec3Hint = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);

const StopHint = z.object({
  label: z.string().min(1).max(40),
  position: Vec3Hint,
  look: Vec3Hint,
  kind: z.enum(STOP_KINDS).default("walk"),
});

export const Reconstruction = z.object({
  name: z.string().min(1).max(80),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
  notes: z.array(z.string().min(1).max(240)).max(10).default([]),
  rooms: z.array(RoomHint).min(1, "the model described no rooms").max(20),
  stops: z.array(StopHint).min(1, "the model described no camera stops").max(12),
});

export type Reconstruction = z.infer<typeof Reconstruction>;
export type ReconstructionResult =
  | { ok: true; result: Reconstruction }
  | { ok: false; error: string };

/** Parse and validate whatever the model sent back. */
export function reconstructionFromModelJson(raw: unknown): ReconstructionResult {
  const parsed = Reconstruction.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`).join("; "),
    };
  }
  return { ok: true, result: parsed.data };
}

/* ── Finish vocabulary ─────────────────────────────────────────────────────── */

/**
 * The model is asked for a finish *word*, not a material id: ids are this
 * codebase's business, and a hallucinated id would render as grey. Unknown
 * words fall back to the palette, so a bad guess still looks intentional.
 */
const FLOOR_WORDS: Record<string, string> = {
  "smoked-oak": "wood.smoked",
  herringbone: "wood.oak.herringbone",
  chevron: "wood.oak.chevron",
  walnut: "wood.walnut",
  oak: "wood.oak.wide",
  ash: "wood.ash",
  teak: "wood.teak.slat",
  ipe: "wood.ipe",
  travertine: "stone.travertine",
  limestone: "stone.limestone",
  marble: "marble.calacatta",
  terrazzo: "terrazzo.terracotta",
  concrete: "concrete.poured",
  carpet: "wool.pile.silver",
  rug: "wool.pile.silver",
  tile: "tile.zellige",
  mosaic: "tile.mosaic.deptun",
  sett: "stone.sett",
  gravel: "gravel.decomposed",
  grass: "grass.meadow",
  deck: "wood.ipe",
  wood: "wood.oak.wide",
  stone: "stone.limestone",
};

const WALL_WORDS: Record<string, string> = {
  terracotta: "plaster.terracotta",
  charcoal: "plaster.charcoal",
  travertine: "stone.travertine",
  limestone: "stone.limestone",
  basalt: "stone.basalt",
  marble: "marble.calacatta",
  concrete: "concrete.grey",
  clay: "clay.plaster",
  zellige: "tile.zellige",
  mosaic: "tile.mosaic.deptun",
  mirror: "mirror.silver",
  walnut: "wood.walnut",
  timber: "timber.slatted",
  warm: "plaster.warm",
  cool: "plaster.cool",
  white: "plaster.white",
  plaster: "plaster.white",
};

function normaliseWord(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/**
 * Match a free-text finish onto a known material. Specific words come first so
 * "smoked oak" resolves to smoked oak rather than plain oak.
 */
export function resolveFinishWord(
  word: string | undefined,
  table: Record<string, string>,
  fallback: string
): string {
  const key = normaliseWord(word ?? "");
  if (!key) return fallback;

  const exact = table[key];
  if (exact && MATERIAL_BY_ID.has(exact)) return exact;

  const partial = Object.keys(table).find((entry) => key.includes(entry));
  if (partial && MATERIAL_BY_ID.has(table[partial])) return table[partial];

  return fallback;
}

/* ── Document builder ──────────────────────────────────────────────────────── */

export type BuildOptions = {
  id?: string;
  /** Photographs to attach to the document and to prepend as photo stops. */
  media?: MediaAsset[];
  /** Default true when `media` is supplied. */
  includePhotoStops?: boolean;
  /** Style preset used for anything the model did not read. */
  palette?: string;
  createdAt?: number;
};

const EYE_HEIGHT = 1.62;
const PLAN_LIMIT = 40;

/** Keep a generated plan inside the lot and away from absurd coordinates. */
function clampToPlan(value: number): number {
  return Math.min(PLAN_LIMIT, Math.max(-PLAN_LIMIT, value));
}

function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return slug || "residence";
}

function roomId(name: string, index: number): string {
  return `r_${slugify(name).replace(/-+$/, "")}_${index}`;
}

function stopId(label: string, index: number): string {
  return `c_${slugify(label).replace(/-+$/, "")}_${index}`;
}

/**
 * Build a complete document from a reconstruction.
 *
 * The result is validated by `SceneDocument.parse` before it is returned, so a
 * bad plan can never reach the store.
 */
export function buildSceneFromReconstruction(
  result: Reconstruction,
  options: BuildOptions = {}
): SceneDocument {
  const palette = paletteOf(options.palette ?? "quiet-luxury");
  const media = options.media ?? [];
  const includePhotoStops = options.includePhotoStops ?? media.length > 0;
  const now = options.createdAt ?? Date.now();

  /* Centre the plan on the origin so it sits inside the default lot. */
  const centroid =
    result.rooms.length === 0
      ? { x: 0, z: 0 }
      : {
          x: result.rooms.reduce((sum, room) => sum + room.rect.x, 0) / result.rooms.length,
          z: result.rooms.reduce((sum, room) => sum + room.rect.z, 0) / result.rooms.length,
        };

  const rooms: Room[] = result.rooms.map((hint, index) => {
    const rect = {
      x: clampToPlan(hint.rect.x - centroid.x),
      z: clampToPlan(hint.rect.z - centroid.z),
      w: Math.min(24, Math.max(0.6, hint.rect.w)),
      d: Math.min(24, Math.max(0.6, hint.rect.d)),
      rot: 0,
    };
    return Room.parse({
      id: roomId(hint.name, index),
      name: hint.name,
      kind: hint.kind,
      shape: { kind: "rect", rect },
      floorMaterial: resolveFinishWord(hint.floor, FLOOR_WORDS, floorFor(palette, hint.kind)),
      wallMaterial: resolveFinishWord(hint.wall, WALL_WORDS, wallFor(palette, hint.kind)),
      ceilingMaterial: palette.slots.ceiling,
      ceilingHeight: 2.8,
      wallThickness: 0.18,
      interior: !["terrace", "balcony", "porch", "pool-deck", "garden", "garage", "storage"].includes(hint.kind),
    });
  });

  const roomAt = (x: number, z: number): Room | undefined =>
    rooms.find((room) => pointInPoly(shapePoints(room.shape), [x, z]));

  const stops: CameraStop[] = [];

  if (includePhotoStops && media.length > 0 && rooms.length > 0) {
    const anchor = rooms[0].shape.kind === "rect" ? rooms[0].shape.rect : { x: 0, z: 0 };
    media.forEach((asset, index) => {
      stops.push(
        CameraStop.parse({
          id: stopId(asset.name, index),
          label: asset.name,
          position: [anchor.x, EYE_HEIGHT, anchor.z],
          look: [anchor.x + 1.5, EYE_HEIGHT * 0.92, anchor.z],
          kind: "panorama",
          levelId: "l00",
          roomId: rooms[0].id,
          mediaId: asset.id,
          dwell: 4,
        })
      );
    });
  }

  result.stops.forEach((hint, index) => {
    const position: [number, number, number] = [
      clampToPlan(hint.position[0] - centroid.x),
      Math.min(2.2, Math.max(0.9, hint.position[1] || EYE_HEIGHT)),
      clampToPlan(hint.position[2] - centroid.z),
    ];
    const look: [number, number, number] = [
      clampToPlan(hint.look[0] - centroid.x),
      Math.min(4, Math.max(0.3, hint.look[1])),
      clampToPlan(hint.look[2] - centroid.z),
    ];
    const degenerate = Math.hypot(look[0] - position[0], look[2] - position[2]) < 0.4;
    if (degenerate) look[0] += 2;

    const room = roomAt(position[0], position[2]);
    stops.push(
      CameraStop.parse({
        id: stopId(hint.label, stops.length + index),
        label: hint.label,
        position,
        look,
        kind: hint.kind,
        levelId: "l00",
        roomId: room?.id,
        dwell: 6,
      })
    );
  });

  const style = Style.parse({ preset: palette.id, palette: palette.id, accent: palette.slots.accent, mood: "warm" });

  return SceneDocument.parse({
    version: 1,
    id: options.id ?? uid("doc"),
    name: result.name,
    slug: slugify(result.name),
    createdAt: now,
    updatedAt: now,
    seed: 11,
    style,
    levels: [
      {
        id: "l00",
        name: "Level 1",
        elevation: 0,
        slabMaterial: palette.slots.floorOutside,
        ceilingMaterial: palette.slots.ceiling,
        roof: { kind: "parapet", pitch: 4, overhang: 0.6, material: palette.slots.roof, ridgeLift: 0 },
        rooms,
      },
    ],
    openings: [],
    features: [],
    objects: [],
    materials: [],
    media,
    camera: { stops, start: stops[0]?.id ?? "", fov: 52, autoplay: false, eyeHeight: EYE_HEIGHT },
  });
}

/* ── Preview summary ───────────────────────────────────────────────────────── */

export type ReconstructionSummary = {
  roomCount: number;
  totalArea: number;
  beds: number;
  baths: number;
  stopCount: number;
};

/** Numbers shown next to the model's reading, before the user commits to it. */
export function summariseReconstruction(result: Reconstruction): ReconstructionSummary {
  const area = result.rooms.reduce((sum, room) => sum + room.rect.w * room.rect.d, 0);
  const count = (kind: string) => result.rooms.filter((room) => room.kind === kind).length;
  return {
    roomCount: result.rooms.length,
    totalArea: Math.round(area * 10) / 10,
    beds: count("bed"),
    baths: result.rooms.filter((room) => room.kind === "bath" || room.kind === "dress").length,
    stopCount: result.stops.length,
  };
}
