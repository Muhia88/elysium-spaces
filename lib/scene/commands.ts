import { z } from "zod";
import {
  Camera,
  CameraStop,
  Feature,
  Level,
  Lighting,
  LightingSet,
  MaterialSpec,
  MediaAsset,
  Opening,
  Planting,
  Room,
  SceneDocument,
  SceneMetadata,
  SceneObject,
  Site,
  Style,
  Variant,
  Wall,
  Vec3,
  levelById,
  roomById,
} from "@/lib/scene/schema";
import { uid } from "./id";
import { PALETTE_BY_ID, floorFor, paletteOverrides, wallFor } from "./palette";

/**
 * The typed command layer.
 *
 * Every mutation of a SceneDocument — studio drags, furniture placement,
 * material swaps, variant switches, AI copilot edits, imported share links —
 * is expressed as one plain JSON object and run through `applyCommand`.
 *
 * `applyCommand` is pure, never throws, validates the resulting document with
 * `SceneDocument.parse`, and returns an exact inverse command (or transaction)
 * for true command-based undo/redo.
 */

/* ── Built-in lighting sets ─────────────────────────────────────────────────── */

export const BUILT_IN_LIGHTING_SETS: LightingSet[] = [
  LightingSet.parse({
    id: "golden-hour",
    label: "Golden hour",
    lighting: { time: "golden", exposure: 1, interiorMix: 0.55, accent: true, shadows: true, bloom: 0.32, fog: 0.18, env: "garden" },
  }),
  LightingSet.parse({
    id: "gallery-dusk",
    label: "Gallery dusk",
    lighting: { time: "dusk", exposure: 0.95, interiorMix: 0.82, accent: true, shadows: true, bloom: 0.38, fog: 0.24, env: "city" },
    siteLighting: { facadeUp: true, path: true, poolGlow: true, accentWash: true },
  }),
  LightingSet.parse({
    id: "morning-light",
    label: "Morning light",
    lighting: { time: "morning", exposure: 1.05, interiorMix: 0.25, accent: true, shadows: true, bloom: 0.22, fog: 0.12, env: "garden" },
  }),
  LightingSet.parse({
    id: "coastal-noon",
    label: "Coastal noon",
    lighting: { time: "noon", exposure: 1.0, interiorMix: 0.15, accent: false, shadows: true, bloom: 0.18, fog: 0.08, env: "coast" },
  }),
  LightingSet.parse({
    id: "night-interior",
    label: "Night interior",
    lighting: { time: "night", exposure: 0.92, interiorMix: 1.0, accent: true, shadows: true, bloom: 0.42, fog: 0.22, env: "studio" },
    siteLighting: { facadeUp: true, path: true, poolGlow: true, accentWash: true },
  }),
];

export const LIGHTING_SET_BY_ID = new Map(BUILT_IN_LIGHTING_SETS.map((set) => [set.id, set] as const));

/* ── Patch & input schemas ──────────────────────────────────────────────────── */

export const StylePatch = z.deepPartial(Style);
export const LightingPatch = z.deepPartial(Lighting);
export const CameraPatch = z.deepPartial(Camera);
export const CameraStopPatch = z.deepPartial(CameraStop);
export const LevelPatch = z.deepPartial(Level);
export const WallPatch = z.deepPartial(Wall);
export const RoomPatch = z.deepPartial(Room);
export const OpeningPatch = z.deepPartial(Opening);
export const FeaturePatch = z.deepPartial(Feature);
export const SceneObjectPatch = z.deepPartial(SceneObject);
export const SitePatch = z.deepPartial(Site);
export const PlantingPatch = z.deepPartial(Planting);
export const MetadataPatch = z.deepPartial(SceneMetadata);

const SitePath = Site.shape.paths.unwrap().element;
const SitePathPatch = z.deepPartial(SitePath);

/** Author-friendly input shapes with optional IDs generated in `applyCommand`. */
export const PlaceObjectInput = SceneObject.omit({ id: true }).extend({ id: z.string().optional() });
export const AddWallInput = Wall.omit({ id: true }).extend({ id: z.string().optional() });
export const AddRoomInput = Room.omit({ id: true }).extend({ id: z.string().optional() });
export const AddOpeningInput = Opening.omit({ id: true }).extend({ id: z.string().optional() });

export const MaterialTargetSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("object"),
    id: z.string(),
    slot: z.string().default("primary"),
    materialId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("room"),
    id: z.string(),
    surface: z.enum(["floor", "wall", "ceiling"]),
    materialId: z.string(),
  }),
  z.object({
    kind: z.literal("wall"),
    id: z.string(),
    materialId: z.string(),
  }),
  z.object({
    kind: z.literal("opening"),
    id: z.string(),
    part: z.enum(["frame", "glass"]),
    materialId: z.string(),
  }),
  z.object({
    kind: z.literal("feature"),
    id: z.string(),
    slot: z.string().default("primary"),
    materialId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("level"),
    id: z.string(),
    surface: z.enum(["slab", "ceiling", "roof"]),
    materialId: z.string(),
  }),
  z.object({
    kind: z.literal("site"),
    surface: z.enum([
      "ground",
      "boundary",
      "gate",
      "driveway",
      "terrace",
      "poolCoping",
      "poolWater",
      "poolDeck",
      "facade",
      "trim",
      "glazing",
      "soffit",
      "accent",
    ]),
    materialId: z.string(),
  }),
]);
export type MaterialTarget = z.infer<typeof MaterialTargetSchema>;

/* ── Leaf commands + transactions ───────────────────────────────────────────── */

export const LeafCommandSchema = z.discriminatedUnion("type", [
  // Document
  z.object({ type: z.literal("doc.replace"), doc: SceneDocument }),
  z.object({ type: z.literal("doc.rename"), name: z.string().min(1) }),
  z.object({ type: z.literal("doc.setSlug"), slug: z.string().optional() }),
  z.object({ type: z.literal("doc.style"), patch: StylePatch }),
  z.object({ type: z.literal("doc.lighting"), patch: LightingPatch }),
  z.object({ type: z.literal("doc.seed"), seed: z.number() }),
  z.object({ type: z.literal("doc.metadata"), patch: MetadataPatch, replace: z.boolean().optional() }),
  z.object({ type: z.literal("doc.setActiveVariant"), variantId: z.string().optional() }),
  z.object({ type: z.literal("doc.setActiveLightingSet"), lightingSetId: z.string().optional() }),

  // High-level domain commands (Roadmap Step B)
  z.object({ type: z.literal("placeObject"), object: PlaceObjectInput, index: z.number().int().min(0).optional() }),
  z.object({
    type: z.literal("moveObject"),
    id: z.string(),
    position: Vec3,
    roomId: z.string().nullable().optional(),
    levelId: z.string().optional(),
  }),
  z.object({ type: z.literal("rotateObject"), id: z.string(), rotation: z.number() }),
  z.object({ type: z.literal("deleteObject"), id: z.string() }),
  z.object({ type: z.literal("setMaterial"), target: MaterialTargetSchema }),
  z.object({ type: z.literal("applyVariant"), variantId: z.string() }),
  z.object({ type: z.literal("addWall"), wall: AddWallInput, index: z.number().int().min(0).optional() }),
  z.object({
    type: z.literal("addRoom"),
    levelId: z.string().default("l00"),
    room: AddRoomInput,
    index: z.number().int().min(0).optional(),
  }),
  z.object({ type: z.literal("addOpening"), opening: AddOpeningInput, index: z.number().int().min(0).optional() }),
  z.object({
    type: z.literal("setLighting"),
    lightingSetId: z.string().optional(),
    patch: LightingPatch.optional(),
  }),

  // Site
  z.object({ type: z.literal("site.update"), patch: SitePatch }),
  z.object({ type: z.literal("site.path.add"), path: SitePath, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("site.path.update"), index: z.number().int().min(0), patch: SitePathPatch }),
  z.object({ type: z.literal("site.path.remove"), index: z.number().int().min(0) }),
  z.object({ type: z.literal("site.planting.add"), planting: Planting, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("site.planting.update"), id: z.string(), patch: PlantingPatch }),
  z.object({ type: z.literal("site.planting.remove"), id: z.string() }),

  // Levels (floors)
  z.object({ type: z.literal("level.add"), level: Level, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("level.update"), id: z.string(), patch: LevelPatch }),
  z.object({ type: z.literal("level.remove"), id: z.string() }),

  // Walls
  z.object({ type: z.literal("wall.add"), wall: Wall, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("wall.update"), id: z.string(), patch: WallPatch, replace: z.boolean().optional() }),
  z.object({ type: z.literal("wall.remove"), id: z.string() }),

  // Rooms
  z.object({ type: z.literal("room.add"), levelId: z.string(), room: Room, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("room.update"), id: z.string(), patch: RoomPatch }),
  z.object({ type: z.literal("room.remove"), id: z.string() }),

  // Openings
  z.object({ type: z.literal("opening.add"), opening: Opening, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("opening.update"), id: z.string(), patch: OpeningPatch, replace: z.boolean().optional() }),
  z.object({ type: z.literal("opening.remove"), id: z.string() }),

  // Features
  z.object({ type: z.literal("feature.add"), feature: Feature, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("feature.update"), id: z.string(), patch: FeaturePatch, replace: z.boolean().optional() }),
  z.object({ type: z.literal("feature.remove"), id: z.string() }),

  // Objects
  z.object({ type: z.literal("object.add"), object: SceneObject, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("object.update"), id: z.string(), patch: SceneObjectPatch }),
  z.object({ type: z.literal("object.replace"), object: SceneObject }),
  z.object({ type: z.literal("object.remove"), id: z.string() }),
  z.object({ type: z.literal("object.duplicate"), id: z.string(), newId: z.string().optional() }),
  z.object({ type: z.literal("object.resetSize"), id: z.string() }),

  // Camera
  z.object({ type: z.literal("camera.update"), patch: CameraPatch }),
  z.object({ type: z.literal("camera.stop.add"), stop: CameraStop, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("camera.stop.update"), id: z.string(), patch: CameraStopPatch, replace: z.boolean().optional() }),
  z.object({ type: z.literal("camera.stop.remove"), id: z.string() }),
  z.object({ type: z.literal("camera.setStart"), id: z.string() }),

  // Material overrides
  z.object({ type: z.literal("material.upsert"), material: MaterialSpec, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("material.remove"), id: z.string() }),

  // Variants & lighting sets
  z.object({ type: z.literal("variant.upsert"), variant: Variant }),
  z.object({ type: z.literal("variant.remove"), id: z.string() }),
  z.object({ type: z.literal("lightingSet.upsert"), lightingSet: LightingSet }),
  z.object({ type: z.literal("lightingSet.remove"), id: z.string() }),

  // Media library
  z.object({ type: z.literal("media.add"), asset: MediaAsset, index: z.number().int().min(0).optional() }),
  z.object({ type: z.literal("media.remove"), id: z.string() }),
]);

export type LeafCommand = z.infer<typeof LeafCommandSchema>;

export const TransactionCommandSchema = z.object({
  type: z.literal("transaction"),
  label: z.string().optional(),
  commands: z.array(LeafCommandSchema),
});
export type TransactionCommand = z.infer<typeof TransactionCommandSchema>;

export const CommandSchema = z.union([LeafCommandSchema, TransactionCommandSchema]);
export type SceneCommand = z.infer<typeof CommandSchema>;

export type CommandResult =
  | { ok: true; doc: SceneDocument; inverse: SceneCommand; result?: unknown }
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

/* ── Helpers ────────────────────────────────────────────────────────────────── */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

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

function insertAt<T>(items: T[], item: T, index?: number): T[] {
  if (index === undefined || index < 0 || index >= items.length) return [...items, item];
  return [...items.slice(0, index), item, ...items.slice(index)];
}

function flattenInverse(inv: SceneCommand): LeafCommand[] {
  return inv.type === "transaction" ? inv.commands : [inv];
}

function resolveVariant(doc: SceneDocument, variantId: string): Variant | undefined {
  const authored = doc.variants.find((v) => v.id === variantId);
  if (authored) return authored;

  const palette = PALETTE_BY_ID.get(variantId);
  if (!palette) return undefined;

  const roomMaterials: Variant["roomMaterials"] = {};
  for (const level of doc.levels) {
    for (const room of level.rooms) {
      roomMaterials[room.id] = {
        floor: floorFor(palette, room.kind),
        wall: wallFor(palette, room.kind),
        ceiling: palette.slots.ceiling,
      };
    }
  }

  return Variant.parse({
    id: palette.id,
    label: palette.label,
    blurb: palette.blurb,
    style: {
      preset: palette.id,
      palette: palette.id,
      accent: doc.style.accent,
      mood: doc.style.mood,
    },
    roomMaterials,
    siteMaterials: {
      ground: palette.slots.ground,
      facade: palette.slots.facade,
      trim: palette.slots.trim,
      glazing: palette.slots.glazing,
      soffit: palette.slots.soffit,
      accent: palette.slots.accent,
      coping: palette.slots.coping,
      deck: palette.slots.deck,
      water: palette.slots.water,
      terrace: palette.slots.floorOutside,
    },
    materialOverrides: paletteOverrides(palette),
  });
}

function resolveLightingSet(doc: SceneDocument, lightingSetId: string): LightingSet | undefined {
  return doc.lightingSets.find((set) => set.id === lightingSetId) ?? LIGHTING_SET_BY_ID.get(lightingSetId);
}

/* ── Leaf reducer (returns next document + exact inverse command) ───────────── */

function applyLeaf(
  doc: SceneDocument,
  command: LeafCommand
): { doc: SceneDocument; inverse: SceneCommand; result?: unknown } {
  switch (command.type) {
    /* ── Document ── */

    case "doc.replace":
      return { doc: command.doc, inverse: { type: "doc.replace", doc } };

    case "doc.rename":
      return { doc: { ...doc, name: command.name }, inverse: { type: "doc.rename", name: doc.name } };

    case "doc.setSlug": {
      const next = { ...doc };
      if (command.slug === undefined) delete next.slug;
      else next.slug = command.slug;
      return { doc: next, inverse: { type: "doc.setSlug", slug: doc.slug } };
    }

    case "doc.style":
      return { doc: { ...doc, style: merge(doc.style, command.patch) }, inverse: { type: "doc.style", patch: doc.style } };

    case "doc.lighting":
      return {
        doc: { ...doc, lighting: merge(doc.lighting, command.patch) },
        inverse: { type: "doc.lighting", patch: doc.lighting },
      };

    case "doc.seed":
      return { doc: { ...doc, seed: command.seed }, inverse: { type: "doc.seed", seed: doc.seed } };

    case "doc.metadata":
      return {
        doc: {
          ...doc,
          metadata: command.replace ? SceneMetadata.parse(command.patch) : merge(doc.metadata, command.patch),
        },
        inverse: { type: "doc.metadata", patch: doc.metadata, replace: true },
      };

    case "doc.setActiveVariant": {
      const next = { ...doc };
      if (command.variantId === undefined) delete next.activeVariantId;
      else next.activeVariantId = command.variantId;
      return { doc: next, inverse: { type: "doc.setActiveVariant", variantId: doc.activeVariantId } };
    }

    case "doc.setActiveLightingSet": {
      const next = { ...doc };
      if (command.lightingSetId === undefined) delete next.activeLightingSetId;
      else next.activeLightingSetId = command.lightingSetId;
      return { doc: next, inverse: { type: "doc.setActiveLightingSet", lightingSetId: doc.activeLightingSetId } };
    }

    /* ── High-level domain commands ── */

    case "placeObject": {
      const id = command.object.id ?? uid("obj");
      if (doc.objects.some((object) => object.id === id)) {
        throw new Error(`Object "${id}" already exists.`);
      }
      const placed = SceneObject.parse({ ...command.object, id });
      return {
        doc: { ...doc, objects: insertAt(doc.objects, placed, command.index) },
        inverse: { type: "deleteObject", id },
        result: { id },
      };
    }

    case "moveObject": {
      const current = doc.objects.find((object) => object.id === command.id);
      if (!current) throw new Error(`Object "${command.id}" does not exist.`);
      if (command.levelId && !levelById(doc, command.levelId)) {
        throw new Error(`Level "${command.levelId}" does not exist.`);
      }
      if (command.roomId && !roomById(doc, command.roomId)) {
        throw new Error(`Room "${command.roomId}" does not exist.`);
      }
      const nextObj: SceneObject = {
        ...current,
        position: [...command.position],
        levelId: command.levelId ?? current.levelId,
      };
      if (command.roomId === null) delete nextObj.roomId;
      else if (command.roomId !== undefined) nextObj.roomId = command.roomId;

      return {
        doc: {
          ...doc,
          objects: doc.objects.map((object) => (object.id === command.id ? nextObj : object)),
        },
        inverse: {
          type: "moveObject",
          id: current.id,
          position: [...current.position],
          levelId: current.levelId,
          roomId: current.roomId ?? null,
        },
      };
    }

    case "rotateObject": {
      const current = doc.objects.find((object) => object.id === command.id);
      if (!current) throw new Error(`Object "${command.id}" does not exist.`);
      return {
        doc: {
          ...doc,
          objects: doc.objects.map((object) =>
            object.id === command.id ? { ...object, rotation: command.rotation } : object
          ),
        },
        inverse: { type: "rotateObject", id: current.id, rotation: current.rotation },
      };
    }

    case "deleteObject": {
      const index = doc.objects.findIndex((object) => object.id === command.id);
      if (index === -1) throw new Error(`Object "${command.id}" does not exist.`);
      const removed = doc.objects[index];
      return {
        doc: { ...doc, objects: doc.objects.filter((object) => object.id !== command.id) },
        inverse: { type: "placeObject", object: removed, index },
      };
    }

    case "setMaterial": {
      const target = command.target;
      switch (target.kind) {
        case "object": {
          const object = doc.objects.find((entry) => entry.id === target.id);
          if (!object) throw new Error(`Object "${target.id}" does not exist.`);
          const previousMaterial = object.materials[target.slot];
          const nextMaterials = { ...object.materials };
          if (target.materialId === undefined) delete nextMaterials[target.slot];
          else nextMaterials[target.slot] = target.materialId;
          return {
            doc: {
              ...doc,
              objects: doc.objects.map((entry) =>
                entry.id === target.id ? { ...entry, materials: nextMaterials } : entry
              ),
            },
            inverse: {
              type: "setMaterial",
              target: {
                kind: "object",
                id: target.id,
                slot: target.slot,
                materialId: previousMaterial,
              },
            },
          };
        }

        case "room": {
          const found = roomById(doc, target.id);
          if (!found) throw new Error(`Room "${target.id}" does not exist.`);
          const field =
            target.surface === "floor"
              ? "floorMaterial"
              : target.surface === "wall"
                ? "wallMaterial"
                : "ceilingMaterial";
          const previousMaterial = found.room[field];
          return {
            doc: {
              ...doc,
              levels: doc.levels.map((level) =>
                level.id === found.level.id
                  ? {
                      ...level,
                      rooms: level.rooms.map((room) =>
                        room.id === target.id ? { ...room, [field]: target.materialId } : room
                      ),
                    }
                  : level
              ),
            },
            inverse: {
              type: "setMaterial",
              target: {
                kind: "room",
                id: target.id,
                surface: target.surface,
                materialId: previousMaterial,
              },
            },
          };
        }

        case "wall": {
          const wall = doc.walls.find((entry) => entry.id === target.id);
          if (!wall) throw new Error(`Wall "${target.id}" does not exist.`);
          return {
            doc: {
              ...doc,
              walls: doc.walls.map((entry) =>
                entry.id === target.id ? { ...entry, material: target.materialId } : entry
              ),
            },
            inverse: {
              type: "setMaterial",
              target: { kind: "wall", id: target.id, materialId: wall.material },
            },
          };
        }

        case "opening": {
          const opening = doc.openings.find((entry) => entry.id === target.id);
          if (!opening) throw new Error(`Opening "${target.id}" does not exist.`);
          const field = target.part === "frame" ? "frameMaterial" : "glassMaterial";
          return {
            doc: {
              ...doc,
              openings: doc.openings.map((entry) =>
                entry.id === target.id ? { ...entry, [field]: target.materialId } : entry
              ),
            },
            inverse: {
              type: "setMaterial",
              target: { kind: "opening", id: target.id, part: target.part, materialId: opening[field] },
            },
          };
        }

        case "feature": {
          const feature = doc.features.find((entry) => entry.id === target.id);
          if (!feature) throw new Error(`Feature "${target.id}" does not exist.`);
          const previousMaterial = feature.materials[target.slot];
          const nextMaterials = { ...feature.materials };
          if (target.materialId === undefined) delete nextMaterials[target.slot];
          else nextMaterials[target.slot] = target.materialId;
          return {
            doc: {
              ...doc,
              features: doc.features.map((entry) =>
                entry.id === target.id ? { ...entry, materials: nextMaterials } : entry
              ),
            },
            inverse: {
              type: "setMaterial",
              target: {
                kind: "feature",
                id: target.id,
                slot: target.slot,
                materialId: previousMaterial,
              },
            },
          };
        }

        case "level": {
          const level = levelById(doc, target.id);
          if (!level) throw new Error(`Level "${target.id}" does not exist.`);
          const prev =
            target.surface === "slab"
              ? level.slabMaterial
              : target.surface === "ceiling"
                ? level.ceilingMaterial
                : level.roof.material;
          return {
            doc: {
              ...doc,
              levels: doc.levels.map((entry) => {
                if (entry.id !== target.id) return entry;
                if (target.surface === "slab") return { ...entry, slabMaterial: target.materialId };
                if (target.surface === "ceiling") return { ...entry, ceilingMaterial: target.materialId };
                return { ...entry, roof: { ...entry.roof, material: target.materialId } };
              }),
            },
            inverse: {
              type: "setMaterial",
              target: { kind: "level", id: target.id, surface: target.surface, materialId: prev },
            },
          };
        }

        case "site": {
          let prev = "";
          let sitePatch: z.infer<typeof SitePatch> = {};
          switch (target.surface) {
            case "ground":
              prev = doc.site.lot.groundMaterial;
              sitePatch = { lot: { groundMaterial: target.materialId } };
              break;
            case "boundary":
              prev = doc.site.boundary.material;
              sitePatch = { boundary: { material: target.materialId } };
              break;
            case "gate":
              prev = doc.site.gate.material;
              sitePatch = { gate: { material: target.materialId } };
              break;
            case "driveway":
              prev = doc.site.driveway.material;
              sitePatch = { driveway: { material: target.materialId } };
              break;
            case "terrace":
              prev = doc.site.terrace.material;
              sitePatch = { terrace: { material: target.materialId } };
              break;
            case "poolCoping":
              prev = doc.site.pool.coping;
              sitePatch = { pool: { coping: target.materialId } };
              break;
            case "poolWater":
              prev = doc.site.pool.water;
              sitePatch = { pool: { water: target.materialId } };
              break;
            case "poolDeck":
              prev = doc.site.pool.deck;
              sitePatch = { pool: { deck: target.materialId } };
              break;
            case "facade":
              prev = doc.site.exterior.facade;
              sitePatch = { exterior: { facade: target.materialId } };
              break;
            case "trim":
              prev = doc.site.exterior.trim;
              sitePatch = { exterior: { trim: target.materialId } };
              break;
            case "glazing":
              prev = doc.site.exterior.glazing;
              sitePatch = { exterior: { glazing: target.materialId } };
              break;
            case "soffit":
              prev = doc.site.exterior.soffit;
              sitePatch = { exterior: { soffit: target.materialId } };
              break;
            case "accent":
              prev = doc.site.exterior.accent;
              sitePatch = { exterior: { accent: target.materialId } };
              break;
          }
          return {
            doc: { ...doc, site: merge(doc.site, sitePatch) },
            inverse: {
              type: "setMaterial",
              target: { kind: "site", surface: target.surface, materialId: prev },
            },
          };
        }
      }
    }

    case "applyVariant": {
      const variant = resolveVariant(doc, command.variantId);
      if (!variant) throw new Error(`Variant "${command.variantId}" does not exist.`);

      const subCommands: LeafCommand[] = [];

      if (variant.roomMaterials) {
        for (const [roomId, finishes] of Object.entries(variant.roomMaterials)) {
          if (!roomById(doc, roomId)) continue;
          const patch: z.infer<typeof RoomPatch> = {};
          if (finishes.floor) patch.floorMaterial = finishes.floor;
          if (finishes.wall) patch.wallMaterial = finishes.wall;
          if (finishes.ceiling) patch.ceilingMaterial = finishes.ceiling;
          if (Object.keys(patch).length > 0) {
            subCommands.push({ type: "room.update", id: roomId, patch });
          }
        }
      }

      if (variant.objectMaterials) {
        for (const [objId, slots] of Object.entries(variant.objectMaterials)) {
          if (!doc.objects.some((o) => o.id === objId)) continue;
          for (const [slot, materialId] of Object.entries(slots)) {
            subCommands.push({
              type: "setMaterial",
              target: { kind: "object", id: objId, slot, materialId },
            });
          }
        }
      }

      if (variant.siteMaterials) {
        const s = variant.siteMaterials;
        const sitePatch: z.infer<typeof SitePatch> = {};
        if (s.ground) sitePatch.lot = { groundMaterial: s.ground };
        if (s.terrace) sitePatch.terrace = { material: s.terrace };
        if (s.coping || s.water || s.deck) {
          sitePatch.pool = {
            ...(s.coping ? { coping: s.coping } : {}),
            ...(s.water ? { water: s.water } : {}),
            ...(s.deck ? { deck: s.deck } : {}),
          };
        }
        if (s.facade || s.trim || s.glazing || s.soffit || s.accent) {
          sitePatch.exterior = {
            ...(s.facade ? { facade: s.facade } : {}),
            ...(s.trim ? { trim: s.trim } : {}),
            ...(s.glazing ? { glazing: s.glazing } : {}),
            ...(s.soffit ? { soffit: s.soffit } : {}),
            ...(s.accent ? { accent: s.accent } : {}),
          };
        }
        if (Object.keys(sitePatch).length > 0) {
          subCommands.push({ type: "site.update", patch: sitePatch });
        }
      }

      if (variant.materialOverrides) {
        for (const material of variant.materialOverrides) {
          subCommands.push({ type: "material.upsert", material });
        }
      }

      if (variant.lightingSetId) {
        subCommands.push({ type: "setLighting", lightingSetId: variant.lightingSetId });
      }

      subCommands.push({ type: "doc.style", patch: variant.style });
      subCommands.push({ type: "doc.setActiveVariant", variantId: variant.id });

      const txResult = applyTransaction(doc, { type: "transaction", label: `Apply variant ${variant.label}`, commands: subCommands });
      return { doc: txResult.doc, inverse: txResult.inverse, result: { variantId: variant.id } };
    }

    case "addWall": {
      const id = command.wall.id ?? uid("wall");
      if (doc.walls.some((w) => w.id === id)) throw new Error(`Wall "${id}" already exists.`);
      const wall = Wall.parse({ ...command.wall, id });
      if (!levelById(doc, wall.levelId)) throw new Error(`Level "${wall.levelId}" does not exist.`);
      const len = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
      if (len < 0.05) throw new Error(`Wall "${id}" must be at least 0.05 m long.`);
      return {
        doc: { ...doc, walls: insertAt(doc.walls, wall, command.index) },
        inverse: { type: "wall.remove", id },
        result: { id },
      };
    }

    case "addRoom": {
      const level = levelById(doc, command.levelId);
      if (!level) throw new Error(`Level "${command.levelId}" does not exist.`);
      const id = command.room.id ?? uid("room");
      if (roomById(doc, id)) throw new Error(`Room "${id}" already exists.`);
      const room = Room.parse({ ...command.room, id });
      return {
        doc: {
          ...doc,
          levels: doc.levels.map((l) =>
            l.id === command.levelId ? { ...l, rooms: insertAt(l.rooms, room, command.index) } : l
          ),
        },
        inverse: { type: "room.remove", id },
        result: { id },
      };
    }

    case "addOpening": {
      const id = command.opening.id ?? uid("opn");
      if (doc.openings.some((o) => o.id === id)) throw new Error(`Opening "${id}" already exists.`);
      const opening = Opening.parse({ ...command.opening, id });
      if (!levelById(doc, opening.levelId)) throw new Error(`Level "${opening.levelId}" does not exist.`);
      return {
        doc: { ...doc, openings: insertAt(doc.openings, opening, command.index) },
        inverse: { type: "opening.remove", id },
        result: { id },
      };
    }

    case "setLighting": {
      if (!command.lightingSetId && !command.patch) {
        throw new Error("setLighting requires either lightingSetId or patch.");
      }

      const subCommands: LeafCommand[] = [];

      if (command.lightingSetId) {
        const set = resolveLightingSet(doc, command.lightingSetId);
        if (!set) throw new Error(`Lighting set "${command.lightingSetId}" does not exist.`);
        subCommands.push({ type: "doc.lighting", patch: set.lighting });
        if (set.siteLighting) {
          subCommands.push({ type: "site.update", patch: { lighting: set.siteLighting } });
        }
        subCommands.push({ type: "doc.setActiveLightingSet", lightingSetId: set.id });
      } else {
        subCommands.push({ type: "doc.setActiveLightingSet", lightingSetId: undefined });
      }

      if (command.patch) {
        subCommands.push({ type: "doc.lighting", patch: command.patch });
      }

      const txResult = applyTransaction(doc, { type: "transaction", label: "Set lighting", commands: subCommands });
      return { doc: txResult.doc, inverse: txResult.inverse };
    }

    /* ── Site ── */

    case "site.update":
      return { doc: { ...doc, site: merge(doc.site, command.patch) }, inverse: { type: "site.update", patch: doc.site } };

    case "site.path.add":
      return {
        doc: { ...doc, site: { ...doc.site, paths: insertAt(doc.site.paths, command.path, command.index) } },
        inverse: {
          type: "site.path.remove",
          index: command.index !== undefined && command.index < doc.site.paths.length ? command.index : doc.site.paths.length,
        },
      };

    case "site.path.update": {
      const current = doc.site.paths[command.index];
      if (!current) throw new Error(`Site path ${command.index} does not exist.`);
      const paths = doc.site.paths.map((path, i) => (i === command.index ? merge(path, command.patch) : path));
      return {
        doc: { ...doc, site: { ...doc.site, paths } },
        inverse: { type: "site.path.update", index: command.index, patch: current },
      };
    }

    case "site.path.remove": {
      const removed = doc.site.paths[command.index];
      if (!removed) throw new Error(`Site path ${command.index} does not exist.`);
      return {
        doc: { ...doc, site: { ...doc.site, paths: doc.site.paths.filter((_, i) => i !== command.index) } },
        inverse: { type: "site.path.add", path: removed, index: command.index },
      };
    }

    case "site.planting.add": {
      if (doc.site.planting.some((p) => p.id === command.planting.id)) {
        throw new Error(`Planting "${command.planting.id}" already exists.`);
      }
      return {
        doc: { ...doc, site: { ...doc.site, planting: insertAt(doc.site.planting, command.planting, command.index) } },
        inverse: { type: "site.planting.remove", id: command.planting.id },
      };
    }

    case "site.planting.update": {
      const current = doc.site.planting.find((p) => p.id === command.id);
      if (!current) throw new Error(`Planting "${command.id}" does not exist.`);
      const planting = doc.site.planting.map((p) => (p.id === command.id ? merge(p, command.patch) : p));
      return {
        doc: { ...doc, site: { ...doc.site, planting } },
        inverse: { type: "site.planting.update", id: command.id, patch: current },
      };
    }

    case "site.planting.remove": {
      const index = doc.site.planting.findIndex((p) => p.id === command.id);
      if (index === -1) throw new Error(`Planting "${command.id}" does not exist.`);
      const removed = doc.site.planting[index];
      return {
        doc: { ...doc, site: { ...doc.site, planting: doc.site.planting.filter((p) => p.id !== command.id) } },
        inverse: { type: "site.planting.add", planting: removed, index },
      };
    }

    /* ── Levels ── */

    case "level.add": {
      if (levelById(doc, command.level.id)) throw new Error(`Level "${command.level.id}" already exists.`);
      return {
        doc: { ...doc, levels: insertAt(doc.levels, command.level, command.index) },
        inverse: { type: "level.remove", id: command.level.id },
      };
    }

    case "level.update": {
      const current = levelById(doc, command.id);
      if (!current) throw new Error(`Level "${command.id}" does not exist.`);
      return {
        doc: { ...doc, levels: doc.levels.map((level) => (level.id === command.id ? merge(level, command.patch) : level)) },
        inverse: { type: "level.update", id: command.id, patch: current },
      };
    }

    case "level.remove": {
      const index = doc.levels.findIndex((level) => level.id === command.id);
      if (index === -1) throw new Error(`Level "${command.id}" does not exist.`);
      const removedLevel = doc.levels[index];
      const removedWalls = doc.walls
        .map((w, idx) => ({ w, idx }))
        .filter((entry) => entry.w.levelId === command.id);
      const removedOpenings = doc.openings
        .map((o, idx) => ({ o, idx }))
        .filter((entry) => entry.o.levelId === command.id);
      const removedFeatures = doc.features
        .map((f, idx) => ({ f, idx }))
        .filter((entry) => entry.f.levelId === command.id);
      const removedObjects = doc.objects
        .map((o, idx) => ({ o, idx }))
        .filter((entry) => entry.o.levelId === command.id);
      const removedStops = doc.camera.stops
        .map((s, idx) => ({ s, idx }))
        .filter((entry) => entry.s.levelId === command.id);
      const startCleared = removedStops.some((entry) => entry.s.id === doc.camera.start);

      const restoreCommands: LeafCommand[] = [
        { type: "level.add", level: removedLevel, index },
        ...removedWalls.map(({ w, idx }): LeafCommand => ({ type: "wall.add", wall: w, index: idx })),
        ...removedOpenings.map(({ o, idx }): LeafCommand => ({ type: "opening.add", opening: o, index: idx })),
        ...removedFeatures.map(({ f, idx }): LeafCommand => ({ type: "feature.add", feature: f, index: idx })),
        ...removedObjects.map(({ o, idx }): LeafCommand => ({ type: "object.add", object: o, index: idx })),
        ...removedStops.map(({ s, idx }): LeafCommand => ({ type: "camera.stop.add", stop: s, index: idx })),
        ...(startCleared ? [{ type: "camera.setStart", id: doc.camera.start } as LeafCommand] : []),
      ];

      return {
        doc: {
          ...doc,
          levels: doc.levels.filter((level) => level.id !== command.id),
          walls: doc.walls.filter((wall) => wall.levelId !== command.id),
          openings: doc.openings.filter((opening) => opening.levelId !== command.id),
          features: doc.features.filter((feature) => feature.levelId !== command.id),
          objects: doc.objects.filter((object) => object.levelId !== command.id),
          camera: {
            ...doc.camera,
            stops: doc.camera.stops.filter((stop) => stop.levelId !== command.id),
            start: startCleared ? "" : doc.camera.start,
          },
        },
        inverse: { type: "transaction", label: `Restore level ${removedLevel.name}`, commands: restoreCommands },
      };
    }

    /* ── Walls ── */

    case "wall.add": {
      if (doc.walls.some((w) => w.id === command.wall.id)) throw new Error(`Wall "${command.wall.id}" already exists.`);
      if (!levelById(doc, command.wall.levelId)) throw new Error(`Level "${command.wall.levelId}" does not exist.`);
      return {
        doc: { ...doc, walls: insertAt(doc.walls, command.wall, command.index) },
        inverse: { type: "wall.remove", id: command.wall.id },
      };
    }

    case "wall.update": {
      const current = doc.walls.find((w) => w.id === command.id);
      if (!current) throw new Error(`Wall "${command.id}" does not exist.`);
      const nextWall = command.replace ? Wall.parse(command.patch) : merge(current, command.patch);
      return {
        doc: { ...doc, walls: doc.walls.map((w) => (w.id === command.id ? nextWall : w)) },
        inverse: { type: "wall.update", id: command.id, patch: current, replace: true },
      };
    }

    case "wall.remove": {
      const index = doc.walls.findIndex((w) => w.id === command.id);
      if (index === -1) throw new Error(`Wall "${command.id}" does not exist.`);
      const removed = doc.walls[index];
      return {
        doc: { ...doc, walls: doc.walls.filter((w) => w.id !== command.id) },
        inverse: { type: "wall.add", wall: removed, index },
      };
    }

    /* ── Rooms ── */

    case "room.add": {
      const level = levelById(doc, command.levelId);
      if (!level) throw new Error(`Level "${command.levelId}" does not exist.`);
      if (roomById(doc, command.room.id)) throw new Error(`Room "${command.room.id}" already exists.`);
      return {
        doc: {
          ...doc,
          levels: doc.levels.map((l) =>
            l.id === command.levelId ? { ...l, rooms: insertAt(l.rooms, command.room, command.index) } : l
          ),
        },
        inverse: { type: "room.remove", id: command.room.id },
      };
    }

    case "room.update": {
      const found = roomById(doc, command.id);
      if (!found) throw new Error(`Room "${command.id}" does not exist.`);
      return {
        doc: {
          ...doc,
          levels: doc.levels.map((level) =>
            level.id === found.level.id
              ? { ...level, rooms: level.rooms.map((room) => (room.id === command.id ? merge(room, command.patch) : room)) }
              : level
          ),
        },
        inverse: { type: "room.update", id: command.id, patch: found.room },
      };
    }

    case "room.remove": {
      const found = roomById(doc, command.id);
      if (!found) throw new Error(`Room "${command.id}" does not exist.`);
      const roomIndex = found.level.rooms.findIndex((r) => r.id === command.id);
      const removedWalls = doc.walls
        .map((w, idx) => ({ w, idx }))
        .filter((entry) => entry.w.roomId === command.id);
      const removedOpenings = doc.openings
        .map((o, idx) => ({ o, idx }))
        .filter((entry) => entry.o.roomId === command.id);
      const removedFeatures = doc.features
        .map((f, idx) => ({ f, idx }))
        .filter((entry) => entry.f.roomId === command.id);
      const removedObjects = doc.objects
        .map((o, idx) => ({ o, idx }))
        .filter((entry) => entry.o.roomId === command.id);

      const restoreCommands: LeafCommand[] = [
        { type: "room.add", levelId: found.level.id, room: found.room, index: roomIndex },
        ...removedWalls.map(({ w, idx }): LeafCommand => ({ type: "wall.add", wall: w, index: idx })),
        ...removedOpenings.map(({ o, idx }): LeafCommand => ({ type: "opening.add", opening: o, index: idx })),
        ...removedFeatures.map(({ f, idx }): LeafCommand => ({ type: "feature.add", feature: f, index: idx })),
        ...removedObjects.map(({ o, idx }): LeafCommand => ({ type: "object.add", object: o, index: idx })),
      ];

      return {
        doc: {
          ...doc,
          levels: doc.levels.map((level) =>
            level.id === found.level.id
              ? { ...level, rooms: level.rooms.filter((room) => room.id !== command.id) }
              : level
          ),
          walls: doc.walls.filter((wall) => wall.roomId !== command.id),
          openings: doc.openings.filter((opening) => opening.roomId !== command.id),
          features: doc.features.filter((feature) => feature.roomId !== command.id),
          objects: doc.objects.filter((object) => object.roomId !== command.id),
        },
        inverse: { type: "transaction", label: `Restore room ${found.room.name}`, commands: restoreCommands },
      };
    }

    /* ── Openings ── */

    case "opening.add": {
      if (doc.openings.some((o) => o.id === command.opening.id)) {
        throw new Error(`Opening "${command.opening.id}" already exists.`);
      }
      return {
        doc: { ...doc, openings: insertAt(doc.openings, command.opening, command.index) },
        inverse: { type: "opening.remove", id: command.opening.id },
      };
    }

    case "opening.update": {
      const current = doc.openings.find((o) => o.id === command.id);
      if (!current) throw new Error(`Opening "${command.id}" does not exist.`);
      const nextOpening = command.replace ? Opening.parse(command.patch) : merge(current, command.patch);
      return {
        doc: {
          ...doc,
          openings: doc.openings.map((opening) => (opening.id === command.id ? nextOpening : opening)),
        },
        inverse: { type: "opening.update", id: command.id, patch: current, replace: true },
      };
    }

    case "opening.remove": {
      const index = doc.openings.findIndex((o) => o.id === command.id);
      if (index === -1) throw new Error(`Opening "${command.id}" does not exist.`);
      const removed = doc.openings[index];
      return {
        doc: { ...doc, openings: doc.openings.filter((opening) => opening.id !== command.id) },
        inverse: { type: "opening.add", opening: removed, index },
      };
    }

    /* ── Features ── */

    case "feature.add": {
      if (doc.features.some((f) => f.id === command.feature.id)) {
        throw new Error(`Feature "${command.feature.id}" already exists.`);
      }
      return {
        doc: { ...doc, features: insertAt(doc.features, command.feature, command.index) },
        inverse: { type: "feature.remove", id: command.feature.id },
      };
    }

    case "feature.update": {
      const current = doc.features.find((f) => f.id === command.id);
      if (!current) throw new Error(`Feature "${command.id}" does not exist.`);
      const nextFeature = command.replace ? Feature.parse(command.patch) : merge(current, command.patch);
      return {
        doc: {
          ...doc,
          features: doc.features.map((feature) => (feature.id === command.id ? nextFeature : feature)),
        },
        inverse: { type: "feature.update", id: command.id, patch: current, replace: true },
      };
    }

    case "feature.remove": {
      const index = doc.features.findIndex((f) => f.id === command.id);
      if (index === -1) throw new Error(`Feature "${command.id}" does not exist.`);
      const removed = doc.features[index];
      return {
        doc: { ...doc, features: doc.features.filter((feature) => feature.id !== command.id) },
        inverse: { type: "feature.add", feature: removed, index },
      };
    }

    /* ── Objects ── */

    case "object.add": {
      if (doc.objects.some((o) => o.id === command.object.id)) {
        throw new Error(`Object "${command.object.id}" already exists.`);
      }
      return {
        doc: { ...doc, objects: insertAt(doc.objects, command.object, command.index) },
        inverse: { type: "object.remove", id: command.object.id },
        result: { id: command.object.id },
      };
    }

    case "object.update": {
      const current = doc.objects.find((o) => o.id === command.id);
      if (!current) throw new Error(`Object "${command.id}" does not exist.`);
      return {
        doc: {
          ...doc,
          objects: doc.objects.map((object) => (object.id === command.id ? merge(object, command.patch) : object)),
        },
        inverse: { type: "object.replace", object: current },
      };
    }

    case "object.replace": {
      const current = doc.objects.find((o) => o.id === command.object.id);
      if (!current) throw new Error(`Object "${command.object.id}" does not exist.`);
      return {
        doc: {
          ...doc,
          objects: doc.objects.map((object) => (object.id === command.object.id ? command.object : object)),
        },
        inverse: { type: "object.replace", object: current },
      };
    }

    case "object.remove": {
      const index = doc.objects.findIndex((o) => o.id === command.id);
      if (index === -1) throw new Error(`Object "${command.id}" does not exist.`);
      const removed = doc.objects[index];
      return {
        doc: { ...doc, objects: doc.objects.filter((object) => object.id !== command.id) },
        inverse: { type: "object.add", object: removed, index },
      };
    }

    case "object.resetSize": {
      const current = doc.objects.find((object) => object.id === command.id);
      if (!current) throw new Error(`Object "${command.id}" does not exist.`);
      return {
        doc: {
          ...doc,
          objects: doc.objects.map((object) => {
            if (object.id !== command.id) return object;
            const copy: SceneObject = { ...object };
            delete copy.size;
            return copy;
          }),
        },
        inverse: current.size
          ? { type: "object.update", id: command.id, patch: { size: current.size } }
          : { type: "object.resetSize", id: command.id },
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
      return {
        doc: { ...doc, objects: [...doc.objects, copy] },
        inverse: { type: "object.remove", id },
        result: { id },
      };
    }

    /* ── Camera ── */

    case "camera.update":
      return {
        doc: { ...doc, camera: merge(doc.camera, command.patch) },
        inverse: { type: "camera.update", patch: doc.camera },
      };

    case "camera.stop.add": {
      if (doc.camera.stops.some((stop) => stop.id === command.stop.id)) {
        throw new Error(`Camera stop "${command.stop.id}" already exists.`);
      }
      return {
        doc: { ...doc, camera: { ...doc.camera, stops: insertAt(doc.camera.stops, command.stop, command.index) } },
        inverse: { type: "camera.stop.remove", id: command.stop.id },
      };
    }

    case "camera.stop.update": {
      const current = doc.camera.stops.find((stop) => stop.id === command.id);
      if (!current) throw new Error(`Camera stop "${command.id}" does not exist.`);
      const nextStop = command.replace ? CameraStop.parse(command.patch) : merge(current, command.patch);
      return {
        doc: {
          ...doc,
          camera: {
            ...doc.camera,
            stops: doc.camera.stops.map((stop) => (stop.id === command.id ? nextStop : stop)),
          },
        },
        inverse: { type: "camera.stop.update", id: command.id, patch: current, replace: true },
      };
    }

    case "camera.stop.remove": {
      const index = doc.camera.stops.findIndex((stop) => stop.id === command.id);
      if (index === -1) throw new Error(`Camera stop "${command.id}" does not exist.`);
      const removed = doc.camera.stops[index];
      const wasStart = doc.camera.start === command.id;
      const addBack: LeafCommand = { type: "camera.stop.add", stop: removed, index };
      return {
        doc: {
          ...doc,
          camera: {
            ...doc.camera,
            stops: doc.camera.stops.filter((stop) => stop.id !== command.id),
            start: wasStart ? "" : doc.camera.start,
          },
        },
        inverse: wasStart
          ? {
              type: "transaction",
              label: "Restore camera stop",
              commands: [addBack, { type: "camera.setStart", id: doc.camera.start }],
            }
          : addBack,
      };
    }

    case "camera.setStart":
      return {
        doc: { ...doc, camera: { ...doc.camera, start: command.id } },
        inverse: { type: "camera.setStart", id: doc.camera.start },
      };

    /* ── Materials ── */

    case "material.upsert": {
      const index = doc.materials.findIndex((material) => material.id === command.material.id);
      const existing = index >= 0 ? doc.materials[index] : undefined;
      return {
        doc: {
          ...doc,
          materials: existing
            ? doc.materials.map((material) => (material.id === command.material.id ? command.material : material))
            : insertAt(doc.materials, command.material, command.index),
        },
        inverse: existing
          ? { type: "material.upsert", material: existing, index }
          : { type: "material.remove", id: command.material.id },
      };
    }

    case "material.remove": {
      const index = doc.materials.findIndex((material) => material.id === command.id);
      if (index === -1) throw new Error(`Material "${command.id}" does not exist.`);
      const removed = doc.materials[index];
      return {
        doc: { ...doc, materials: doc.materials.filter((material) => material.id !== command.id) },
        inverse: { type: "material.upsert", material: removed, index },
      };
    }

    /* ── Variants & lighting sets ── */

    case "variant.upsert": {
      const existing = doc.variants.find((variant) => variant.id === command.variant.id);
      return {
        doc: {
          ...doc,
          variants: existing
            ? doc.variants.map((variant) => (variant.id === command.variant.id ? command.variant : variant))
            : [...doc.variants, command.variant],
        },
        inverse: existing
          ? { type: "variant.upsert", variant: existing }
          : { type: "variant.remove", id: command.variant.id },
      };
    }

    case "variant.remove": {
      const existing = doc.variants.find((variant) => variant.id === command.id);
      if (!existing) throw new Error(`Variant "${command.id}" does not exist.`);
      return {
        doc: { ...doc, variants: doc.variants.filter((variant) => variant.id !== command.id) },
        inverse: { type: "variant.upsert", variant: existing },
      };
    }

    case "lightingSet.upsert": {
      const existing = doc.lightingSets.find((set) => set.id === command.lightingSet.id);
      return {
        doc: {
          ...doc,
          lightingSets: existing
            ? doc.lightingSets.map((set) => (set.id === command.lightingSet.id ? command.lightingSet : set))
            : [...doc.lightingSets, command.lightingSet],
        },
        inverse: existing
          ? { type: "lightingSet.upsert", lightingSet: existing }
          : { type: "lightingSet.remove", id: command.lightingSet.id },
      };
    }

    case "lightingSet.remove": {
      const existing = doc.lightingSets.find((set) => set.id === command.id);
      if (!existing) throw new Error(`Lighting set "${command.id}" does not exist.`);
      return {
        doc: { ...doc, lightingSets: doc.lightingSets.filter((set) => set.id !== command.id) },
        inverse: { type: "lightingSet.upsert", lightingSet: existing },
      };
    }

    /* ── Media ── */

    case "media.add": {
      if (doc.media.some((asset) => asset.id === command.asset.id)) {
        throw new Error(`Media asset "${command.asset.id}" already exists.`);
      }
      return {
        doc: { ...doc, media: insertAt(doc.media, command.asset, command.index) },
        inverse: { type: "media.remove", id: command.asset.id },
      };
    }

    case "media.remove": {
      const index = doc.media.findIndex((asset) => asset.id === command.id);
      if (index === -1) throw new Error(`Media asset "${command.id}" does not exist.`);
      const removed = doc.media[index];
      return {
        doc: { ...doc, media: doc.media.filter((asset) => asset.id !== command.id) },
        inverse: { type: "media.add", asset: removed, index },
      };
    }
  }
}

/* ── Transactions ───────────────────────────────────────────────────────────── */

function applyTransaction(
  doc: SceneDocument,
  tx: TransactionCommand
): { doc: SceneDocument; inverse: TransactionCommand; result?: unknown } {
  let current = doc;
  const inverses: LeafCommand[] = [];
  let lastResult: unknown;

  for (const sub of tx.commands) {
    const step = applyLeaf(current, sub);
    current = step.doc;
    if (step.result !== undefined) lastResult = step.result;
    // Prepend in reverse execution order so undo rolls back tail-to-head.
    const subInverses = flattenInverse(step.inverse);
    inverses.unshift(...subInverses);
  }

  return {
    doc: current,
    inverse: { type: "transaction", label: tx.label, commands: inverses },
    result: lastResult,
  };
}

/* ── Entry point ────────────────────────────────────────────────────────────── */

/**
 * Apply one command (or transaction). Pure: the input document is never mutated,
 * the result is re-validated against `SceneDocument`, and an exact inverse command
 * is returned for single-step undo.
 */
export function applyCommand(doc: SceneDocument, command: SceneCommand): CommandResult {
  try {
    let effective: SceneCommand = command;
    if (command.type === "object.duplicate" && !command.newId) {
      effective = { ...command, newId: uid("obj") };
    } else if (command.type === "placeObject" && !command.object.id) {
      effective = { ...command, object: { ...command.object, id: uid("obj") } };
    } else if (command.type === "addWall" && !command.wall.id) {
      effective = { ...command, wall: { ...command.wall, id: uid("wall") } };
    } else if (command.type === "addRoom" && !command.room.id) {
      effective = { ...command, room: { ...command.room, id: uid("room") } };
    } else if (command.type === "addOpening" && !command.opening.id) {
      effective = { ...command, opening: { ...command.opening, id: uid("opn") } };
    }

    const out =
      effective.type === "transaction"
        ? applyTransaction(doc, effective)
        : applyLeaf(doc, effective);

    const parsed = SceneDocument.parse(out.doc);
    return {
      ok: true,
      doc: { ...parsed, updatedAt: Date.now() },
      inverse: out.inverse,
      result: out.result,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Command failed." };
  }
}
