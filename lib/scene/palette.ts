import type { MaterialSpec, RoomKind, SceneDocument } from "@/lib/schema/scene";
import type { SceneCommand } from "./commands";
import { MATERIAL_BY_ID, resolveMaterial } from "@/lib/materials/library";

/**
 * Style presets.
 *
 * A preset is a *slot table*, not a list of objects: the plan builder asks the
 * preset what a bedroom floor is made of and what the facade wears. Swapping a
 * preset changes the whole character of a building because every surface
 * resolves through these slots — and the AI copilot edits the same table.
 */

export type Slot =
  | "floorLiving"
  | "floorSleep"
  | "floorWet"
  | "floorUtility"
  | "floorOutside"
  | "wall"
  | "wallWet"
  | "ceiling"
  | "joinery"
  | "counter"
  | "fabric"
  | "accentFabric"
  | "timber"
  | "metal"
  | "glazing"
  | "facade"
  | "trim"
  | "soffit"
  | "accent"
  | "roof"
  | "ground"
  | "deck"
  | "coping"
  | "water";

export type Palette = {
  id: string;
  label: string;
  blurb: string;
  /** Words the copilot matches on when someone says "make it japandi". */
  aliases: string[];
  slots: Record<Slot, string>;
  /** Finish nudges layered on top of the built-in library. */
  overrides?: Record<string, Partial<MaterialSpec>>;
};

const BASE: Record<Slot, string> = {
  floorLiving: "wood.oak.wide",
  floorSleep: "wool.pile.silver",
  floorWet: "stone.limestone",
  floorUtility: "concrete.poured",
  floorOutside: "stone.limestone.flamed",
  wall: "plaster.white",
  wallWet: "stone.travertine",
  ceiling: "plaster.white",
  joinery: "cabinet.plaster",
  counter: "stone.counter.honed",
  fabric: "sofa.boucle.stone",
  accentFabric: "fabric.linen.ovat",
  timber: "wood.walnut",
  metal: "metal.anodised",
  glazing: "glass.clear",
  facade: "plaster.warm",
  trim: "timber.slatted",
  soffit: "plaster.white",
  accent: "metal.brass",
  roof: "concrete.grey",
  ground: "grass.meadow",
  deck: "wood.ipe",
  coping: "stone.travertine",
  water: "water.pool",
};

function P(
  id: string,
  label: string,
  blurb: string,
  aliases: string[],
  slots: Partial<Record<Slot, string>>,
  overrides?: Record<string, Partial<MaterialSpec>>
): Palette {
  return { id, label, blurb, aliases, slots: { ...BASE, ...slots }, overrides };
}

export const PALETTES: Palette[] = [
  P("quiet-luxury", "Quiet Luxury", "Warm plaster, pale oak, brushed brass.", ["quiet", "luxury", "elegant", "neutral", "warm"], {
    facade: "plaster.warm",
    trim: "timber.slatted",
    accent: "metal.brass",
  }),
  P("japandi", "Japandi", "Shoji light, ash and clay, nothing spare.", ["japandi", "wabi", "scandi", "minimal", "japanese", "calm"], {
    facade: "plaster.warm",
    floorLiving: "wood.oak.herringbone",
    wall: "clay.plaster",
    fabric: "fabric.boucle.sand",
    accentFabric: "fabric.jute",
    timber: "wood.ash",
    metal: "metal.blackened",
    accent: "metal.blackened",
    ground: "gravel.decomposed",
    counter: "stone.counter.honed",
  }),
  P("modern-noir", "Modern Noir", "Graphite, smoked glass, blackened steel.", ["noir", "dark", "moody", "dramatic", "contemporary", "modern"], {
    facade: "concrete.grey",
    floorLiving: "wood.smoked",
    floorSleep: "fabric.canvas.natural",
    wall: "plaster.charcoal",
    wallWet: "stone.basalt",
    joinery: "cabinet.matt.graphite",
    counter: "marble.green",
    fabric: "leather.black",
    accentFabric: "leather.cognac",
    timber: "wood.smoked",
    metal: "metal.blackened",
    glazing: "glass.smoked",
    accent: "metal.anodised",
    trim: "metal.blackened",
    coping: "stone.basalt",
  }),
  P("coastal", "Coastal Light", "Limewash, teak and travertine near water.", ["coastal", "beach", "mediterranean", "amalfi", "island", "ocean"], {
    facade: "plaster.white",
    floorLiving: "wood.ash",
    floorWet: "stone.travertine",
    fabric: "fabric.linen.ovat",
    accentFabric: "wool.pile.silver",
    timber: "wood.teak.slat",
    metal: "metal.steel",
    accent: "metal.steel",
    trim: "wood.ash",
    ground: "grass.striped",
    deck: "wood.teak.slat",
    coping: "stone.travertine",
  }),
  P("desert-modern", "Desert Modern", "Rammed earth, deep shade, long shadow.", ["desert", "arid", "marrakech", "earth", "rammed", "sahara"], {
    facade: "plaster.terracotta",
    floorLiving: "terrazzo.terracotta",
    wall: "plaster.warm",
    fabric: "fabric.jute",
    accentFabric: "leather.cognac",
    timber: "wood.teak.slat",
    metal: "metal.blackened",
    accent: "metal.brass",
    trim: "plaster.terracotta",
    ground: "gravel.decomposed",
    coping: "stone.limestone",
  }),
  P("neo-classic", "Neo Classic", "Stone, coffered light, honest proportion.", ["classic", "georgian", "manor", "colonial", "traditional", "estate", "farmhouse"], {
    facade: "stone.limestone",
    floorLiving: "wood.oak.herringbone",
    wallWet: "marble.calacatta",
    counter: "marble.calacatta",
    timber: "wood.walnut",
    metal: "metal.brass",
    accent: "metal.brass",
    trim: "stone.limestone",
    roof: "stone.limestone",
    ground: "grass.striped",
    coping: "stone.travertine",
  }),
];

export const PALETTE_BY_ID = new Map(PALETTES.map((p) => [p.id, p] as const));

export function paletteOf(id: string | undefined): Palette {
  return (id ? PALETTE_BY_ID.get(id) : undefined) ?? PALETTES[0];
}

/** Match free text ("something japandi please") onto a preset id. */
export function matchPalette(text: string): string | undefined {
  const t = text.toLowerCase();
  for (const p of PALETTES) {
    if (t.includes(p.id) || p.aliases.some((a) => t.includes(a))) return p.id;
  }
  return undefined;
}

const FLOOR_BY_KIND: Partial<Record<RoomKind, Slot>> = {
  living: "floorLiving",
  dining: "floorLiving",
  kitchen: "floorLiving",
  study: "floorLiving",
  media: "floorSleep",
  wine: "floorLiving",
  gym: "floorUtility",
  atrium: "floorOutside",
  bed: "floorSleep",
  dress: "floorSleep",
  staff: "floorSleep",
  bath: "floorWet",
  hall: "floorLiving",
  stair: "floorLiving",
  utility: "floorUtility",
  laundry: "floorUtility",
  garage: "floorUtility",
  storage: "floorUtility",
  terrace: "floorOutside",
  balcony: "floorOutside",
  porch: "floorOutside",
  "pool-deck": "floorOutside",
  garden: "ground",
};

export function floorFor(p: Palette, kind: RoomKind): string {
  return p.slots[FLOOR_BY_KIND[kind] ?? "floorLiving"];
}

export function wallFor(p: Palette, kind: RoomKind): string {
  return kind === "bath" || kind === "dress" ? p.slots.wallWet : p.slots.wall;
}

/** Material overrides a preset wants applied on top of the library. */
export function paletteOverrides(p: Palette): MaterialSpec[] {
  if (!p.overrides) return [];
  return Object.entries(p.overrides).map(([id, patch]) => ({ ...resolveMaterial(id, patch), id }));
}

/** Studio sanity check: slots that point at finishes the library does not know. */
export function unknownSlots(p: Palette): string[] {
  return (Object.keys(BASE) as Slot[]).filter((s) => !MATERIAL_BY_ID.has(p.slots[s]));
}

/** Slots a copilot or the studio can restyle, with human labels. */
export const RESTYLE_SLOTS: { slot: Slot; label: string }[] = [
  { slot: "floorLiving", label: "Living floors" },
  { slot: "floorSleep", label: "Bedroom floors" },
  { slot: "floorWet", label: "Bath floors" },
  { slot: "wall", label: "Walls" },
  { slot: "ceiling", label: "Ceilings" },
  { slot: "joinery", label: "Joinery" },
  { slot: "counter", label: "Worktops" },
  { slot: "fabric", label: "Upholstery" },
  { slot: "timber", label: "Timber" },
  { slot: "metal", label: "Metal" },
  { slot: "glazing", label: "Glazing" },
  { slot: "facade", label: "Facade" },
  { slot: "trim", label: "Trim" },
  { slot: "accent", label: "Accent metal" },
  { slot: "deck", label: "Decking" },
  { slot: "coping", label: "Pool coping" },
];

/**
 * Translate a preset into the commands that apply it.
 *
 * The preset table is the only place that knows what a "Japandi" room is made
 * of; the studio and the copilot both call this and dispatch the result as one
 * atomic batch, so a palette swap is a single undo step.
 */
export function paletteCommands(doc: SceneDocument, paletteId: string): SceneCommand[] {
  const palette = paletteOf(paletteId);
  const commands: SceneCommand[] = [];

  for (const level of doc.levels) {
    for (const room of level.rooms) {
      commands.push({
        type: "room.update",
        id: room.id,
        patch: {
          floorMaterial: floorFor(palette, room.kind),
          wallMaterial: wallFor(palette, room.kind),
          ceilingMaterial: palette.slots.ceiling,
        },
      });
    }
  }

  commands.push({
    type: "site.update",
    patch: {
      lot: { groundMaterial: palette.slots.ground },
      exterior: {
        facade: palette.slots.facade,
        trim: palette.slots.trim,
        glazing: palette.slots.glazing,
        soffit: palette.slots.soffit,
        accent: palette.slots.accent,
      },
      pool: { coping: palette.slots.coping, water: palette.slots.water, deck: palette.slots.deck },
      terrace: { material: palette.slots.floorOutside },
    },
  });

  for (const material of paletteOverrides(palette)) {
    commands.push({ type: "material.upsert", material });
  }

  commands.push({ type: "doc.style", patch: { preset: palette.id, palette: palette.id } });

  return commands;
}

