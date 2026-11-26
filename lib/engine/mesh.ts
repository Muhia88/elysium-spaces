import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec2 } from "@/lib/schema/geom";

/**
 * Geometry helpers.
 *
 * Everything the compiler produces is merged into as few buffers as possible and
 * given world-space planar UVs, so a material's `scale` means "metres per
 * texture repeat" everywhere — floors, walls and a sofa arm all tile alike.
 */

export type Part = {
  geometry: THREE.BufferGeometry;
  matrix?: THREE.Matrix4;
  color?: string;
};

const M = new THREE.Matrix4();

export function box(w: number, h: number, d: number): THREE.BoxGeometry {
  return new THREE.BoxGeometry(
    Math.max(0.001, w),
    Math.max(0.001, h),
    Math.max(0.001, d)
  );
}

/** Transformation from a placement (position, yaw, optional pitch/roll). */
export function place(
  position: [number, number, number],
  rotation: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1]
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2], "YXZ")),
    new THREE.Vector3(...scale)
  );
}

/**
 * World-space planar UV projection: each triangle samples the plane most aligned
 * with its normal. Removes any dependence on per-mesh UV layouts.
 */
export function planarUV(geometry: THREE.BufferGeometry, metresPerRepeat: number): THREE.BufferGeometry {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const s = Math.max(0.05, metresPerRepeat);
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let u: number;
    let v: number;
    if (ny >= nx && ny >= nz) {
      u = x;
      v = -z;
    } else if (nx >= nz) {
      u = z;
      v = y;
    } else {
      u = x;
      v = y;
    }
    uv[i * 2] = u / s;
    uv[i * 2 + 1] = v / s;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Merge parts that share a material into one buffer. */
export function mergeParts(parts: (THREE.BufferGeometry | Part)[]): THREE.BufferGeometry | null {
  const ready: THREE.BufferGeometry[] = [];
  for (const p of parts) {
    const part = "geometry" in p ? p : { geometry: p };
    let g = part.geometry.clone();
    g.deleteAttribute("uv1");
    if (part.matrix) g.applyMatrix4(part.matrix);
    // mergeGeometries refuses a mix of indexed and non-indexed buffers and
    // returns null, which would silently drop the whole finish. ExtrudeGeometry
    // (prisms, slabs) is non-indexed while boxes, spheres and cylinders are
    // indexed, so normalise everything to non-indexed first.
    if (g.index) {
      const flat = g.toNonIndexed();
      g.dispose();
      g = flat;
    }
    ready.push(g);
  }
  if (ready.length === 0) return null;
  if (ready.length === 1) return ready[0];
  const merged = mergeGeometries(ready, false);
  ready.forEach((g) => g.dispose());
  return merged;
}

/** Flat or extruded polygon from a room outline. Extrudes upward from y=0. */
export function prism(points: Vec2[], height: number): THREE.BufferGeometry | null {
  if (points.length < 3) return null;
  const shape = new THREE.Shape();
  shape.setFromPoints(points.map(([x, z]) => new THREE.Vector2(x, z)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, height),
    bevelEnabled: false,
    curveSegments: 1,
  });
  // Extrude runs along +Z in shape space; lay it flat with Y as the thickness axis.
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Cylinder between two points (rails, balusters, legs, trees, pipes). */
export function strut(
  a: [number, number, number],
  b: [number, number, number],
  radius: number,
  segments = 8
): THREE.BufferGeometry {
  const ax = new THREE.Vector3(...a);
  const bx = new THREE.Vector3(...b);
  const dir = bx.clone().sub(ax);
  const len = dir.length() || 0.001;
  const geo = new THREE.CylinderGeometry(
    Math.max(0.0005, radius),
    Math.max(0.0005, radius),
    len,
    Math.max(3, segments),
    1,
    true
  );
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const m = new THREE.Matrix4().compose(
    ax.clone().add(bx).multiplyScalar(0.5),
    q,
    new THREE.Vector3(1, 1, 1)
  );
  geo.applyMatrix4(m);
  return geo;
}

/** Sphere / dome for knobs, globe lamps, foliage canopies. */
export function blob(
  center: [number, number, number],
  radius: [number, number, number],
  segments = 12
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, Math.max(4, segments), Math.max(3, Math.round(segments / 1.6)));
  geo.applyMatrix4(place(center, [0, 0, 0], radius));
  return geo;
}

/** Rounded-top box used for cushions and upholstered forms. */
export function slab(
  size: [number, number, number],
  center: [number, number, number],
  rotation: [number, number, number] = [0, 0, 0],
  radius = 0
): THREE.BufferGeometry {
  if (radius <= 0.001) return box(size[0], size[1], size[2]).applyMatrix4(place(center, rotation));
  const w = Math.max(0.02, size[0]);
  const h = Math.max(0.02, size[1]);
  const d = Math.max(0.02, size[2]);
  const r = Math.min(radius, h / 2 - 0.001, w / 2 - 0.001, d / 2 - 0.001);
  const geo = new THREE.BoxGeometry(w - 2 * r, h - 2 * r, d - 2 * r, 1, 1, 1);
  const rounded = new THREE.BoxGeometry(2 * r, 2 * r, 2 * r, 2, 2, 2);
  const parts: THREE.BufferGeometry[] = [geo];
  // Cheap cushion: core box plus a smoothed shell of spheres at the corners.
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        parts.push(
          new THREE.SphereGeometry(r, 6, 4).applyMatrix4(
            place([sx * (w / 2 - r), sy * (h / 2 - r), sz * (d / 2 - r)])
          )
        );
      }
  parts.push(rounded);
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return (merged ?? box(w, h, d)).applyMatrix4(place(center, rotation));
}

export { M as _scratchMatrix };
