import { z } from "zod";
import {
  Camera,
  CameraStop,
  Feature,
  Level,
  Lighting,
  MaterialSpec,
  MediaAsset,
  Opening,
  Planting,
  Room,
  SceneDocument,
  SceneObject,
  Site,
  Style,
} from "@/lib/schema/scene";
import { uid } from "./id";

/**
 * The typed command layer.
 *
 * Every mutation of a SceneDocument — studio drags, palette swaps, AI copilot
 * edits, imported share links — is expressed as one plain JSON object and run
 * through `applyCommand`. Nothing else is allowed to write to a document.
 *
 * Commands are serialisable, so the same union is used as:
 *   • the store's dispatch signature,
 *   • the schema the copilot is asked to emit,
 *   • the unit of undo/redo history.
 *
 * `applyCommand` never throws: it returns a discriminated result so a bad AI
 * response or a stale UI gesture degrades to a message instead of a crash.
 */

/* ── Patch schemas ──────────────────────────────────────────────────────────── */

export const StylePatch = z.deepPartial(Style);
export const LightingPatch = z.deepPartial(Lighting);
export const CameraPatch = z.deepPartial(Camera);
export const CameraStopPatch = z.deepPartial(CameraStop);
export const LevelPatch = z.deepPartial(Level);
export const RoomPatch = z.deepPartial(Room);
export const OpeningPatch = z.deepPartial(Opening);
export const FeaturePatch = z.deepPartial(Feature);
export const SceneObjectPatch = z.deepPartial(SceneObject);
export const SitePatch = z.deepPartial(Site);
export const PlantingPatch = z.deepPartial(Planting);

/** Site paths are an anonymous array in the schema; name their element here. */
const SitePath = Site.shape.paths.unwrap().element;
const SitePathPatch = z.deepPartial(SitePath);

/* ── The union ──────────────────────────────────────────────────────────────── */

export const CommandSchema = z.discriminatedUnion("type", [
  // Document
  z.object({ type: z.literal("doc.replace"), doc: SceneDocument }),
  z.object({ type: z.literal("doc.rename"), name: z.string().min(1) }),
  z.object({ type: z.literal("doc.setSlug"), slug: z.string() }),
  z.object({ type: z.literal("doc.style"), patch: StylePatch }),
  z.object({ type: z.literal("doc.lighting"), patch: LightingPatch }),
  z.object({ type: z.literal("doc.seed"), seed: z.number() }),

  // Site
  z.object({ type: z.literal("site.update"), patch: SitePatch }),
  z.object({ type: z.literal("site.path.add"), path: SitePath }),
  z.object({ type: z.literal("site.path.update"), index: z.number().int().min(0), patch: SitePathPatch }),
  z.object({ type: z.literal("site.path.remove"), index: z.number().int().min(0) }),
  z.object({ type: z.literal("site.planting.add"), planting: Planting }),
  z.object({ type: z.literal("site.planting.update"), id: z.string(), patch: PlantingPatch }),
  z.object({ type: z.literal("site.planting.remove"), id: z.string() }),

  // Levels
  z.object({ type: z.literal("level.add"), level: Level }),
  z.object({ type: z.literal("level.update"), id: z.string(), patch: LevelPatch }),
  z.object({ type: z.literal("level.remove"), id: z.string() }),

  // Rooms
  z.object({ type: z.literal("room.add"), levelId: z.string(), room: Room }),
  z.object({ type: z.literal("room.update"), id: z.string(), patch: RoomPatch }),
  z.object({ type: z.literal("room.remove"), id: z.string() }),

  // Openings
  z.object({ type: z.literal("opening.add"), opening: Opening }),
  z.object({ type: z.literal("opening.update"), id: z.string(), patch: OpeningPatch }),
  z.object({ type: z.literal("opening.remove"), id: z.string() }),

  // Features
  z.object({ type: z.literal("feature.add"), feature: Feature }),
  z.object({ type: z.literal("feature.update"), id: z.string(), patch: FeaturePatch }),
  z.object({ type: z.literal("feature.remove"), id: z.string() }),

  // Objects
  z.object({ type: z.literal("object.add"), object: SceneObject }),
  z.object({ type: z.literal("object.update"), id: z.string(), patch: SceneObjectPatch }),
  z.object({ type: z.literal("object.remove"), id: z.string() }),
  z.object({ type: z.literal("object.duplicate"), id: z.string(), newId: z.string().optional() }),
  z.object({ type: z.literal("object.resetSize"), id: z.string() }),

  // Camera
  z.object({ type: z.literal("camera.update"), patch: CameraPatch }),
  z.object({ type: z.literal("camera.stop.add"), stop: CameraStop }),
  z.object({ type: z.literal("camera.stop.update"), id: z.string(), patch: CameraStopPatch }),
  z.object({ type: z.literal("camera.stop.remove"), id: z.string() }),
  z.object({ type: z.literal("camera.setStart"), id: z.string() }),

  // Material overrides
  z.object({ type: z.literal("material.upsert"), material: MaterialSpec }),
  z.object({ type: z.literal("material.remove"), id: z.string() }),

  // Media library
  z.object({ type: z.literal("media.add"), asset: MediaAsset }),
  z.object({ type: z.literal("media.remove"), id: z.string() }),
]);

export type SceneCommand = z.infer<typeof CommandSchema>;

export type CommandResult =
  | { ok: true; doc: SceneDocument; result?: unknown }
  | { ok: false; error: string };

export type ParsedCommand =
  | { ok: true; command: SceneCommand }
  | { ok: false; error: string };

/** Validate untrusted JSON (AI output, share link, file import) into a command. */
export function parseCommand(raw: unknown): ParsedCommand {
  const parsed = CommandSchema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    return { ok: false, error: detail };
  }
  return { ok: true, command: parsed.data };
}

/* ── Lookup helpers ─────────────────────────────────────────────────────────── */

function findLevel(doc: SceneDocument, id: string): Level | undefined {
  return doc.levels.find((level) => level.id === id);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Deep-merge a validated deep-partial patch onto a full value.
 *
 * `z.deepPartial` types every field optional, so the spread is not assignable to
 * the full type even though `parseCommand` has already filled the defaults.
 * This is the one place that cast lives; the result is re-validated by
 * SceneDocument.parse before it leaves `applyCommand`.
 *
 * It must be deep: `site.update` with `{ pool: { coping } }` has to preserve the
 * pool's size, deck and enabled flag rather than replace the whole object.
 * Arrays are values, not containers — a patch to `lot.size` replaces the tuple.
 */
function merge<T>(base: T, patch: unknown): T {
  if (!isPlainObject(patch)) return base;
  if (!isPlainObject(base)) return patch as T;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const current = out[key];
    out[key] = isPlainObject(value) && isPlainObject(current) ? merge(current, value) : value;
  }
  return out as T;
}

function findRoom(doc: SceneDocument, id: string): { level: Level; room: Room } | undefined {
  for (const level of doc.levels) {
    const room = level.rooms.find((r) => r.id === id);
    if (room) return { level, room };
  }
  return undefined;
}

/* ── Reducer ────────────────────────────────────────────────────────────────── */

function reduce(doc: SceneDocument, command: SceneCommand): SceneDocument {
  switch (command.type) {
    case "doc.replace":
      return command.doc;

    case "doc.rename":
      return { ...doc, name: command.name };

    case "doc.setSlug":
      return { ...doc, slug: command.slug };

    case "doc.style":
      return { ...doc, style: merge(doc.style, command.patch) };

    case "doc.lighting":
      return { ...doc, lighting: merge(doc.lighting, command.patch) };

    case "doc.seed":
      return { ...doc, seed: command.seed };

    /* ── Site ── */

    case "site.update":
      return { ...doc, site: merge(doc.site, command.patch) };

    case "site.path.add":
      return { ...doc, site: { ...doc.site, paths: [...doc.site.paths, command.path] } };

    case "site.path.update": {
      if (!doc.site.paths[command.index]) throw new Error(`Site path ${command.index} does not exist.`);
      const paths = doc.site.paths.map((path, i) => (i === command.index ? merge(path, command.patch) : path));
      return { ...doc, site: { ...doc.site, paths } };
    }

    case "site.path.remove": {
      if (!doc.site.paths[command.index]) throw new Error(`Site path ${command.index} does not exist.`);
      return { ...doc, site: { ...doc.site, paths: doc.site.paths.filter((_, i) => i !== command.index) } };
    }

    case "site.planting.add":
      return { ...doc, site: { ...doc.site, planting: [...doc.site.planting, command.planting] } };

    case "site.planting.update": {
      const planting = doc.site.planting.map((p) => (p.id === command.id ? merge(p, command.patch) : p));
      if (!planting.some((p) => p.id === command.id)) throw new Error(`Planting "${command.id}" does not exist.`);
      return { ...doc, site: { ...doc.site, planting } };
    }

    case "site.planting.remove":
      return { ...doc, site: { ...doc.site, planting: doc.site.planting.filter((p) => p.id !== command.id) } };

    /* ── Levels ── */

    case "level.add":
      return { ...doc, levels: [...doc.levels, command.level] };

    case "level.update": {
      if (!findLevel(doc, command.id)) throw new Error(`Level "${command.id}" does not exist.`);
      return { ...doc, levels: doc.levels.map((level) => (level.id === command.id ? merge(level, command.patch) : level)) };
    }

    case "level.remove": {
      if (!findLevel(doc, command.id)) throw new Error(`Level "${command.id}" does not exist.`);
      return {
        ...doc,
        levels: doc.levels.filter((level) => level.id !== command.id),
        openings: doc.openings.filter((opening) => opening.levelId !== command.id),
        features: doc.features.filter((feature) => feature.levelId !== command.id),
        objects: doc.objects.filter((object) => object.levelId !== command.id),
        camera: { ...doc.camera, stops: doc.camera.stops.filter((stop) => stop.levelId !== command.id) },
      };
    }

    /* ── Rooms ── */

    case "room.add": {
      const level = findLevel(doc, command.levelId);
      if (!level) throw new Error(`Level "${command.levelId}" does not exist.`);
      return {
        ...doc,
        levels: doc.levels.map((l) =>
          l.id === command.levelId ? { ...l, rooms: [...l.rooms, command.room] } : l
        ),
      };
    }

    case "room.update": {
      const found = findRoom(doc, command.id);
      if (!found) throw new Error(`Room "${command.id}" does not exist.`);
      return {
        ...doc,
        levels: doc.levels.map((level) =>
          level.id === found.level.id
            ? { ...level, rooms: level.rooms.map((room) => (room.id === command.id ? merge(room, command.patch) : room)) }
            : level
        ),
      };
    }

    case "room.remove": {
      const found = findRoom(doc, command.id);
      if (!found) throw new Error(`Room "${command.id}" does not exist.`);
      return {
        ...doc,
        levels: doc.levels.map((level) =>
          level.id === found.level.id ? { ...level, rooms: level.rooms.filter((room) => room.id !== command.id) } : level
        ),
        openings: doc.openings.filter((opening) => opening.roomId !== command.id),
        features: doc.features.filter((feature) => feature.roomId !== command.id),
        objects: doc.objects.filter((object) => object.roomId !== command.id),
      };
    }

    /* ── Openings ── */

    case "opening.add":
      return { ...doc, openings: [...doc.openings, command.opening] };

    case "opening.update": {
      if (!doc.openings.some((o) => o.id === command.id)) throw new Error(`Opening "${command.id}" does not exist.`);
      return {
        ...doc,
        openings: doc.openings.map((opening) => (opening.id === command.id ? merge(opening, command.patch) : opening)),
      };
    }

    case "opening.remove":
      return { ...doc, openings: doc.openings.filter((opening) => opening.id !== command.id) };

    /* ── Features ── */

    case "feature.add":
      return { ...doc, features: [...doc.features, command.feature] };

    case "feature.update": {
      if (!doc.features.some((f) => f.id === command.id)) throw new Error(`Feature "${command.id}" does not exist.`);
      return {
        ...doc,
        features: doc.features.map((feature) => (feature.id === command.id ? merge(feature, command.patch) : feature)),
      };
    }

    case "feature.remove":
      return { ...doc, features: doc.features.filter((feature) => feature.id !== command.id) };

    /* ── Objects ── */

    case "object.add":
      return { ...doc, objects: [...doc.objects, command.object] };

    case "object.update": {
      if (!doc.objects.some((o) => o.id === command.id)) throw new Error(`Object "${command.id}" does not exist.`);
      return {
        ...doc,
        objects: doc.objects.map((object) => (object.id === command.id ? merge(object, command.patch) : object)),
      };
    }

    case "object.remove":
      return { ...doc, objects: doc.objects.filter((object) => object.id !== command.id) };

    case "object.resetSize": {
      if (!doc.objects.some((object) => object.id === command.id))
        throw new Error(`Object "${command.id}" does not exist.`);
      return {
        ...doc,
        objects: doc.objects.map((object) => {
          if (object.id !== command.id) return object;
          const copy: SceneObject = { ...object };
          delete copy.size;
          return copy;
        }),
      };
    }

    case "object.duplicate": {
      const source = doc.objects.find((object) => object.id === command.id);
      if (!source) throw new Error(`Object "${command.id}" does not exist.`);
      const id = command.newId ?? uid("obj");
      const copy: SceneObject = {
        ...source,
        id,
        name: source.name ? `${source.name} copy` : undefined,
        position: [source.position[0] + 0.5, source.position[1], source.position[2] + 0.5],
      };
      return { ...doc, objects: [...doc.objects, copy] };
    }

    /* ── Camera ── */

    case "camera.update":
      return { ...doc, camera: merge(doc.camera, command.patch) };

    case "camera.stop.add":
      return { ...doc, camera: { ...doc.camera, stops: [...doc.camera.stops, command.stop] } };

    case "camera.stop.update": {
      if (!doc.camera.stops.some((stop) => stop.id === command.id)) throw new Error(`Camera stop "${command.id}" does not exist.`);
      return {
        ...doc,
        camera: {
          ...doc.camera,
          stops: doc.camera.stops.map((stop) => (stop.id === command.id ? merge(stop, command.patch) : stop)),
        },
      };
    }

    case "camera.stop.remove":
      return {
        ...doc,
        camera: {
          ...doc.camera,
          stops: doc.camera.stops.filter((stop) => stop.id !== command.id),
          start: doc.camera.start === command.id ? "" : doc.camera.start,
        },
      };

    case "camera.setStart":
      return { ...doc, camera: { ...doc.camera, start: command.id } };

    /* ── Materials ── */

    case "material.upsert": {
      const exists = doc.materials.some((material) => material.id === command.material.id);
      return {
        ...doc,
        materials: exists
          ? doc.materials.map((material) => (material.id === command.material.id ? command.material : material))
          : [...doc.materials, command.material],
      };
    }

    case "material.remove":
      return { ...doc, materials: doc.materials.filter((material) => material.id !== command.id) };

    /* ── Media ── */

    case "media.add":
      return { ...doc, media: [...doc.media, command.asset] };

    case "media.remove":
      return { ...doc, media: doc.media.filter((asset) => asset.id !== command.id) };
  }
}

/* ── Entry point ────────────────────────────────────────────────────────────── */

/**
 * Apply one command. Pure: the input document is never mutated, and the result
 * is re-validated against the full SceneDocument schema before it is returned.
 */
export function applyCommand(doc: SceneDocument, command: SceneCommand): CommandResult {
  try {
    // A duplicate without an explicit id gets one here, so the caller learns it.
    const effective: SceneCommand =
      command.type === "object.duplicate" && !command.newId ? { ...command, newId: uid("obj") } : command;
    const reduced = reduce(doc, effective);
    const parsed = SceneDocument.parse(reduced);
    const result = effective.type === "object.duplicate" ? { id: effective.newId ?? "" } : undefined;
    return { ok: true, doc: { ...parsed, updatedAt: Date.now() }, result };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Command failed." };
  }
}
