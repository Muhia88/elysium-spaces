import * as THREE from "three";
import { blob, box, place, slab, strut } from "./mesh";

/**
 * Small building blocks shared by every object generator. Local space is always
 * the same: origin at the object's centre on the floor, +Y up, +Z facing forward.
 */

export type Part = { geometry: THREE.BufferGeometry; matrix?: THREE.Matrix4; color?: string };

/** Deterministic per-object jitter so duplicated props do not read as clones. */
export function jitter(seed: number, channel = 0): number {
  const s = Math.sin(seed * 127.1 + channel * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Axis-aligned panel. */
export function panel(
  size: [number, number, number],
  center: [number, number, number],
  rotation: [number, number, number] = [0, 0, 0],
  radius = 0
): THREE.BufferGeometry {
  return slab(size, center, rotation, radius);
}

/** Vertical member standing on the floor (legs, posts, balusters). */
export function post(x: number, z: number, height: number, radius: number): THREE.BufferGeometry {
  return strut([x, 0, z], [x, height, z], radius, 8);
}

/** Horizontal member between two points (rails, stretchers, tubes). */
export function bar(
  a: [number, number, number],
  b: [number, number, number],
  radius: number
): THREE.BufferGeometry {
  return strut(a, b, radius, 8);
}

/** Four legs inset from the footprint corners. */
export function legs(w: number, d: number, height: number, radius: number, inset = 0.05): THREE.BufferGeometry[] {
  const x = Math.max(0.02, w / 2 - inset);
  const z = Math.max(0.02, d / 2 - inset);
  return [
    [-x, -z],
    [x, -z],
    [-x, z],
    [x, z],
  ].map(([px, pz]) => post(px, pz, height, radius));
}

export function ball(
  center: [number, number, number],
  radius: [number, number, number],
  segments = 12
): THREE.BufferGeometry {
  return blob(center, radius, segments);
}

export function cube(
  size: [number, number, number],
  center: [number, number, number]
): THREE.BufferGeometry {
  return box(size[0], size[1], size[2]).applyMatrix4(place(center));
}

/**
 * A rectangular frame in the XY plane (frames, mirrors, headboards, screens).
 * `t` is the section width of the members, `depth` their thickness.
 */
export function frame(
  w: number,
  h: number,
  t: number,
  depth: number,
  center: [number, number, number] = [0, 0, 0]
): THREE.BufferGeometry[] {
  const [cx, cy, cz] = center;
  return [
    cube([w, t, depth], [cx, cy + h / 2 - t / 2, cz]),
    cube([w, t, depth], [cx, cy - h / 2 + t / 2, cz]),
    cube([t, h - 2 * t, depth], [cx - w / 2 + t / 2, cy, cz]),
    cube([t, h - 2 * t, depth], [cx + w / 2 - t / 2, cy, cz]),
  ];
}

/** Evenly spaced slats along X (bench seats, louvres, radiator fins). */
export function slats(
  count: number,
  span: number,
  width: number,
  size: [number, number, number],
  base: [number, number, number]
): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const n = Math.max(1, Math.round(count));
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    out.push(cube(size, [base[0] + (t - 0.5) * span, base[1], base[2]]));
    void width;
  }
  return out;
}

export { box, blob, place };
