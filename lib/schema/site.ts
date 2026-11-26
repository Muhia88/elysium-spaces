import { z } from "zod";
import { Vec2, Cardinal } from "./geom";

/**
 * Materials are generated procedurally at runtime (canvas → texture maps) so
 * the app ships with zero binary assets and no CDN dependency.
 */

export const MaterialSpec = z.object({
  id: z.string(),
  label: z.string(),
  /** Key into the procedural texture lab; "flat" for a single colour. */
  surface: z.string().default("flat"),
  color: z.string().default("#8a8a8a"),
  accent: z.string().default("#000000"),
  roughness: z.number().min(0).max(1).default(0.6),
  metalness: z.number().min(0).max(1).default(0),
  clearcoat: z.number().min(0).max(1).default(0),
  transmission: z.number().min(0).max(1).default(0),
  ior: z.number().min(1).max(2.4).default(1.45),
  opacity: z.number().min(0).max(1).default(1),
  /** Metres covered by one full texture repeat. */
  scale: z.number().positive().default(2),
  seed: z.number().default(1),
  grain: z.number().min(0).max(1).default(0.5),
  veining: z.number().min(0).max(1).default(0.5),
  weave: z.number().min(0).max(1).default(0.5),
  sheen: z.number().min(0).max(1).default(0),
  emissive: z.string().default("#000000"),
  emissiveIntensity: z.number().min(0).default(0),
  /** Studio grouping label — "Timber", "Stone", "Textile"… */
  group: z.string().default("other"),
});
export type MaterialSpec = z.infer<typeof MaterialSpec>;

export const PlantingKind = z.enum([
  "olive",
  "palm",
  "fig",
  "birch",
  "cypress",
  "agave",
  "hedge",
  "shrub",
  "ornamental-grass",
  "topiary",
]);
export type PlantingKind = z.infer<typeof PlantingKind>;

export const Planting = z.object({
  id: z.string(),
  kind: PlantingKind,
  position: Vec2,
  scale: z.number().positive().default(1),
  rotation: z.number().default(0),
  /** Instanced scatter: number of specimens within `radius` (1 = specimen). */
  scatter: z.number().int().min(1).default(1),
  radius: z.number().min(0).default(0),
  seed: z.number().default(7),
});
export type Planting = z.infer<typeof Planting>;

export const Site = z.object({
  lot: z
    .object({
      size: z.tuple([z.number().positive(), z.number().positive()]).default([44, 40]),
      center: Vec2.default([0, 0]),
      groundMaterial: z.string().default("grass.meadow"),
      /** 0 = dead flat, 1 = pronounced fall across the lot. */
      relief: z.number().min(0).max(1).default(0.12),
      aspect: z.number().default(14),
    })
    .default({ size: [44, 40], center: [0, 0], groundMaterial: "grass.meadow", relief: 0.12, aspect: 14 }),
  boundary: z
    .object({
      kind: z.enum(["none", "wall", "hedge", "rail", "ghost"]),
      height: z.number().positive().default(2.4),
      material: z.string().default("stone.travertine"),
      inset: z.number().min(0).default(0.5),
    })
    .default({ kind: "wall", height: 2.4, material: "stone.travertine", inset: 0.5 }),
  gate: z
    .object({
      width: z.number().positive().default(5.4),
      edge: Cardinal.default("south"),
      offset: z.number().default(0),
      material: z.string().default("metal.anodised"),
      pillars: z.boolean().default(true),
    })
    .default({ width: 5.4, edge: "south", offset: 0, material: "metal.anodised", pillars: true }),
  driveway: z
    .object({
      enabled: z.boolean().default(true),
      width: z.number().positive().default(6.4),
      length: z.number().positive().default(15),
      material: z.string().default("stone.sett"),
      edge: Cardinal.default("south"),
    })
    .default({ enabled: true, width: 6.4, length: 15, material: "stone.sett", edge: "south" }),
  paths: z
    .array(
      z.object({
        from: Vec2,
        to: Vec2,
        width: z.number().positive().default(1.5),
        material: z.string().default("stone.limestone"),
        slabs: z.number().int().min(2).default(12),
      })
    )
    .default([]),
  pool: z
    .object({
      enabled: z.boolean().default(false),
      center: Vec2.default([0, 11]),
      size: z.tuple([z.number().positive(), z.number().positive()]).default([12, 4.2]),
      depth: z.number().positive().default(1.5),
      coping: z.string().default("stone.travertine"),
      water: z.string().default("water.pool"),
      deck: z.string().default("wood.ipe"),
      spa: z.boolean().default(false),
    })
    .default({
      enabled: false,
      center: [0, 11],
      size: [12, 4.2],
      depth: 1.5,
      coping: "stone.travertine",
      water: "water.pool",
      deck: "wood.ipe",
      spa: false,
    }),
  terrace: z
    .object({
      enabled: z.boolean().default(true),
      width: z.number().positive().default(16),
      depth: z.number().positive().default(7),
      material: z.string().default("stone.limestone"),
      edge: Cardinal.default("north"),
      gap: z.number().min(0).default(0.8),
      pergola: z.boolean().default(false),
      steps: z.boolean().default(true),
      planters: z.boolean().default(true),
    })
    .default({
      enabled: true,
      width: 16,
      depth: 7,
      material: "stone.limestone",
      edge: "north",
      gap: 0.8,
      pergola: false,
      steps: true,
      planters: true,
    }),
  planting: z.array(Planting).default([]),
  exterior: z
    .object({
      facade: z.string().default("plaster.warm"),
      trim: z.string().default("timber.slatted"),
      glazing: z.string().default("glass.clear"),
      soffit: z.string().default("plaster.white"),
      accent: z.string().default("metal.brass"),
      bands: z.boolean().default(true),
      reveal: z.number().min(0).max(0.6).default(0.22),
    })
    .default({
      facade: "plaster.warm",
      trim: "timber.slatted",
      glazing: "glass.clear",
      soffit: "plaster.white",
      accent: "metal.brass",
      bands: true,
      reveal: 0.22,
    }),
  lighting: z
    .object({
      facadeUp: z.boolean().default(true),
      path: z.boolean().default(true),
      poolGlow: z.boolean().default(true),
      accentWash: z.boolean().default(true),
    })
    .default({ facadeUp: true, path: true, poolGlow: true, accentWash: true }),
});
export type Site = z.infer<typeof Site>;