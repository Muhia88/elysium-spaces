import { SceneDocument } from "@/lib/schema/scene";

/**
 * Starter documents.
 *
 * These are the first thing a new workspace opens and the fixture the Studio,
 * copilot and exporters are developed against. Everything here is authored in
 * the same SceneDocument vocabulary a user can edit — no special cases.
 *
 * Penthouse VII is a one-level apartment on a private lot: an open living /
 * dining / kitchen, a bedroom suite, a hall and an open-air terrace. It is
 * deliberately small enough to compile in a frame and complete enough to show
 * walls, party walls, openings, roofs, site and furniture in one view.
 */

const WALL = 0.18;
const CEILING = 3;

export function createStarterDocument(id = "doc_penthouse_vii"): SceneDocument {
  return SceneDocument.parse({
    version: 1,
    id,
    name: "Penthouse VII",
    slug: "penthouse-vii",
    seed: 11,
    style: {
      preset: "quiet-luxury",
      palette: "ivory-graphite",
      accent: "brass",
      mood: "warm",
    },
    site: {
      lot: { size: [44, 40], center: [0, 0], groundMaterial: "grass.meadow", relief: 0.12, aspect: 14 },
      boundary: { kind: "wall", height: 2.4, material: "stone.travertine", inset: 0.5 },
      driveway: { enabled: true, width: 6.4, length: 15, material: "stone.sett", edge: "south" },
      terrace: { enabled: false },
      pool: { enabled: false },
      exterior: {
        facade: "plaster.warm",
        trim: "timber.slatted",
        glazing: "glass.clear",
        soffit: "plaster.white",
        accent: "metal.brass",
        bands: true,
        reveal: 0.22,
      },
      planting: [
        { id: "pl_olive", kind: "olive", position: [-12, 10], scale: 1.1, rotation: 0, scatter: 1, radius: 0, seed: 7 },
        { id: "pl_fig", kind: "fig", position: [11, 12], scale: 1, rotation: 0, scatter: 1, radius: 0, seed: 9 },
        { id: "pl_hedge", kind: "hedge", position: [-14, 0], scale: 1, rotation: 0, scatter: 8, radius: 5, seed: 4 },
      ],
      lighting: { facadeUp: true, path: true, poolGlow: true, accentWash: true },
    },
    levels: [
      {
        id: "l00",
        name: "Level 1",
        elevation: 0,
        slabMaterial: "stone.limestone",
        ceilingMaterial: "plaster.white",
        roof: { kind: "parapet", pitch: 4, overhang: 0.6, material: "concrete.grey", ridgeLift: 0 },
        rooms: [
          {
            id: "r_living",
            name: "Living",
            kind: "living",
            shape: { kind: "rect", rect: { x: -3, z: -1, w: 6, d: 6, rot: 0 } },
            floorMaterial: "wood.oak.wide",
            wallMaterial: "plaster.white",
            ceilingMaterial: "plaster.white",
            ceilingHeight: CEILING,
            wallThickness: WALL,
          },
          {
            id: "r_kitchen",
            name: "Kitchen",
            kind: "kitchen",
            shape: { kind: "rect", rect: { x: 2, z: -2.5, w: 4, d: 3, rot: 0 } },
            floorMaterial: "wood.oak.wide",
            wallMaterial: "plaster.white",
            ceilingMaterial: "plaster.white",
            ceilingHeight: CEILING,
            wallThickness: WALL,
          },
          {
            id: "r_bed",
            name: "Primary bedroom",
            kind: "bed",
            shape: { kind: "rect", rect: { x: 2, z: 0.5, w: 4, d: 3, rot: 0 } },
            floorMaterial: "wool.pile.silver",
            wallMaterial: "plaster.white",
            ceilingMaterial: "plaster.white",
            ceilingHeight: CEILING,
            wallThickness: WALL,
          },
          {
            id: "r_bath",
            name: "Bath",
            kind: "bath",
            shape: { kind: "rect", rect: { x: 1.25, z: 3.5, w: 2.5, d: 3, rot: 0 } },
            floorMaterial: "stone.limestone",
            wallMaterial: "stone.travertine",
            ceilingMaterial: "plaster.white",
            ceilingHeight: CEILING,
            wallThickness: WALL,
          },
          {
            id: "r_hall",
            name: "Hall",
            kind: "hall",
            shape: { kind: "rect", rect: { x: -3, z: 3.5, w: 6, d: 3, rot: 0 } },
            floorMaterial: "wood.oak.wide",
            wallMaterial: "plaster.white",
            ceilingMaterial: "plaster.white",
            ceilingHeight: CEILING,
            wallThickness: WALL,
          },
          {
            id: "r_terrace",
            name: "Terrace",
            kind: "terrace",
            shape: { kind: "rect", rect: { x: -3, z: 6.5, w: 6, d: 3, rot: 0 } },
            floorMaterial: "stone.limestone.flamed",
            wallMaterial: "plaster.white",
            ceilingMaterial: "plaster.white",
            ceilingHeight: CEILING,
            wallThickness: WALL,
            openToSky: true,
          },
        ],
      },
    ],
    openings: [
      {
        id: "o_entry",
        kind: "door",
        position: [-6, 0, 3.5],
        normal: [-1, 0],
        width: 1.1,
        height: 2.4,
        sill: 0,
        levelId: "l00",
        roomId: "r_hall",
      },
      // Interior doors. Without these the rooms are sealed boxes and Walk mode
      // cannot follow the camera stops from one room to the next.
      {
        id: "o_door_living_hall",
        kind: "door",
        position: [-3, 0, 2],
        normal: [0, 1],
        width: 0.9,
        height: 2.4,
        sill: 0,
        levelId: "l00",
        roomId: "r_living",
      },
      {
        id: "o_door_hall_bath",
        kind: "door",
        position: [0, 0, 3.5],
        normal: [1, 0],
        width: 0.9,
        height: 2.4,
        sill: 0,
        levelId: "l00",
        roomId: "r_bath",
      },
      {
        id: "o_door_living_bed",
        kind: "door",
        position: [0, 0, 0.5],
        normal: [1, 0],
        width: 0.9,
        height: 2.4,
        sill: 0,
        levelId: "l00",
        roomId: "r_bed",
      },
      {
        id: "o_door_living_kitchen",
        kind: "door",
        position: [0, 0, -2.5],
        normal: [1, 0],
        width: 0.9,
        height: 2.4,
        sill: 0,
        levelId: "l00",
        roomId: "r_kitchen",
      },
      {
        id: "o_living_window",
        kind: "window",
        position: [-3, 0, -4],
        normal: [0, -1],
        width: 2.6,
        height: 1.8,
        sill: 0.6,
        levelId: "l00",
        roomId: "r_living",
      },
      {
        id: "o_kitchen_window",
        kind: "window",
        position: [2, 0, -4],
        normal: [0, -1],
        width: 1.6,
        height: 1.2,
        sill: 0.9,
        levelId: "l00",
        roomId: "r_kitchen",
      },
      {
        id: "o_bed_window",
        kind: "window",
        position: [4, 0, 0.5],
        normal: [1, 0],
        width: 1.8,
        height: 1.8,
        sill: 0.6,
        levelId: "l00",
        roomId: "r_bed",
      },
      {
        id: "o_bath_window",
        kind: "window",
        position: [1.25, 0, 5],
        normal: [0, 1],
        width: 0.9,
        height: 1.0,
        sill: 1.4,
        levelId: "l00",
        roomId: "r_bath",
      },
      {
        id: "o_terrace_slider",
        kind: "slider",
        position: [-3, 0, 5],
        normal: [0, 1],
        width: 3.0,
        height: 2.4,
        sill: 0,
        levelId: "l00",
        roomId: "r_terrace",
      },
    ],
    features: [
      {
        id: "f_terrace_rail",
        kind: "rail-balustrade",
        levelId: "l00",
        roomId: "r_terrace",
        position: [-3, 0, 7.9],
        rotation: 0,
        w: 6,
        d: 0.1,
        h: 1.0,
        materials: { accent: "metal.anodised" },
      },
    ],
    objects: [
      // Living
      { id: "obj_sofa", def: "sofa", kind: "furniture", name: "Sofa", position: [-4.6, 0, -1.2], rotation: 0, levelId: "l00", roomId: "r_living" },
      { id: "obj_coffee", def: "coffee-table", kind: "furniture", name: "Coffee table", position: [-4.6, 0, -0.1], rotation: 0, levelId: "l00", roomId: "r_living" },
      { id: "obj_media", def: "media-unit", kind: "furniture", name: "Media unit", position: [-0.3, 0, -1], rotation: -Math.PI / 2, levelId: "l00", roomId: "r_living" },
      { id: "obj_tv", def: "tv", kind: "appliance", name: "Television", position: [-0.3, 0.52, -1], rotation: -Math.PI / 2, levelId: "l00", roomId: "r_living" },
      { id: "obj_floor_lamp", def: "floor-lamp", kind: "lighting", name: "Floor lamp", position: [-5.5, 0, -3.4], rotation: 0, levelId: "l00", roomId: "r_living" },
      { id: "obj_fire", def: "fireplace-linear", kind: "fixture", name: "Linear fire", position: [-5.72, 0.02, -1], rotation: Math.PI / 2, levelId: "l00", roomId: "r_living" },
      { id: "obj_dining", def: "dining-table", kind: "furniture", name: "Dining table", position: [-2.2, 0, 0.9], rotation: 0, levelId: "l00", roomId: "r_living" },
      { id: "obj_chair_1", def: "dining-chair", kind: "furniture", name: "Dining chair", position: [-3.1, 0, 0.9], rotation: Math.PI / 2, levelId: "l00", roomId: "r_living" },
      { id: "obj_chair_2", def: "dining-chair", kind: "furniture", name: "Dining chair", position: [-1.3, 0, 0.9], rotation: -Math.PI / 2, levelId: "l00", roomId: "r_living" },
      { id: "obj_chair_3", def: "dining-chair", kind: "furniture", name: "Dining chair", position: [-2.2, 0, 1.7], rotation: Math.PI, levelId: "l00", roomId: "r_living" },

      // Kitchen
      { id: "obj_island", def: "kitchen-island", kind: "furniture", name: "Island", position: [2.3, 0, -2.2], rotation: 0, levelId: "l00", roomId: "r_kitchen", size: [2.2, 0.92, 0.9] },
      { id: "obj_counter", def: "counter", kind: "furniture", name: "Counter", position: [2.6, 0, -3.65], rotation: 0, levelId: "l00", roomId: "r_kitchen" },
      { id: "obj_range", def: "range-unit", kind: "appliance", name: "Range", position: [0.9, 0, -3.62], rotation: 0, levelId: "l00", roomId: "r_kitchen" },
      { id: "obj_sink", def: "sink-unit", kind: "fixture", name: "Sink run", position: [3.3, 0, -3.65], rotation: 0, levelId: "l00", roomId: "r_kitchen" },
      { id: "obj_stool_1", def: "stool", kind: "furniture", name: "Counter stool", position: [1.7, 0, -1.5], rotation: 0, levelId: "l00", roomId: "r_kitchen" },
      { id: "obj_stool_2", def: "stool", kind: "furniture", name: "Counter stool", position: [2.7, 0, -1.5], rotation: 0, levelId: "l00", roomId: "r_kitchen" },

      // Bedroom — bed head to the south wall so the window lights the bed side
      // and the wardrobe sits on the blank north wall instead of over the glass.
      { id: "obj_bed", def: "bed", kind: "furniture", name: "Bed", position: [2.5, 0, 1.0], rotation: Math.PI, levelId: "l00", roomId: "r_bed" },
      { id: "obj_nightstand", def: "nightstand", kind: "furniture", name: "Nightstand", position: [3.6, 0, 1.75], rotation: 0, levelId: "l00", roomId: "r_bed" },
      { id: "obj_wardrobe", def: "wardrobe", kind: "furniture", name: "Wardrobe", position: [2.7, 0, -0.65], rotation: 0, levelId: "l00", roomId: "r_bed" },
      { id: "obj_table_lamp", def: "table-lamp", kind: "lighting", name: "Table lamp", position: [3.6, 0.52, 1.75], rotation: 0, levelId: "l00", roomId: "r_bed" },

      // Bath
      { id: "obj_tub", def: "bath-tub", kind: "fixture", name: "Tub", position: [1.25, 0, 4.2], rotation: 0, levelId: "l00", roomId: "r_bath" },
      { id: "obj_vanity", def: "vanity-double", kind: "furniture", name: "Double vanity", position: [1.25, 0, 2.35], rotation: 0, levelId: "l00", roomId: "r_bath" },
      { id: "obj_toilet", def: "toilet", kind: "fixture", name: "Water closet", position: [0.45, 0, 4.5], rotation: Math.PI, levelId: "l00", roomId: "r_bath" },

      // Hall
      { id: "obj_console", def: "console", kind: "furniture", name: "Console", position: [-5.7, 0, 3.5], rotation: Math.PI / 2, levelId: "l00", roomId: "r_hall" },
      { id: "obj_bench", def: "bench", kind: "furniture", name: "Bench", position: [-3, 0, 4.6], rotation: Math.PI, levelId: "l00", roomId: "r_hall" },

      // Terrace
      { id: "obj_pergola", def: "pergola", kind: "exterior", name: "Pergola", position: [-3, 0, 6.5], rotation: 0, levelId: "l00", roomId: "r_terrace", size: [5, 2.6, 3] },
      { id: "obj_planter_1", def: "planter", kind: "plant", name: "Planter", position: [-5.4, 0, 7.5], rotation: 0, levelId: "l00", roomId: "r_terrace" },
      { id: "obj_planter_2", def: "planter", kind: "plant", name: "Planter", position: [-0.6, 0, 7.5], rotation: 0, levelId: "l00", roomId: "r_terrace" },
      { id: "obj_outdoor_bench", def: "bench", kind: "exterior", name: "Outdoor bench", position: [-3, 0, 7.4], rotation: Math.PI, levelId: "l00", roomId: "r_terrace" },
    ],
    lighting: {
      time: "golden",
      exposure: 1,
      interiorMix: 0.55,
      accent: true,
      shadows: true,
      bloom: 0.32,
      fog: 0.18,
      env: "garden",
    },
    camera: {
      start: "c_entry",
      fov: 52,
      autoplay: true,
      eyeHeight: 1.62,
      stops: [
        // An establishing shot along the hall: front door behind, the living
        // opening on the left, the bath door at the far end. Reads as arriving
        // rather than as a close-up of one door jamb.
        { id: "c_entry", label: "Entry", position: [-5.5, 1.62, 4.35], look: [-1.6, 1.26, 2.55], kind: "walk", levelId: "l00", roomId: "r_hall", dwell: 6 },
        { id: "c_living", label: "Living", position: [-5.2, 1.62, -3.2], look: [-2, 1.0, -0.4], kind: "walk", levelId: "l00", roomId: "r_living", dwell: 6 },
        { id: "c_kitchen", label: "Kitchen", position: [0.6, 1.62, -2.6], look: [3.2, 1.0, -3.1], kind: "walk", levelId: "l00", roomId: "r_kitchen", dwell: 6 },
        { id: "c_bed", label: "Bedroom", position: [0.35, 1.62, 0.5], look: [3.0, 1.0, 1.4], kind: "walk", levelId: "l00", roomId: "r_bed", dwell: 6 },
        { id: "c_bath", label: "Bath", position: [2.05, 1.62, 3.15], look: [0.7, 1.2, 4.55], kind: "walk", levelId: "l00", roomId: "r_bath", dwell: 6 },
        { id: "c_terrace", label: "Terrace", position: [-4.9, 1.62, 5.5], look: [-1.4, 1.1, 7.5], kind: "walk", levelId: "l00", roomId: "r_terrace", dwell: 6 },
        { id: "c_aerial", label: "Aerial", position: [11, 15, 15], look: [0, 0, 2], kind: "aerial", levelId: "l00", dwell: 6 },
      ],
    },
  });
}

/** A blank document for "start from scratch". */
export function createEmptyDocument(id = "doc_new"): SceneDocument {
  return SceneDocument.parse({
    version: 1,
    id,
    name: "Untitled residence",
    seed: 11,
    levels: [
      {
        id: "l00",
        name: "Level 1",
        elevation: 0,
        rooms: [
          {
            id: "r_living",
            name: "Living",
            kind: "living",
            shape: { kind: "rect", rect: { x: 0, z: 0, w: 6, d: 5, rot: 0 } },
            floorMaterial: "wood.oak.wide",
            wallMaterial: "plaster.white",
          },
        ],
      },
    ],
    camera: {
      start: "c_living",
      stops: [
        { id: "c_living", label: "Living", position: [-2.4, 1.62, 4.0], look: [0, 1.0, 0], kind: "walk", levelId: "l00", roomId: "r_living", dwell: 6 },
      ],
    },
  });
}
