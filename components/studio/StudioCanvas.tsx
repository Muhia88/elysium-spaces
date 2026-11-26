"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildingBounds, compileScene, disposeCompiled } from "@/lib/engine/compile";
import { dimensionsFor } from "@/lib/engine/catalog";
import { shapePoints } from "@/lib/geo/polygon";
import { getMaterial } from "@/lib/materials/lab";
import type { CompiledScene, CompiledLight } from "@/lib/engine/compile";
import type { CameraStop, Level, Room, SceneDocument, SceneObject, TimeOfDay, Vec3 } from "@/lib/schema/scene";

/**
 * The Studio viewport.
 *
 * One rule drives the whole file: the document is the only input. `compileScene`
 * turns it into merged, world-space buffers; this component dresses them with
 * procedural materials, adds a light rig and picking proxies, and never mutates
 * the document itself. Every edit is reported upwards as a callback so the store
 * can run it through the command layer.
 *
 * Mobile budget: no HDR downloads, capped DPR, one shadow caster, at most a
 * handful of point lights, and every pickable thing is a cheap proxy rather than
 * a raycast against the merged architecture.
 */

export type StudioViewMode = "design" | "tour";
export type Quality = "low" | "high";

export type StudioCanvasProps = {
  doc: SceneDocument;
  mode: StudioViewMode;
  quality: Quality;
  reduceMotion: boolean;
  selectedId: string | null;
  activeStopId: string | null;
  /** Catalog def armed for placement, or null. */
  placingDef: string | null;
  onSelect: (id: string | null) => void;
  onPlace: (def: string, position: Vec3) => void;
};

/* ── Light rig ─────────────────────────────────────────────────────────────── */

type Sky = { sky: string; sun: string; sunIntensity: number; ambient: number; hemi: string };

const SKIES: Record<TimeOfDay, Sky> = {
  dawn: { sky: "#8d7d84", sun: "#ffd2b8", sunIntensity: 1.6, ambient: 0.34, hemi: "#8f9bb3" },
  morning: { sky: "#b9c6cf", sun: "#fff0d8", sunIntensity: 2.4, ambient: 0.5, hemi: "#b7c9d6" },
  noon: { sky: "#cdd8de", sun: "#ffffff", sunIntensity: 3.1, ambient: 0.55, hemi: "#c8d8e4" },
  afternoon: { sky: "#c3bcae", sun: "#ffe7c2", sunIntensity: 2.6, ambient: 0.48, hemi: "#c4c8c2" },
  golden: { sky: "#b9a189", sun: "#ffd9a3", sunIntensity: 2.7, ambient: 0.42, hemi: "#c0ab92" },
  dusk: { sky: "#6c6a7c", sun: "#ffbf96", sunIntensity: 1.7, ambient: 0.34, hemi: "#7c7d97" },
  blue: { sky: "#3d4a5c", sun: "#b9cbe6", sunIntensity: 0.9, ambient: 0.26, hemi: "#4d5f78" },
  night: { sky: "#141a22", sun: "#8fa4c4", sunIntensity: 0.35, ambient: 0.16, hemi: "#26303c" },
};

/** Deterministic light count: enough warmth, never a shader recompile storm. */
function capLights(lights: CompiledLight[], max: number): CompiledLight[] {
  return [...lights].sort((a, b) => b.intensity - a.intensity).slice(0, max);
}

function LightRig({
  doc,
  compiled,
  quality,
}: {
  doc: SceneDocument;
  compiled: CompiledScene;
  quality: Quality;
}) {
  const sky = SKIES[doc.lighting.time] ?? SKIES.golden;
  const bounds = useMemo(() => buildingBounds(doc), [doc]);
  const span = Math.max(24, bounds.size[0] + bounds.size[1]);
  const centre: Vec3 = [bounds.center[0], 0, bounds.center[1]];
  const lights = useMemo(
    () => capLights(compiled.lights, quality === "low" ? 5 : 10),
    [compiled.lights, quality]
  );

  const shadowSize = span * 1.4;

  return (
    <>
      <hemisphereLight args={[sky.hemi, "#2a2622", sky.ambient]} />
      <ambientLight intensity={sky.ambient * 0.55} />

      <directionalLight
        position={[centre[0] + span * 0.7, span * 0.9, centre[2] + span * 0.55]}
        color={sky.sun}
        intensity={sky.sunIntensity * (1 - doc.lighting.interiorMix * 0.35)}
        castShadow={doc.lighting.shadows}
        shadow-mapSize={[quality === "low" ? 1024 : 2048, quality === "low" ? 1024 : 2048]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.025}
        shadow-camera-left={-shadowSize}
        shadow-camera-right={shadowSize}
        shadow-camera-top={shadowSize}
        shadow-camera-bottom={-shadowSize}
        shadow-camera-near={0.5}
        shadow-camera-far={span * 4}
      />

      {/* The compiler reports the fixtures the document actually places. */}
      {lights.map((light, i) => (
        <pointLight
          key={`${light.sourceId}-${i}`}
          position={light.position}
          color={light.color}
          intensity={light.intensity * (0.4 + doc.lighting.interiorMix)}
          distance={light.distance}
          decay={2}
        />
      ))}
    </>
  );
}

/* ── Environment ───────────────────────────────────────────────────────────── */

/**
 * Reflections come from a procedural room, not a downloaded HDR. This is the
 * single biggest load-time honesty win: nothing leaves the device to make glass
 * and brass look right.
 */
function ProceduralEnvironment() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = pmrem.fromScene(room, 0.04);
    scene.environment = target.texture;
    room.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
      else material.dispose();
    });
    pmrem.dispose();
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene]);

  return null;
}

/* ── Compiled buffers ──────────────────────────────────────────────────────── */

const skipRaycast = () => undefined;

function CompiledArchitecture({ doc, mode }: { doc: SceneDocument; mode: StudioViewMode }) {
  const compiled = useMemo(() => compileScene(doc), [doc]);
  const previous = useRef<CompiledScene | null>(null);

  // Dispose the previous buffer set once the new one is committed. The first
  // effect run must not dispose the set it just rendered (StrictMode).
  useEffect(() => {
    const old = previous.current;
    previous.current = compiled;
    if (old && old !== compiled) disposeCompiled(old);
  }, [compiled]);

  // Design mode is a plan view: the lid comes off so the rooms are reachable.
  const entries = mode === "design" ? compiled.geometries.filter((entry) => entry.layer !== "roof") : compiled.geometries;

  return (
    <group>
      {entries.map((entry, index) => (
        <mesh
          key={`${entry.materialId}-${index}`}
          geometry={entry.geometry}
          material={getMaterial(entry.material)}
          castShadow={entry.role === "opaque"}
          receiveShadow={entry.role === "opaque"}
          raycast={skipRaycast}
        />
      ))}
    </group>
  );
}

/* ── Picking ───────────────────────────────────────────────────────────────── */

function ObjectProxy({
  object,
  selected,
  onSelect,
}: {
  object: SceneObject;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const dims = dimensionsFor(object);
  const outline = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(dims.w * 1.03, dims.h * 1.03, dims.d * 1.03)),
    [dims.w, dims.h, dims.d]
  );

  return (
    <group
      position={[object.position[0], object.position[1] + dims.h / 2, object.position[2]]}
      rotation={[0, object.rotation, 0]}
    >
      <mesh
        onPointerDown={(event) => {
          event.stopPropagation();
          onSelect(object.id);
        }}
      >
        <boxGeometry args={[dims.w, dims.h, dims.d]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {selected ? (
        <lineSegments geometry={outline}>
          <lineBasicMaterial color="#c0828b" transparent opacity={0.9} />
        </lineSegments>
      ) : null}
    </group>
  );
}

function RoomPad({
  room,
  level,
  onSelect,
}: {
  room: Room;
  level: Level;
  onSelect: (id: string) => void;
}) {
  const geometry = useMemo(() => {
    const points = shapePoints(room.shape).map(([x, z]) => new THREE.Vector2(x, z));
    if (points.length < 3) return null;
    const shape = new THREE.Shape(points);
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(Math.PI / 2);
    return geo;
  }, [room.shape]);

  if (!geometry) return null;

  return (
    <mesh
      geometry={geometry}
      position={[0, level.elevation + 0.03, 0]}
      onPointerDown={(event) => {
        event.stopPropagation();
        onSelect(room.id);
      }}
    >
      <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

function PickingLayer({
  doc,
  mode,
  selectedId,
  placingDef,
  onSelect,
  onPlace,
}: {
  doc: SceneDocument;
  mode: StudioViewMode;
  selectedId: string | null;
  placingDef: string | null;
  onSelect: (id: string | null) => void;
  onPlace: (def: string, position: Vec3) => void;
}) {
  const placing = placingDef !== null;

  if (placing) {
    return (
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.05, 0]}
        onPointerDown={(event) => {
          event.stopPropagation();
          onPlace(placingDef, [event.point.x, 0, event.point.z]);
        }}
      >
        <planeGeometry args={[240, 240]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    );
  }

  if (mode === "tour") return null;

  return (
    <group>
      {doc.levels.flatMap((level) =>
        level.rooms.map((room) => (
          <RoomPad key={room.id} room={room} level={level} onSelect={onSelect} />
        ))
      )}
      {doc.objects
        .filter((object) => !object.hidden)
        .map((object) => (
          <ObjectProxy
            key={object.id}
            object={object}
            selected={selectedId === object.id}
            onSelect={onSelect}
          />
        ))}
    </group>
  );
}

/* ── Camera ────────────────────────────────────────────────────────────────── */

type OrbitHandle = {
  target: THREE.Vector3;
  update: () => void;
};

/**
 * Moves the camera to a stop, or frames the building in design mode. Reduced
 * motion turns the glide into a cut.
 */
function CameraDirector({
  doc,
  mode,
  activeStopId,
  reduceMotion,
  controls,
}: {
  doc: SceneDocument;
  mode: StudioViewMode;
  activeStopId: string | null;
  reduceMotion: boolean;
  controls: React.RefObject<OrbitHandle | null>;
}) {
  const camera = useThree((state) => state.camera);
  const bounds = useMemo(() => buildingBounds(doc), [doc]);
  const goal = useRef(new THREE.Vector3());
  const look = useRef(new THREE.Vector3());
  const animating = useRef(false);

  const stop: CameraStop | null = useMemo(
    () => doc.camera.stops.find((entry) => entry.id === activeStopId) ?? doc.camera.stops[0] ?? null,
    [doc.camera.stops, activeStopId]
  );

  // The document is re-parsed on every edit, so stop/bounds identities change
  // even when the camera has no business moving. Keep them in refs and key the
  // effect on the stop id instead, or every furniture drag would yank the view.
  const stopRef = useRef(stop);
  stopRef.current = stop;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  useEffect(() => {
    const current = stopRef.current;
    const frame = boundsRef.current;
    if (mode === "tour" && current) {
      goal.current.set(current.position[0], current.position[1], current.position[2]);
      look.current.set(current.look[0], current.look[1], current.look[2]);
    } else {
      const span = Math.max(12, Math.max(frame.size[0], frame.size[1]));
      goal.current.set(frame.center[0] + span * 0.85, span * 1.0, frame.center[1] + span * 1.15);
      look.current.set(frame.center[0], 0.8, frame.center[1]);
    }

    if (reduceMotion) {
      camera.position.copy(goal.current);
      const handle = controls.current;
      if (handle) {
        handle.target.copy(look.current);
        handle.update();
      }
      animating.current = false;
    } else {
      animating.current = true;
    }
  }, [mode, stop?.id, reduceMotion, camera, controls]);

  useFrame((_, delta) => {
    if (!animating.current) return;
    const handle = controls.current;
    // Frame-rate independent damping: a stop takes about 0.7 s whether the
    // device renders at 15 fps or 120. A fixed per-frame lerp crawls on phones.
    const t = 1 - Math.exp(-Math.min(delta, 0.1) * 6.5);
    camera.position.lerp(goal.current, t);
    if (handle) {
      handle.target.lerp(look.current, t);
      handle.update();
    } else {
      camera.lookAt(look.current);
    }
    if (camera.position.distanceTo(goal.current) < 0.03) {
      camera.position.copy(goal.current);
      animating.current = false;
    }
  });

  return null;
}

/* ── Scene ─────────────────────────────────────────────────────────────────── */

function SceneContents({
  doc,
  mode,
  quality,
  reduceMotion,
  selectedId,
  activeStopId,
  placingDef,
  onSelect,
  onPlace,
}: StudioCanvasProps) {
  const compiled = useMemo(() => compileScene(doc), [doc]);
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const sky = SKIES[doc.lighting.time] ?? SKIES.golden;
  const bounds = useMemo(() => buildingBounds(doc), [doc]);
  const span = Math.max(16, Math.max(bounds.size[0], bounds.size[1]) * 2.2);

  return (
    <>
      <color attach="background" args={[sky.sky]} />
      <fogExp2 attach="fog" args={[sky.sky, Math.max(0.002, doc.lighting.fog * 0.01)]} />
      <ProceduralEnvironment />
      <LightRig doc={doc} compiled={compiled} quality={quality} />
      <CompiledArchitecture doc={doc} mode={mode} />
      <PickingLayer
        doc={doc}
        mode={mode}
        selectedId={selectedId}
        placingDef={placingDef}
        onSelect={onSelect}
        onPlace={onPlace}
      />

      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.075}
        rotateSpeed={0.7}
        zoomSpeed={0.7}
        panSpeed={0.7}
        screenSpacePanning={false}
        minDistance={mode === "tour" ? 0.4 : 4}
        maxDistance={mode === "tour" ? 30 : span * 2.4}
        maxPolarAngle={Math.PI * 0.495}
        enablePan={mode === "design"}
      />

      <CameraDirector
        doc={doc}
        mode={mode}
        activeStopId={activeStopId}
        reduceMotion={reduceMotion}
        controls={controls as unknown as React.RefObject<OrbitHandle | null>}
      />
    </>
  );
}

export default function StudioCanvas(props: StudioCanvasProps) {
  const { doc, quality } = props;
  const dpr: [number, number] = quality === "low" ? [1, 1.35] : [1, 2];

  return (
    <Canvas
      className="h-full w-full"
      shadows={doc.lighting.shadows}
      dpr={dpr}
      camera={{ fov: doc.camera.fov, near: 0.08, far: 600, position: [14, 12, 18] }}
      gl={{
        antialias: quality === "high",
        powerPreference: "high-performance",
        alpha: false,
        preserveDrawingBuffer: false,
      }}
      onPointerMissed={() => props.onSelect(null)}
    >
      <SceneContents {...props} />
    </Canvas>
  );
}
