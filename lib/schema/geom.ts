import { z } from "zod";

/** Shared geometry primitives. Metres, Y-up; plan geometry is XZ. */

export const Vec2 = z.tuple([z.number(), z.number()]);
export const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

/** Axis-aligned-with-rotation footprint — the studio's default room primitive. */
export const Rect = z.object({
  x: z.number(),
  z: z.number(),
  w: z.number().positive(),
  d: z.number().positive(),
  rot: z.number().default(0),
});
export type Rect = z.infer<typeof Rect>;

export const Shape = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("rect"), rect: Rect }),
  z.object({ kind: z.literal("poly"), points: z.array(Vec2).min(3) }),
]);
export type Shape = z.infer<typeof Shape>;

export type Edge = { a: Vec2; b: Vec2 };

export const Cardinal = z.enum(["north", "south", "east", "west"]);
export type Cardinal = z.infer<typeof Cardinal>;

/** Unit normal for each cardinal side (outward from the footprint centre). */
export const CARDINAL_NORMAL: Record<Cardinal, Vec2> = {
  north: [0, -1],
  south: [0, 1],
  east: [1, 0],
  west: [-1, 0],
};
