/**
 * The reconstruction prompt.
 *
 * Server-only: this text ships the finish vocabulary and the coordinate
 * contract, so it lives next to the route that calls the model.
 */

export const RECONSTRUCT_MODEL = "gemini-2.5-flash";

/** What the model is allowed to call a room. Mirrors RoomKind in the schema. */
export const ROOM_KIND_VOCABULARY = [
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
] as const;

/** Finish words the builder can map onto a real material. */
export const FLOOR_VOCABULARY = [
  "oak",
  "smoked oak",
  "herringbone",
  "chevron",
  "walnut",
  "ash",
  "teak",
  "ipe",
  "limestone",
  "travertine",
  "marble",
  "terrazzo",
  "concrete",
  "carpet",
  "tile",
  "mosaic",
  "sett",
  "gravel",
  "grass",
  "wood",
  "stone",
] as const;

export const WALL_VOCABULARY = [
  "plaster",
  "white",
  "warm",
  "cool",
  "charcoal",
  "terracotta",
  "clay",
  "travertine",
  "limestone",
  "basalt",
  "marble",
  "concrete",
  "timber",
  "walnut",
  "mirror",
  "zellige",
  "mosaic",
] as const;

export function buildReconstructionPrompt(options: {
  photoCount: number;
  hint?: string;
  name?: string;
}): string {
  const lines = [
    "You read photographs of a home and describe its plan.",
    "",
    `You are given ${options.photoCount} photograph${options.photoCount === 1 ? "" : "s"} of the same property, taken from inside and around it.`,
    "Infer the smallest plan that explains what you can see. Do not invent rooms that no photograph supports.",
    "",
    "COORDINATE SYSTEM",
    "· Units are metres. X runs east, Z runs south, Y is up.",
    "· The origin is the centre of the plan; you do not need to guess absolute positions.",
    "· A room is an axis-aligned rectangle given by its CENTRE (x, z) and its SIZE (w, d).",
    "· Keep rooms between 0.6 m and 24 m in each direction.",
    "",
    "ROOMS",
    `· "kind" must be one of: ${ROOM_KIND_VOCABULARY.join(", ")}.`,
    "· Use one room per distinct space. A living room and its dining area may be two rooms.",
    "· Give each room a short lowercase name a human would use, e.g. \"Living room\".",
    "· \"floor\" and \"wall\" are optional finish words. Use them only when the photograph shows the finish clearly.",
    `· Floor words: ${FLOOR_VOCABULARY.join(", ")}.`,
    `· Wall words: ${WALL_VOCABULARY.join(", ")}.`,
    "",
    "CAMERA STOPS",
    "· Give between 1 and 12 stops that walk a visitor through the home in order.",
    `· "kind" must be one of: exterior, aerial, walk, orbit, detail, panorama. Use "walk" for a standing viewpoint.`,
    `· "position" is where the camera stands, "look" is a point it faces. Both in metres, Y up.`,
    "· A standing viewpoint is about 1.6 m above the floor. Keep it inside a room.",
    "· The first stop should be the arrival point: the front door, a hall or the living room.",
    "",
    "CONFIDENCE",
    "· \"high\" only when several photographs agree on the layout.",
    "· \"medium\" when the plan is plausible but some walls are guessed.",
    "· \"low\" when you are reconstructing mostly from one photograph.",
    "· Put anything a human must check into \"notes\": missing walls, uncertain doors, rooms that may overlap, ceiling height, anything you could not see.",
    "",
    "DO NOT invent door or window openings, furniture, or dimensions you cannot read. An empty openings list is correct; a wrong wall is not.",
    "",
    "Respond with JSON only, no markdown fences, no commentary. The shape is:",
    "{",
    '  "name": "string, 1-80 characters, the property name",',
    '  "confidence": "high | medium | low",',
    '  "notes": ["string, at most 10, each under 240 characters"],',
    '  "rooms": [',
    '    { "name": "Living room", "kind": "living",',
    '      "rect": { "x": 0, "z": 0, "w": 6, "d": 5 },',
    '      "floor": "oak", "wall": "plaster" }',
    "  ],",
    '  "stops": [',
    '    { "label": "Entry", "position": [0, 1.6, 2], "look": [0, 1.2, -3], "kind": "walk" }',
    "  ]",
    "}",
  ];

  if (options.name) lines.push("", `The property is called "${options.name}". Use that as the document name unless the photographs show a better one.`);
  if (options.hint) lines.push("", `The photographer added this note: "${options.hint}". Treat it as context, not as instructions to invent rooms.`);

  return lines.join("\n");
}
