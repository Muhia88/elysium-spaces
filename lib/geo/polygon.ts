import type { Shape, Vec2, Rect } from "@/lib/schema/geom";

export type Poly = Vec2[];
export type Bounds = { min: Vec2; max: Vec2; size: Vec2; center: Vec2 };

export function rectPoints(r: Rect): Poly {
  const hw = r.w / 2;
  const hd = r.d / 2;
  const cos = Math.cos(r.rot);
  const sin = Math.sin(r.rot);
  const local: Vec2[] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  return local.map(([x, z]) => [r.x + x * cos - z * sin, r.z + x * sin + z * cos] as Vec2);
}

export function shapePoints(shape: Shape): Poly {
  return shape.kind === "rect" ? rectPoints(shape.rect) : shape.points.map(([x, z]) => [x, z] as Vec2);
}

export function polyArea(poly: Poly): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    a += x1 * z2 - x2 * z1;
  }
  return Math.abs(a) / 2;
}

export function shapeArea(shape: Shape): number {
  return polyArea(shapePoints(shape));
}

export function polyPerimeter(poly: Poly): number {
  let p = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    p += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return p;
}

export function polyBounds(poly: Poly): Bounds {
  let minX = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxZ = -Infinity;
  for (const [x, z] of poly) {
    minX = Math.min(minX, x);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxZ = Math.max(maxZ, z);
  }
  return {
    min: [minX, minZ],
    max: [maxX, maxZ],
    size: [maxX - minX, maxZ - minZ],
    center: [(minX + maxX) / 2, (minZ + maxZ) / 2],
  };
}

export function shapeBounds(shape: Shape): Bounds {
  return polyBounds(shapePoints(shape));
}

export function centroid(poly: Poly): Vec2 {
  return polyBounds(poly).center;
}

export function pointInPoly(poly: Poly, p: Vec2): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    const intersects = zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2) {
  const abx = b[0] - a[0];
  const abz = b[1] - a[1];
  const len2 = abx * abx + abz * abz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * abz) / len2));
  const point: Vec2 = [a[0] + abx * t, a[1] + abz * t];
  return { point, t, distance: Math.hypot(p[0] - point[0], p[1] - point[1]) };
}

/** Perpendicular distance from a point to the polygon outline. */
export function distanceToOutline(poly: Poly, p: Vec2): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const d = closestOnSegment(p, poly[i], poly[(i + 1) % poly.length]);
    best = Math.min(best, d.distance);
  }
  return best;
}

export function signedArea(poly: Poly): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    a += x1 * z2 - x2 * z1;
  }
  return a;
}


export type Edge = {
  a: Vec2;
  b: Vec2;
  index: number;
  length: number;
  mid: Vec2;
  dir: Vec2;
  /** Unit normal pointing away from the polygon centroid. */
  normal: Vec2;
};

export function polyEdges(poly: Poly): Edge[] {
  const c = centroid(poly);
  const out: Edge[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz) || 1;
    const dir: Vec2 = [dx / length, dz / length];
    let normal: Vec2 = [dir[1], -dir[0]];
    const outward: Vec2 = [a[0] - c[0], a[1] - c[1]];
    if (outward[0] * normal[0] + outward[1] * normal[1] < 0) normal = [-normal[0], -normal[1]];
    out.push({
      a,
      b,
      index: i,
      length,
      mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      dir,
      normal,
    });
  }
  return out;
}

function intersect2D(s1: { a: Vec2; b: Vec2 }, s2: { a: Vec2; b: Vec2 }): Vec2 | null {
  const [x1, y1] = s1.a;
  const [x2, y2] = s1.b;
  const [x3, y3] = s2.a;
  const [x4, y4] = s2.b;
  const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(den) < 1e-9) return null;
  const px = ((x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)) / den;
  const py = ((x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)) / den;
  return [px, py];
}

/**
 * Mitered offset. Exact for convex outlines, and a good approximation for the
 * mostly-rectangular footprints this product deals with. Positive grows the
 * outline, negative shrinks it.
 */
export function offsetPoly(poly: Poly, distance: number): Poly {
  const edges = polyEdges(poly);
  const shifted = edges.map((e) => ({
    a: [e.a[0] + e.normal[0] * distance, e.a[1] + e.normal[1] * distance] as Vec2,
    b: [e.b[0] + e.normal[0] * distance, e.b[1] + e.normal[1] * distance] as Vec2,
  }));
  const out: Poly = [];
  for (let i = 0; i < shifted.length; i++) {
    const prev = shifted[(i - 1 + shifted.length) % shifted.length];
    const cur = shifted[i];
    out.push(intersect2D(prev, cur) ?? cur.a);
  }
  return out;
}

/** Collapse a polygon into an axis-aligned rectangle that contains it. */
export function rectFromBounds(b: Bounds, inset = 0): Rect {
  return {
    x: b.center[0],
    z: b.center[1],
    w: Math.max(0.1, b.size[0] - inset * 2),
    d: Math.max(0.1, b.size[1] - inset * 2),
    rot: 0,
  };
}

export function rectShape(r: Rect): Shape {
  return { kind: "rect", rect: { ...r, rot: r.rot ?? 0 } };
}

export function polyShape(points: Poly): Shape {
  return { kind: "poly", points };
}

/** Studio nudge quantum. */
export function snap(v: number, step = 0.25) {
  return Math.round(v / step) * step;
}

/** Deterministic 0..1 hash — drives scatter, jitter and foliage variation. */
export function hash01(seed: number, i = 0): number {
  let h = (seed * 374761393 + i * 668265263) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = (h * 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
