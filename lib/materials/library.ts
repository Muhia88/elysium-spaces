import type { MaterialSpec } from "@/lib/schema/site";

/**
 * The built-in material library. Documents only persist the material ids they
 * override, so saved scenes stay small and a palette swap is one edit.
 */

const M = (spec: Partial<MaterialSpec> & { id: string; label: string; surface: string }): MaterialSpec => ({
  color: "#9a9a9a",
  accent: "#2a2a2a",
  roughness: 0.6,
  metalness: 0,
  clearcoat: 0,
  transmission: 0,
  ior: 1.45,
  opacity: 1,
  scale: 2,
  seed: 3,
  grain: 0.5,
  veining: 0.5,
  weave: 0.5,
  sheen: 0,
  emissive: "#000000",
  emissiveIntensity: 0,
  group: "other",
  ...spec,
});

export const MATERIALS: MaterialSpec[] = [
  // ── Plaster ──
  M({ id: "plaster.white", label: "Troweled white plaster", surface: "plaster.troweled", color: "#e8e5df", accent: "#c9c4bb", roughness: 0.94, scale: 4, group: "Plaster", seed: 5 }),
  M({ id: "plaster.warm", label: "Warm limewash", surface: "plaster.troweled", color: "#ddd3c4", accent: "#b9aa8f", roughness: 0.92, scale: 4, group: "Plaster", seed: 9 }),
  M({ id: "plaster.cool", label: "Cool clay plaster", surface: "plaster.troweled", color: "#c9c7c1", accent: "#a4a19a", roughness: 0.9, scale: 3.5, group: "Plaster", seed: 12 }),
  M({ id: "plaster.charcoal", label: "Charcoal matt paint", surface: "plaster.bush", color: "#2c2b29", accent: "#1a1a19", roughness: 0.88, scale: 3, group: "Plaster", seed: 4 }),
  M({ id: "plaster.terracotta", label: "Terracotta render", surface: "plaster.bush", color: "#a3603f", accent: "#7d4227", roughness: 0.9, scale: 3, group: "Plaster", seed: 17 }),

  // ── Concrete & stone ──
  M({ id: "concrete.grey", label: "Board-formed concrete", surface: "concrete.board", color: "#8d8b87", accent: "#6c6a66", roughness: 0.84, scale: 3, group: "Concrete", grain: 0.65, seed: 21 }),
  M({ id: "concrete.poured", label: "Poured terrazzo base", surface: "concrete.poured", color: "#a8a49d", accent: "#807c76", roughness: 0.5, scale: 3, group: "Concrete", seed: 22 }),
  M({ id: "stone.limestone", label: "Honed limestone", surface: "stone.slab", color: "#c4beb2", accent: "#a09888", roughness: 0.62, scale: 3, group: "Stone", veining: 0.35, seed: 31 }),
  M({ id: "stone.limestone.flamed", label: "Flamed limestone paving", surface: "panels.large", color: "#bab4a8", accent: "#8f887b", roughness: 0.8, scale: 3, group: "Stone", grain: 0.75, seed: 33 }),
  M({ id: "stone.basalt", label: "Basalt slab", surface: "stone.slab", color: "#4b4a48", accent: "#333230", roughness: 0.55, scale: 2.5, group: "Stone", veining: 0.3, seed: 35 }),
  M({ id: "stone.travertine", label: "Silvia travertine", surface: "stone.travertine", color: "#cdbfa6", accent: "#a2907a", roughness: 0.58, scale: 2.5, group: "Stone", veining: 0.55, seed: 37 }),
  M({ id: "stone.sett", label: "Grey granite setts", surface: "tiles.squares", color: "#8c8a86", accent: "#6a6864", roughness: 0.85, scale: 2, group: "Stone", grain: 0.8, seed: 41 }),
  M({ id: "marble.calacatta", label: "Calacatta gold marble", surface: "stone.veined", color: "#efeee9", accent: "#a3926b", roughness: 0.16, clearcoat: 0.5, scale: 3, group: "Stone", veining: 0.85, seed: 43 }),
  M({ id: "marble.green", label: "Verde Alpi marble", surface: "stone.veined", color: "#33463c", accent: "#c8b48a", roughness: 0.14, clearcoat: 0.6, scale: 2.5, group: "Stone", veining: 0.9, seed: 47 }),
  M({ id: "terrazzo.terracotta", label: "Terracotta terrazzo", surface: "terrazzo.chips", color: "#b9a08c", accent: "#8c5a3d", roughness: 0.34, clearcoat: 0.35, scale: 2, group: "Stone", seed: 51 }),
  M({ id: "tile.mosaic.deptun", label: "Deptun glass mosaic", surface: "tiles.mosaic", color: "#1f5f66", accent: "#2f7f86", roughness: 0.12, clearcoat: 0.7, scale: 1.2, group: "Stone", seed: 53 }),
  M({ id: "tile.zellige", label: "Hand-cut zellige", surface: "tiles.squares", color: "#dcd6c8", accent: "#b6ae9b", roughness: 0.22, clearcoat: 0.6, scale: 1.6, group: "Stone", grain: 0.7, seed: 55 }),

  // ── Timber ──
  M({ id: "wood.oak.herringbone", label: "Oak herringbone", surface: "herringbone", color: "#b8895a", accent: "#8c6135", roughness: 0.42, clearcoat: 0.18, scale: 2.4, group: "Timber", grain: 0.6, seed: 61 }),
  M({ id: "wood.oak.wide", label: "Wide-plank fumed oak", surface: "boards.wide", color: "#9c7247", accent: "#6f4d2c", roughness: 0.46, clearcoat: 0.14, scale: 3, group: "Timber", grain: 0.7, seed: 63 }),
  M({ id: "wood.walnut", label: "American black walnut", surface: "boards", color: "#5f4330", accent: "#3c281c", roughness: 0.38, clearcoat: 0.24, scale: 2, group: "Timber", grain: 0.72, seed: 65 }),
  M({ id: "wood.walnut.slat", label: "Walnut acoustic slats", surface: "planks.wall", color: "#6a4a34", accent: "#432c1d", roughness: 0.4, clearcoat: 0.2, scale: 1.4, group: "Timber", grain: 0.6, seed: 67 }),
  M({ id: "wood.ash", label: "Steamed ash", surface: "boards", color: "#c6a882", accent: "#a2825c", roughness: 0.5, clearcoat: 0.12, scale: 2.2, group: "Timber", grain: 0.55, seed: 69 }),
  M({ id: "wood.teak.slat", label: "Teak exterior slats", surface: "boards.narrow", color: "#9c7350", accent: "#6f4f31", roughness: 0.66, scale: 1.6, group: "Timber", grain: 0.66, seed: 71 }),
  M({ id: "wood.ipe", label: "Ipe decking", surface: "boards.deck", color: "#7c5a41", accent: "#553a27", roughness: 0.72, scale: 1.8, group: "Timber", grain: 0.7, seed: 73 }),
  M({ id: "wood.oak.chevron", label: "Oak chevron parquet", surface: "herringbone", color: "#c0996c", accent: "#94703f", roughness: 0.36, clearcoat: 0.22, scale: 2.2, group: "Timber", grain: 0.5, seed: 75 }),

  // ── Textiles ──
  M({ id: "fabric.linen.ovat", label: "Ovat linen", surface: "weave.linen", color: "#d9d1c3", accent: "#b6ab97", roughness: 0.9, sheen: 0.3, scale: 0.9, group: "Textile", weave: 0.8, seed: 81 }),
  M({ id: "fabric.boucle.sand", label: "Sand bouclé", surface: "weave.boucle", color: "#d6c8b4", accent: "#b09f88", roughness: 0.95, sheen: 0.45, scale: 0.7, group: "Textile", weave: 0.9, seed: 83 }),
  M({ id: "fabric.linen.sage", label: "Sage linen", surface: "weave.linen", color: "#9ba591", accent: "#78836e", roughness: 0.9, sheen: 0.28, scale: 0.9, group: "Textile", weave: 0.75, seed: 85 }),
  M({ id: "fabric.canvas.natural", label: "Natural canvas", surface: "weave.canvas", color: "#cfc4ac", accent: "#a89c82", roughness: 0.88, sheen: 0.2, scale: 1, group: "Textile", weave: 0.7, seed: 87 }),
  M({ id: "fabric.velvet.ink", label: "Ink velvet", surface: "weave.boucle", color: "#2b3444", accent: "#1b2230", roughness: 0.85, sheen: 0.7, scale: 0.6, group: "Textile", weave: 0.6, seed: 89 }),
  M({ id: "fabric.jute", label: "Woven jute rug", surface: "wool.loop", color: "#b3a184", accent: "#8b7a5f", roughness: 0.95, sheen: 0.15, scale: 1.4, group: "Textile", weave: 0.9, seed: 91 }),
  M({ id: "wool.pile.silver", label: "Silver wool pile", surface: "wool.pile", color: "#bfbcb5", accent: "#9b9891", roughness: 0.98, sheen: 0.35, scale: 1.6, group: "Textile", weave: 0.85, seed: 93 }),
  M({ id: "leather.cognac", label: "Cognac aniline leather", surface: "leather.grain", color: "#8a5333", accent: "#63381f", roughness: 0.44, clearcoat: 0.2, scale: 1, group: "Textile", grain: 0.8, seed: 95 }),
  M({ id: "leather.black", label: "Black saddle leather", surface: "leather.grain", color: "#2a2724", accent: "#191715", roughness: 0.5, scale: 0.9, group: "Textile", grain: 0.75, seed: 97 }),
  M({ id: "sofa.boucle.stone", label: "Stone bouclé upholstery", surface: "weave.boucle", color: "#c8c0b2", accent: "#a49b8b", roughness: 0.94, sheen: 0.4, scale: 0.7, group: "Textile", weave: 0.85, seed: 141 }),
  M({ id: "shade.linen", label: "Linen lamp shade", surface: "weave.canvas", color: "#e6ddca", accent: "#c6b99f", roughness: 0.85, sheen: 0.5, scale: 0.6, group: "Textile", weave: 0.6, seed: 151, emissive: "#ffd8a0", emissiveIntensity: 0.2 }),
];

/* ── Metals, glass, water ── */
MATERIALS.push(
  M({ id: "metal.brass", label: "Brushed brass", surface: "metal.brushed", color: "#b08d4e", accent: "#8a6b34", roughness: 0.28, metalness: 1, scale: 1, group: "Metal", seed: 101 }),
  M({ id: "metal.anodised", label: "Black anodised aluminium", surface: "metal.brushed", color: "#2f2f30", accent: "#1d1d1e", roughness: 0.42, metalness: 0.92, scale: 1, group: "Metal", grain: 0.35, seed: 103 }),
  M({ id: "metal.steel", label: "Stonewashed steel", surface: "metal.brushed", color: "#8b8d8f", accent: "#6a6c6e", roughness: 0.36, metalness: 1, scale: 1, group: "Metal", seed: 105 }),
  M({ id: "metal.chrome", label: "Polished chrome", surface: "flat", color: "#cfd2d4", roughness: 0.08, metalness: 1, scale: 1, group: "Metal", seed: 107 }),
  M({ id: "glass.clear", label: "Clear low-iron glass", surface: "flat", color: "#eaf1f0", roughness: 0.03, transmission: 0.96, ior: 1.52, scale: 1, group: "Glass" }),
  M({ id: "glass.smoked", label: "Smoked glass", surface: "flat", color: "#6f6a64", roughness: 0.06, transmission: 0.7, ior: 1.5, scale: 1, group: "Glass" }),
  M({ id: "glass.fluted", label: "Fluted glass", surface: "boards.narrow", color: "#dfe6e4", roughness: 0.34, transmission: 0.72, ior: 1.5, scale: 0.35, group: "Glass", grain: 0.3, seed: 111 }),
  M({ id: "mirror.silver", label: "Silvered mirror", surface: "flat", color: "#dfe4e6", roughness: 0.02, metalness: 1, scale: 1, group: "Glass" }),
  M({ id: "water.pool", label: "Pool water", surface: "flat", color: "#2b7f88", roughness: 0.05, transmission: 0.9, ior: 1.33, opacity: 0.92, scale: 4, group: "Water" }),
  M({ id: "bulb.warm", label: "Warm bulb", surface: "flat", color: "#fff2d6", roughness: 0.4, emissive: "#ffcf94", emissiveIntensity: 6, scale: 1, group: "Metal" })
);

/* ── Ground, joinery, planting ── */
MATERIALS.push(
  M({ id: "grass.meadow", label: "Meadow lawn", surface: "grass", color: "#5f7550", accent: "#8a9550", roughness: 0.95, scale: 3, group: "Ground", grain: 0.7, seed: 121 }),
  M({ id: "grass.striped", label: "Mown lawn", surface: "grass.striped", color: "#59704a", accent: "#7f8f4f", roughness: 0.92, scale: 3, group: "Ground", grain: 0.6, seed: 123 }),
  M({ id: "gravel.decomposed", label: "Decomposed granite", surface: "terrazzo.chips", color: "#9c9184", accent: "#6f665c", roughness: 0.96, scale: 1.5, group: "Ground", seed: 125 }),
  M({ id: "cabinet.matt.graphite", label: "Matt graphite cabinetry", surface: "flat", color: "#33322f", roughness: 0.55, scale: 2, group: "Joinery" }),
  M({ id: "cabinet.plaster", label: "Plaster-painted joinery", surface: "plaster.bush", color: "#ddd8ce", roughness: 0.72, scale: 2, group: "Joinery", grain: 0.3 }),
  M({ id: "stone.counter.honed", label: "Honed stone counter", surface: "stone.slab", color: "#e3e0d8", accent: "#b3ac9e", roughness: 0.28, clearcoat: 0.3, scale: 1.6, group: "Joinery", veining: 0.5, seed: 131 }),
  M({ id: "ceramic.white", label: "Glazed white ceramic", surface: "flat", color: "#f0efeb", roughness: 0.1, clearcoat: 0.8, scale: 1, group: "Joinery" }),
  M({ id: "fixture.black", label: "Matte black fixture", surface: "flat", color: "#1e1e1e", roughness: 0.44, metalness: 0.6, scale: 1, group: "Metal" }),
  M({ id: "foliage.olive", label: "Olive foliage", surface: "flat", color: "#6c7a52", roughness: 0.8, scale: 1, group: "Planting" }),
  M({ id: "foliage.palm", label: "Palm frond", surface: "flat", color: "#4f6b3a", roughness: 0.75, scale: 1, group: "Planting" }),
  M({ id: "foliage.hedge", label: "Clip hedge", surface: "wool.loop", color: "#4a5f3c", accent: "#38492d", roughness: 0.95, scale: 0.6, group: "Planting", weave: 0.9, seed: 159 }),
  M({ id: "bark.textured", label: "Textured bark", surface: "boards.narrow", color: "#6b594a", accent: "#4a3c30", roughness: 0.92, scale: 0.8, group: "Planting", grain: 0.8, seed: 161 }),
  M({ id: "brick.chimney", label: "Chimney brick", surface: "tiles.squares", color: "#8a5a45", accent: "#6a4232", roughness: 0.9, scale: 1, group: "Stone", grain: 0.8, seed: 163 })
);

MATERIALS.push(
  M({ id: "timber.slatted", label: "Slatted timber cladding", surface: "boards.narrow", color: "#a8825a", accent: "#7a5c3d", roughness: 0.66, scale: 0.9, group: "Timber", grain: 0.7, seed: 171 }),
  M({ id: "wood.smoked", label: "Smoked oak", surface: "boards.wide", color: "#4d3f36", accent: "#332a24", roughness: 0.48, scale: 2.2, group: "Timber", grain: 0.6, seed: 173 }),
  M({ id: "metal.blackened", label: "Blackened steel", surface: "metal.brushed", color: "#262523", accent: "#151413", roughness: 0.42, metalness: 0.86, scale: 1.6, group: "Metal", grain: 0.4, seed: 175 }),
  M({ id: "clay.plaster", label: "Clay plaster", surface: "plaster.troweled", color: "#d6c8b2", accent: "#b1a087", roughness: 0.93, scale: 3.6, group: "Plaster", seed: 177 })
);

export const MATERIAL_BY_ID = new Map(MATERIALS.map((m) => [m.id, m]));

/** Falls back to a sensible neutral so an unknown id never breaks a render. */
export function resolveMaterial(id: string | undefined, overrides: Partial<MaterialSpec> = {}): MaterialSpec {
  const found = id ? MATERIAL_BY_ID.get(id) : undefined;
  const base: MaterialSpec =
    found ?? M({ id: id ?? "plaster.white", label: id ?? "Fallback", surface: "flat", color: "#b3b0aa" });
  return { ...base, ...overrides, id: base.id };
}

export const MATERIAL_GROUPS = [
  "Plaster",
  "Concrete",
  "Stone",
  "Timber",
  "Textile",
  "Metal",
  "Glass",
  "Joinery",
  "Ground",
  "Water",
  "Planting",
];

export function materialsInGroup(group: string) {
  return MATERIALS.filter((m) => m.group === group);
}
