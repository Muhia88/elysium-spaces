import { z } from "zod";
import { Vec2, Vec3, Shape } from "@/lib/schema/geom";
import { Site, MaterialSpec } from "@/lib/schema/site";
import { shapeArea } from "@/lib/geo/polygon";

/** One place to import the whole document vocabulary from. */
export * from "@/lib/schema/geom";
export * from "@/lib/schema/site";

/**
 * SceneDocument — the single serializable format the whole platform reads and
 * writes: the tour viewer, the studio, the AI copilot, share links, GLB export
 * and thumbnails are all consumers of this one document.
 *
 * Units are METRES, Y-up, ground plane at y = 0. Plan geometry lives in XZ.
 */

export const RoomKind = z.enum([
  "living",
  "dining",
  "kitchen",
  "bed",
  "bath",
  "dress",
  "study",
  "hall",
  "stair",
  "utility",
  "laundry",
  "garage",
  "media",
  "gym",
  "wine",
  "staff",
  "terrace",
  "balcony",
  "porch",
  "pool-deck",
  "garden",
  "atrium",
  "storage",
  "other",
]);
export type RoomKind = z.infer<typeof RoomKind>;

/** Rooms a guest would call a "room" — used for bed/bath counts and labels. */
export const LIVING_KINDS: RoomKind[] = ["living", "dining", "kitchen", "study", "media", "gym", "wine"];
export const BED_KINDS: RoomKind[] = ["bed"];
export const BATH_KINDS: RoomKind[] = ["bath", "dress"];
export const WET_KINDS: RoomKind[] = ["bath", "kitchen", "laundry", "utility", "pool-deck"];
export const OUTSIDE_KINDS: RoomKind[] = ["terrace", "balcony", "porch", "pool-deck", "garden", "garage", "storage"];

export const Room = z.object({
  id: z.string(),
  name: z.string(),
  kind: RoomKind.default("other"),
  shape: Shape,
  floorMaterial: z.string(),
  wallMaterial: z.string(),
  ceilingMaterial: z.string().default("plaster.white"),
  ceilingHeight: z.number().positive().default(3),
  wallThickness: z.number().positive().default(0.18),
  /** Interior (party) wall rather than envelope — cheaper trim, no facade reveal. */
  interior: z.boolean().default(false),
  /** Open to sky — terrace/balcony rooms omit the ceiling slab. */
  openToSky: z.boolean().default(false),
});
export type Room = z.infer<typeof Room>;

/**
 * Explicit standalone or partition wall segment.
 * Room outlines continue to generate perimeter walls automatically; `Wall`
 * records allow authoring free-standing walls, dividers, and closed wall loops.
 */
export const Wall = z.object({
  id: z.string(),
  levelId: z.string().default("l00"),
  roomId: z.string().optional(),
  start: Vec2,
  end: Vec2,
  thickness: z.number().positive().default(0.18),
  height: z.number().positive().default(3),
  material: z.string().default("plaster.white"),
  interior: z.boolean().default(false),
  /** Optional loop identifier used by closure validators for chained walls. */
  loopId: z.string().optional(),
});
export type Wall = z.infer<typeof Wall>;

export const OpeningKind = z.enum([
  "door",
  "double",
  "slider",
  "bifold",
  "window",
  "corner-window",
  "clerestory",
  "skylight",
  "arch",
  "glazing",
  "garage-door",
]);
export type OpeningKind = z.infer<typeof OpeningKind>;

/**
 * Openings are authored geometrically (or optionally anchored to a `wallId`):
 * give a world position and an outward normal and the compiler finds + splits
 * the wall underneath.
 */
export const Opening = z.object({
  id: z.string(),
  kind: OpeningKind,
  position: Vec3,
  normal: Vec2,
  width: z.number().positive(),
  height: z.number().positive(),
  /** Height of the threshold above the level's floor. */
  sill: z.number().min(0).default(0),
  frameMaterial: z.string().default("metal.anodised"),
  glassMaterial: z.string().default("glass.clear"),
  /** Mullion spacing for large glazing; 0 = none. */
  mullionEvery: z.number().min(0).default(0),
  levelId: z.string(),
  roomId: z.string().optional(),
  /** Optional explicit wall id when attached to an authored Wall segment. */
  wallId: z.string().optional(),
  /** Which side gets the reveal/trim — the room the opening was authored from. */
  fromRoomId: z.string().optional(),
});
export type Opening = z.infer<typeof Opening>;

export const RoofSpec = z.object({
  kind: z.enum(["none", "flat", "parapet", "gable", "hip", "mono", "butterfly", "parasol"]),
  pitch: z.number().min(0).max(55).default(4),
  overhang: z.number().min(0).default(0.6),
  material: z.string().default("concrete.grey"),
  /** Flat/parapet roofs still get a slab at this height above the tallest room. */
  ridgeLift: z.number().min(0).default(0),
});
export type RoofSpec = z.infer<typeof RoofSpec>;

export const Level = z.object({
  id: z.string(),
  name: z.string(),
  elevation: z.number().default(0),
  slabMaterial: z.string().default("stone.limestone"),
  ceilingMaterial: z.string().default("plaster.white"),
  rooms: z.array(Room).default([]),
  roof: RoofSpec.default({ kind: "parapet", pitch: 4, overhang: 0.6, material: "concrete.grey", ridgeLift: 0 }),
});
export type Level = z.infer<typeof Level>;

/** Alias matching domain terminology ("floors" / storeys). */
export const Floor = Level;
export type Floor = Level;

/* ------------------------------------------------------------------ *
 * Objects — everything that is placed rather than built
 * ------------------------------------------------------------------ */

export const ObjectKind = z.enum([
  "furniture",
  "lighting",
  "art",
  "plant",
  "appliance",
  "fixture",
  "textile",
  "exterior",
  "railing",
  "stair",
]);
export type ObjectKind = z.infer<typeof ObjectKind>;

export const ShopListing = z.object({
  sku: z.string(),
  title: z.string(),
  price: z.number().nonnegative(),
  currency: z.string().default("USD"),
  vendor: z.string().default("Elysium Studio"),
  lead: z.string().default("in stock"),
});
export type ShopListing = z.infer<typeof ShopListing>;

export const SceneObject = z.object({
  id: z.string(),
  /** Catalog definition id — the procedural generator + default dimensions. */
  def: z.string(),
  /** Optional imported GLB (overrides the procedural generator). */
  glb: z.string().optional(),
  name: z.string().optional(),
  kind: ObjectKind.default("furniture"),
  position: Vec3,
  /** Yaw in radians. */
  rotation: z.number().default(0),
  /** Parametric size override [width, height, depth] in metres. */
  size: z.tuple([z.number(), z.number(), z.number()]).optional(),
  colorway: z.string().optional(),
  /** Slot name -> material id. Slots come from the catalog definition. */
  materials: z.record(z.string(), z.string()).default({}),
  levelId: z.string().default("l00"),
  roomId: z.string().optional(),
  locked: z.boolean().default(false),
  hidden: z.boolean().default(false),
  /** Present when the piece is purchasable in "shop the look". */
  listing: ShopListing.optional(),
});
export type SceneObject = z.infer<typeof SceneObject>;

/* ------------------------------------------------------------------ *
 * Lighting, lighting sets, camera nodes, style, variants, media
 * ------------------------------------------------------------------ */

export const TimeOfDay = z.enum(["dawn", "morning", "noon", "afternoon", "golden", "dusk", "blue", "night"]);
export type TimeOfDay = z.infer<typeof TimeOfDay>;

export const Lighting = z.object({
  time: TimeOfDay.default("golden"),
  exposure: z.number().min(0.2).max(2).default(1),
  /** 0 = daylight only, 1 = fixtures only. Drives the interior light rig. */
  interiorMix: z.number().min(0).max(1).default(0.55),
  accent: z.boolean().default(true),
  shadows: z.boolean().default(true),
  bloom: z.number().min(0).max(1).default(0.32),
  fog: z.number().min(0).max(1).default(0.18),
  env: z.enum(["studio", "city", "garden", "desert", "coast", "forest"]).default("garden"),
});
export type Lighting = z.infer<typeof Lighting>;

export const LightingSet = z.object({
  id: z.string(),
  label: z.string(),
  lighting: Lighting,
  siteLighting: z
    .object({
      facadeUp: z.boolean().optional(),
      path: z.boolean().optional(),
      poolGlow: z.boolean().optional(),
      accentWash: z.boolean().optional(),
    })
    .optional(),
});
export type LightingSet = z.infer<typeof LightingSet>;

export const StopKind = z.enum(["exterior", "aerial", "walk", "orbit", "detail", "panorama"]);
export type StopKind = z.infer<typeof StopKind>;

export const CameraStop = z.object({
  id: z.string(),
  label: z.string(),
  position: Vec3,
  look: Vec3,
  kind: StopKind.default("walk"),
  levelId: z.string().default("l00"),
  roomId: z.string().optional(),
  /** Set for uploaded 360s stitched into the same tour as the 3D stops. */
  mediaId: z.string().optional(),
  dwell: z.number().positive().default(6),
  /** Optional graph link to the next camera node in a curated walkthrough. */
  nextId: z.string().optional(),
  transition: z.enum(["glide", "cut"]).optional(),
});
export type CameraStop = z.infer<typeof CameraStop>;

export const CameraNode = CameraStop;
export type CameraNode = CameraStop;

export const Camera = z.object({
  stops: z.array(CameraStop).default([]),
  start: z.string().default(""),
  fov: z.number().min(24).max(90).default(52),
  autoplay: z.boolean().default(true),
  eyeHeight: z.number().positive().default(1.62),
});
export type Camera = z.infer<typeof Camera>;

export const Style = z.object({
  preset: z.string().default("quiet-luxury"),
  palette: z.string().default("ivory-graphite"),
  accent: z.string().default("brass"),
  mood: z.string().default("warm"),
});
export type Style = z.infer<typeof Style>;

export const Variant = z.object({
  id: z.string(),
  label: z.string(),
  blurb: z.string().optional(),
  style: Style,
  lightingSetId: z.string().optional(),
  roomMaterials: z
    .record(
      z.string(),
      z.object({
        floor: z.string().optional(),
        wall: z.string().optional(),
        ceiling: z.string().optional(),
      })
    )
    .optional(),
  objectMaterials: z.record(z.string(), z.record(z.string(), z.string())).optional(),
  siteMaterials: z
    .object({
      ground: z.string().optional(),
      facade: z.string().optional(),
      trim: z.string().optional(),
      glazing: z.string().optional(),
      soffit: z.string().optional(),
      accent: z.string().optional(),
      coping: z.string().optional(),
      deck: z.string().optional(),
      water: z.string().optional(),
      terrace: z.string().optional(),
    })
    .optional(),
  materialOverrides: z.array(MaterialSpec).optional(),
});
export type Variant = z.infer<typeof Variant>;

export const MediaAsset = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["panorama", "photo", "glb", "material", "pdf", "cover"]),
  mime: z.string().default("application/octet-stream"),
  size: z.number().nonnegative().default(0),
  createdAt: z.number().default(0),
  /** idb-keyval keys for the blob + a downscaled preview. */
  blobKey: z.string(),
  thumbKey: z.string().optional(),
  meta: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
});
export type MediaAsset = z.infer<typeof MediaAsset>;

export const SceneMetadata = z.object({
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  unitSystem: z.literal("metric").default("metric"),
  source: z.enum(["studio", "reconstruct", "import"]).default("studio"),
  author: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
});
export type SceneMetadata = z.infer<typeof SceneMetadata>;

/* ------------------------------------------------------------------ *
 * Parametric architecture — stairs, joinery, rails, arches.
 * Architecture rather than furniture: these resize with their room.
 * ------------------------------------------------------------------ */

export const FeatureKind = z.enum([
  "stair-straight",
  "stair-u",
  "stair-spiral",
  "stair-floating",
  "island",
  "peninsula",
  "counter-run",
  "tall-units",
  "upper-units",
  "wardrobe-run",
  "vanity-single",
  "vanity-double",
  "bathtub-freestanding",
  "shower-wet",
  "wc-suite",
  "fireplace",
  "media-wall",
  "bookwall",
  "bar-counter",
  "column",
  "arch",
  "screen-slatted",
  "partition-glass",
  "rail-balustrade",
  "mezzanine",
  "skylight-trough",
  "planter-long",
  "podium",
]);
export type FeatureKind = z.infer<typeof FeatureKind>;

export const Feature = z.object({
  id: z.string(),
  kind: FeatureKind,
  levelId: z.string().default("l00"),
  roomId: z.string().optional(),
  position: Vec3.default([0, 0, 0]),
  /** Yaw in radians. */
  rotation: z.number().default(0),
  /** Run along local X, depth along local Z, height — metres. */
  w: z.number().positive().default(2),
  d: z.number().positive().default(0.7),
  h: z.number().positive().default(0.9),
  materials: z.record(z.string(), z.string()).default({}),
  /** Kind-specific extras: tread count, slat pitch, baluster pitch… */
  params: z.record(z.string(), z.number()).default({}),
});
export type Feature = z.infer<typeof Feature>;

/* ------------------------------------------------------------------ *
 * The document
 * ------------------------------------------------------------------ */

const siteDefaults: Site = Site.parse({});
const styleDefaults: Style = Style.parse({});
const lightingDefaults: Lighting = Lighting.parse({});
const cameraDefaults: Camera = Camera.parse({});
const metadataDefaults: SceneMetadata = SceneMetadata.parse({});

export const SceneDocument = z.object({
  version: z.literal(1).default(1),
  id: z.string(),
  workspaceId: z.string().default("ws_personal"),
  name: z.string(),
  slug: z.string().optional(),
  listingId: z.string().optional(),
  createdAt: z.number().default(0),
  updatedAt: z.number().default(0),
  /** Deterministic seed for scatter/jitter so two compiles are identical. */
  seed: z.number().default(11),
  metadata: SceneMetadata.default(metadataDefaults),
  style: Style.default(styleDefaults),
  site: Site.default(siteDefaults),
  levels: z.array(Level).default([]),
  walls: z.array(Wall).default([]),
  openings: z.array(Opening).default([]),
  features: z.array(Feature).default([]),
  objects: z.array(SceneObject).default([]),
  materials: z.array(MaterialSpec).default([]),
  lighting: Lighting.default(lightingDefaults),
  lightingSets: z.array(LightingSet).default([]),
  activeLightingSetId: z.string().optional(),
  variants: z.array(Variant).default([]),
  activeVariantId: z.string().optional(),
  camera: Camera.default(cameraDefaults),
  media: z.array(MediaAsset).default([]),
  tags: z.array(z.string()).default([]),
});
export type SceneDocument = z.infer<typeof SceneDocument>;

/** Parse untrusted JSON (localStorage, share link, AI output, file import). */
export function parseScene(raw: unknown): SceneDocument {
  return SceneDocument.parse(raw);
}

/* ------------------------------------------------------------------ *
 * Read-only accessors shared by compiler, studio and listing pages
 * ------------------------------------------------------------------ */

export function levelById(doc: SceneDocument, id: string): Level | undefined {
  return doc.levels.find((l) => l.id === id);
}

export function allRooms(doc: SceneDocument): { level: Level; room: Room }[] {
  return doc.levels.flatMap((level) => level.rooms.map((room) => ({ level, room })));
}

export function roomById(doc: SceneDocument, id: string | undefined) {
  if (!id) return undefined;
  for (const level of doc.levels) {
    const room = level.rooms.find((r) => r.id === id);
    if (room) return { level, room };
  }
  return undefined;
}

/** Material lookup: document overrides win, then the built-in library. */
export function materialOf(doc: SceneDocument, id: string | undefined): MaterialSpec | undefined {
  if (!id) return undefined;
  return doc.materials.find((m) => m.id === id);
}

/** Rooms that read as living space (excludes terraces, garage, plant rooms). */
export function interiorRooms(doc: SceneDocument) {
  return allRooms(doc).filter(({ room }) => !OUTSIDE_KINDS.includes(room.kind));
}

export function floorArea(doc: SceneDocument): number {
  return interiorRooms(doc).reduce((sum, { room }) => sum + shapeArea(room.shape), 0);
}

export function grossArea(doc: SceneDocument): number {
  return allRooms(doc).reduce((sum, { room }) => sum + shapeArea(room.shape), 0);
}

export function bedCount(doc: SceneDocument): number {
  return allRooms(doc).filter(({ room }) => BED_KINDS.includes(room.kind)).length;
}

export function bathCount(doc: SceneDocument): number {
  const baths = allRooms(doc).filter(({ room }) => BATH_KINDS.includes(room.kind));
  const ensuites = baths.filter(({ room }) => /ens|ensuite|private/i.test(room.name)).length;
  const powder = baths.filter(({ room }) => /powder|guest|wc/i.test(room.name)).length;
  return baths.length - Math.min(powder, baths.length) + ensuites * 0 + (powder > 0 ? 0.5 : 0);
}

export function roomCount(doc: SceneDocument): number {
  return interiorRooms(doc).length;
}
