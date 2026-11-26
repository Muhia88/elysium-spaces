import * as THREE from "three";
import type { SceneObject, Vec3 } from "@/lib/schema/scene";

/** A generated chunk of geometry, pre-transformed into the object's local space. */
export type Geo = THREE.BufferGeometry;

/** Emitted by a generator; the compiler merges these per finish. */
export type Generated = {
  /** Main finish — fabric, timber, plaster. */
  primary: Geo[];
  /** Secondary finish — metal, stone, glass. */
  hard: Geo[];
  /** Emissive parts (lamps only). */
  glow: Geo[];
  /** Planting, given its own leafy finish. */
  foliage: Geo[];
  lights: GeneratedLight[];
  origin: Vec3;
};

export type GeneratedLight = {
  position: Vec3;
  color: string;
  intensity: number;
  distance: number;
  cone?: { angle: number; penumbra: number };
  /** How the fixture throws light: point = omnidirectional bulb, spot = aimed. */
  kind?: "point" | "spot" | "area";
};

/** What a generator sees: resolved dimensions plus sinks for its geometry. */
export type GeneratorContext = {
  spec: SceneObject;
  /** Footprint across local X / Z and height up Y. */
  w: number;
  d: number;
  h: number;
  seed: number;
  P: (geometry: Geo) => void;
  H: (geometry: Geo) => void;
  E: (geometry: Geo) => void;
  G: (geometry: Geo) => void;
  light: (light: GeneratedLight) => void;
};

export type Generator = (context: GeneratorContext) => void;
