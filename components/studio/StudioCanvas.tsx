"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildingBounds, compileScene, type CompiledLight, type CompiledScene } from "@/lib/engine/compile";
import { dimensionsFor } from "@/lib/engine/catalog";
import {
  QUALITY_PROFILES,
  type QualityProfile,
} from "@/lib/engine/quality";
import {
  buildWalkBounds,
  buildWalkColliders,
  computeHotspotNodes,
  GLIDE_DURATION_MS,
  easeInOutCubic,
  type HotspotNode,
} from "@/lib/engine/walk";
import { shapePoints } from "@/lib/geo/polygon";
import { disposeMaterials, hydrateMaterialTextures } from "@/lib/materials/lab";
import type { CameraStop, Level, Room, SceneDocument, SceneObject, TimeOfDay, Vec3 } from "@/lib/schema/scene";
import { CrossfadeArchitecture } from "./CrossfadeArchitecture";
import { DebugPanel, PerfProbe, type LoadStage, type PerfMetrics } from "./DebugPanel";
import { HotspotRings } from "./HotspotRings";
import { WalkController, type WalkGlideRequest } from "./WalkController";

/**
 * The Studio viewport.
 *
 * One rule drives the whole file: the document is the only input. `compileScene`
 * turns it into merged, world-space buffers; this component dresses them with
 * progressive procedural materials, adds a light rig and picking proxies, and
 * never mutates the document itself. Every edit is reported upwards as a
 * callback so the store can run it through the command layer.
 *
 * Budget & progressive loading:
 * - Stage 1 (poster): blurred architectural dusk backdrop paints immediately.
 * - Stage 2 (geometry): scene compiles and renders with untextured PBR bases.
 * - Stage 3 (textures): procedural CanvasTextures hydrate frame-by-frame.
 * - DPR capped at <= 2, real-time shadows disabled on low tier, zero-GC frames.
 */

export type StudioViewMode = "design" | "tour";
export type Quality = "low" | "medium" | "high";

export type StudioCanvasProps = {
  doc: SceneDocument;
  mode: StudioViewMode;
  qualityProfile: QualityProfile & { effectiveDpr: number };
  reduceMotion: boolean;
  selectedId: string | null;
  activeStopId: string | null;
  stopTrigger: number;
  /** Catalog def armed for placement, or null. */
  placingDef: string | null;
  debug: boolean;
  onSelect: (id: string | null) => void;
  onPlace: (def: string, position: Vec3) => void;
  onActiveStopChange: (stopId: string | null) => void;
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
  qualityProfile,
}: {
  doc: SceneDocument;
  compiled: CompiledScene;
  qualityProfile: QualityProfile;
}) {
  const sky = SKIES[doc.lighting.time] ?? SKIES.golden;
  const bounds = useMemo(() => buildingBounds(doc), [doc]);
  const span = Math.max(24, bounds.size[0] + bounds.size[1]);
  const centre: Vec3 = [bounds.center[0], 0, bounds.center[1]];
  const lights = useMemo(
    () => capLights(compiled.lights, qualityProfile.maxPointLights),
    [compiled.lights, qualityProfile.maxPointLights]
  );

  const shadowSize = span * 1.4;
  const shadowsEnabled = qualityProfile.shadows && doc.lighting.shadows;
  const mapRes = Math.max(512, qualityProfile.shadowMapSize || 512);

  return (
    <>
      <hemisphereLight args={[sky.hemi, "#2a2622", sky.ambient]} />
      <ambientLight intensity={sky.ambient * 0.55} />

      <directionalLight
        position={[centre[0] + span * 0.7, span * 0.9, centre[2] + span * 0.55]}
        color={sky.sun}
        intensity={sky.sunIntensity * (1 - doc.lighting.interiorMix * 0.35)}
        castShadow={shadowsEnabled}
        shadow-mapSize={[mapRes, mapRes]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.025}
        shadow-camera-left={-shadowSize}
        shadow-camera-right={shadowSize}
        shadow-camera-top={shadowSize}
        shadow-camera-bottom={-shadowSize}
        shadow-camera-near={0.5}
        shadow-camera-far={span * 4}
      />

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

/* ── Picking (Design mode only) ────────────────────────────────────────────── */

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
  const outline = useMemo(() => {
    const box = new THREE.BoxGeometry(dims.w * 1.03, dims.h * 1.03, dims.d * 1.03);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
  }, [dims.w, dims.h, dims.d]);

  useEffect(() => {
    return () => {
      outline.dispose();
    };
  }, [outline]);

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
          <lineBasicMaterial color="#A9814C" transparent opacity={0.92} />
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

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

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

/* ── Design mode camera framing ────────────────────────────────────────────── */

type OrbitHandle = {
  target: THREE.Vector3;
  update: () => void;
};

function DesignCameraDirector({
  doc,
  active,
  reduceMotion,
  controls,
}: {
  doc: SceneDocument;
  active: boolean;
  reduceMotion: boolean;
  controls: React.RefObject<OrbitHandle | null>;
}) {
  const camera = useThree((state) => state.camera);
  const bounds = useMemo(() => buildingBounds(doc), [doc]);
  const fromPos = useRef(new THREE.Vector3());
  const fromLook = useRef(new THREE.Vector3());
  const goal = useRef(new THREE.Vector3());
  const look = useRef(new THREE.Vector3());
  const startMs = useRef(0);
  const animating = useRef(false);

  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  useEffect(() => {
    if (!active) {
      animating.current = false;
      return;
    }
    const frame = boundsRef.current;
    const span = Math.max(12, Math.max(frame.size[0], frame.size[1]));
    goal.current.set(frame.center[0] + span * 0.85, span * 1.0, frame.center[1] + span * 1.15);
    look.current.set(frame.center[0], 0.8, frame.center[1]);

    if (reduceMotion) {
      camera.position.copy(goal.current);
      const handle = controls.current;
      if (handle) {
        handle.target.copy(look.current);
        handle.update();
      } else {
        camera.lookAt(look.current);
      }
      animating.current = false;
    } else {
      fromPos.current.copy(camera.position);
      if (controls.current) fromLook.current.copy(controls.current.target);
      else fromLook.current.copy(look.current);
      startMs.current = performance.now();
      animating.current = true;
    }
  }, [active, reduceMotion, camera, controls]);

  useFrame(() => {
    if (!active || !animating.current) return;
    const t = Math.min(1, (performance.now() - startMs.current) / GLIDE_DURATION_MS);
    const eased = easeInOutCubic(t);
    camera.position.lerpVectors(fromPos.current, goal.current, eased);
    const handle = controls.current;
    if (handle) {
      handle.target.lerpVectors(fromLook.current, look.current, eased);
      handle.update();
    } else {
      camera.lookAt(look.current);
    }
    if (t >= 1) {
      camera.position.copy(goal.current);
      animating.current = false;
    }
  });

  return null;
}

/* ── Scene contents ────────────────────────────────────────────────────────── */

function SceneContents({
  doc,
  compiled,
  mode,
  qualityProfile,
  reduceMotion,
  selectedId,
  activeStopId,
  stopTrigger,
  placingDef,
  debug,
  textureEpoch,
  onSelect,
  onPlace,
  onActiveStopChange,
  onPerfSample,
}: {
  doc: SceneDocument;
  compiled: CompiledScene;
  mode: StudioViewMode;
  qualityProfile: QualityProfile;
  reduceMotion: boolean;
  selectedId: string | null;
  activeStopId: string | null;
  stopTrigger: number;
  placingDef: string | null;
  debug: boolean;
  textureEpoch: number;
  onSelect: (id: string | null) => void;
  onPlace: (def: string, position: Vec3) => void;
  onActiveStopChange: (stopId: string | null) => void;
  onPerfSample: (metrics: PerfMetrics) => void;
}) {
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const sky = SKIES[doc.lighting.time] ?? SKIES.golden;
  const bounds = useMemo(() => buildingBounds(doc), [doc]);
  const span = Math.max(16, Math.max(bounds.size[0], bounds.size[1]) * 2.2);

  const floorElevation = doc.levels[0]?.elevation ?? 0;
  const colliders = useMemo(() => buildWalkColliders(doc, doc.levels[0]?.id), [doc]);
  const walkBounds = useMemo(() => buildWalkBounds(doc), [doc]);
  const hotspotNodes = useMemo(() => computeHotspotNodes(doc, doc.levels[0]?.id), [doc]);

  const activeStop: CameraStop | null = useMemo(
    () => doc.camera.stops.find((entry) => entry.id === activeStopId) ?? doc.camera.stops[0] ?? null,
    [doc.camera.stops, activeStopId]
  );

  const [glideRequest, setGlideRequest] = useState<WalkGlideRequest | null>(null);
  const [pulseTarget, setPulseTarget] = useState<Vec3 | null>(null);
  const glideCounterRef = useRef(0);

  // Re-trigger glide when user explicitly clicks a stop in CameraBar even if already selected
  const lastStopTriggerRef = useRef(stopTrigger);
  useEffect(() => {
    if (stopTrigger === lastStopTriggerRef.current) return;
    lastStopTriggerRef.current = stopTrigger;
    if (mode !== "tour" || !activeStop) return;
    glideCounterRef.current += 1;
    setGlideRequest({
      id: glideCounterRef.current,
      position: activeStop.position,
      look: activeStop.look,
      preserveOrientation: false,
    });
  }, [stopTrigger, mode, activeStop]);

  const handleSelectHotspot = useCallback(
    (node: HotspotNode) => {
      glideCounterRef.current += 1;
      setPulseTarget(node.position);
      setGlideRequest({
        id: glideCounterRef.current,
        position: node.position,
        look: node.look,
        preserveOrientation: !node.look,
      });
      if (node.stopId) onActiveStopChange(node.stopId);
    },
    [onActiveStopChange]
  );

  const handleFloorTravel = useCallback((point: Vec3) => {
    glideCounterRef.current += 1;
    setPulseTarget(point);
    setGlideRequest({
      id: glideCounterRef.current,
      position: point,
      preserveOrientation: true,
    });
  }, []);

  return (
    <>
      <color attach="background" args={[sky.sky]} />
      <fogExp2 attach="fog" args={[sky.sky, Math.max(0.002, doc.lighting.fog * 0.01)]} />
      <ProceduralEnvironment />
      <LightRig doc={doc} compiled={compiled} qualityProfile={qualityProfile} />
      <CrossfadeArchitecture
        compiled={compiled}
        mode={mode}
        reduceMotion={reduceMotion}
        textureEpoch={textureEpoch}
      />

      <PickingLayer
        doc={doc}
        mode={mode}
        selectedId={selectedId}
        placingDef={placingDef}
        onSelect={onSelect}
        onPlace={onPlace}
      />

      <HotspotRings
        nodes={hotspotNodes}
        activeStopId={activeStopId}
        visible={mode === "tour" && placingDef === null}
        onSelectNode={handleSelectHotspot}
        onFloorTravel={handleFloorTravel}
        floorElevation={floorElevation}
        pulseTarget={pulseTarget}
      />

      {mode === "design" ? (
        <>
          <OrbitControls
            ref={controls}
            makeDefault
            enableDamping
            dampingFactor={0.075}
            rotateSpeed={0.7}
            zoomSpeed={0.7}
            panSpeed={0.7}
            screenSpacePanning={false}
            minDistance={4}
            maxDistance={span * 2.4}
            maxPolarAngle={Math.PI * 0.495}
            enablePan
          />
          <DesignCameraDirector
            doc={doc}
            active
            reduceMotion={reduceMotion}
            controls={controls as unknown as React.RefObject<OrbitHandle | null>}
          />
        </>
      ) : (
        <WalkController
          enabled
          colliders={colliders}
          bounds={walkBounds}
          floorElevation={floorElevation}
          activeStop={activeStop}
          glideRequest={glideRequest}
          reduceMotion={reduceMotion}
        />
      )}

      <PerfProbe active={debug} onSample={onPerfSample} />
    </>
  );
}

/* ── Root progressive viewport ─────────────────────────────────────────────── */

const STAGE_LABEL: Record<LoadStage, string> = {
  poster: "Preparing dusk preview",
  geometry: "Loading architectural geometry",
  textures: "Hydrating surface finishes",
  ready: "Ready",
};

export default function StudioCanvas(props: StudioCanvasProps) {
  const { doc, qualityProfile, debug } = props;

  const [loadStage, setLoadStage] = useState<LoadStage>("poster");
  const [compiled, setCompiled] = useState<CompiledScene | null>(null);
  const [textureProgress, setTextureProgress] = useState({ done: 0, total: 0 });
  const [textureEpoch, setTextureEpoch] = useState(0);
  const [perfMetrics, setPerfMetrics] = useState<PerfMetrics | null>(null);

  // Dispose cached procedural materials on viewport unmount
  useEffect(() => {
    return () => {
      disposeMaterials();
    };
  }, []);

  // Stage 1 (poster) -> Stage 2 (geometry): yield a frame so the blurred poster paints first
  useEffect(() => {
    if (compiled) {
      const next = compileScene(doc);
      setCompiled(next);
      return;
    }

    let cancelled = false;
    const raf = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const next = compileScene(doc);
      setCompiled(next);
      setLoadStage("geometry");
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  // Stage 2 (geometry) -> Stage 3 (textures) -> Ready: progressive async CanvasTexture synthesis
  useEffect(() => {
    if (!compiled) return;
    const controller = new AbortController();
    const specs = compiled.geometries.map((g) => g.material);

    setLoadStage((prev) => (prev === "poster" ? "geometry" : "textures"));

    const timer = window.setTimeout(() => {
      if (controller.signal.aborted) return;
      void hydrateMaterialTextures(specs, {
        size: qualityProfile.textureSize,
        anisotropy: qualityProfile.anisotropy,
        signal: controller.signal,
        onProgress: (done, total) => {
          if (controller.signal.aborted) return;
          setTextureProgress({ done, total });
        },
      }).then(() => {
        if (controller.signal.aborted) return;
        setTextureEpoch((v) => v + 1);
        setLoadStage("ready");
      });
    }, 32);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [compiled, qualityProfile.textureSize, qualityProfile.anisotropy]);

  const safeProfile = qualityProfile ?? QUALITY_PROFILES.medium;
  const dpr = Math.min(2, Math.max(1, safeProfile.effectiveDpr || safeProfile.dprMax));
  const shadowsEnabled = safeProfile.shadows && doc.lighting.shadows;
  const posterVisible = loadStage === "poster" || !compiled;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#10141A]">
      {compiled ? (
        <Canvas
          className="h-full w-full"
          shadows={shadowsEnabled}
          dpr={dpr}
          camera={{ fov: doc.camera.fov, near: 0.08, far: 600, position: [14, 12, 18] }}
          gl={{
            antialias: safeProfile.antialias,
            powerPreference: "high-performance",
            alpha: false,
            preserveDrawingBuffer: false,
          }}
          onPointerMissed={() => {
            if (props.mode === "design") props.onSelect(null);
          }}
        >
          <SceneContents
            doc={doc}
            compiled={compiled}
            mode={props.mode}
            qualityProfile={safeProfile}
            reduceMotion={props.reduceMotion}
            selectedId={props.selectedId}
            activeStopId={props.activeStopId}
            stopTrigger={props.stopTrigger}
            placingDef={props.placingDef}
            debug={debug}
            textureEpoch={textureEpoch}
            onSelect={props.onSelect}
            onPlace={props.onPlace}
            onActiveStopChange={props.onActiveStopChange}
            onPerfSample={setPerfMetrics}
          />
        </Canvas>
      ) : null}

      {/* Stage 1 blurred architectural dusk poster overlay */}
      <div
        aria-hidden={!posterVisible}
        className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-500 ${
          posterVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <div
          className="absolute inset-0 scale-105 blur-xl"
          style={{
            background:
              "radial-gradient(circle at 68% 28%, rgba(169,129,76,0.34), transparent 45%), radial-gradient(circle at 26% 72%, rgba(47,76,70,0.42), transparent 52%), linear-gradient(155deg, #10141A 0%, #1d2229 52%, #12151a 100%)",
          }}
        />
        <div className="absolute inset-x-0 bottom-24 flex flex-col items-center gap-2 px-4 text-center">
          <span className="text-[10px] uppercase tracking-[0.26em] text-[#A9814C]">
            {doc.name}
          </span>
          <p className="text-[12px] text-[#F6F3EC]">{STAGE_LABEL[loadStage]}</p>
        </div>
      </div>

      {/* Clear progressive loading status indicator */}
      {loadStage !== "ready" ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute left-1/2 top-3 z-25 flex -translate-x-1/2 items-center gap-2.5 rounded-[2px] border border-[#A9814C]/40 bg-[#10141A]/85 px-3 py-1.5 text-[9px] uppercase tracking-[0.18em] text-[#F6F3EC] backdrop-blur-md"
        >
          <span className="h-2 w-2 animate-pulse bg-[#A9814C]" aria-hidden />
          <span>{STAGE_LABEL[loadStage]}</span>
          {loadStage === "textures" && textureProgress.total > 0 ? (
            <span className="num text-[#E7E0D2]/70">
              {textureProgress.done}/{textureProgress.total}
            </span>
          ) : null}
        </div>
      ) : null}

      {debug ? (
        <DebugPanel
          metrics={perfMetrics}
          tier={safeProfile.tier}
          dpr={dpr}
          shadows={shadowsEnabled}
          loadStage={loadStage}
          textureProgress={textureProgress}
        />
      ) : null}
    </div>
  );
}
