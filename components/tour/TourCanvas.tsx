"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildingBounds, compileScene, type CompiledLight, type CompiledScene } from "@/lib/engine/compile";
import { QUALITY_PROFILES, type QualityProfile } from "@/lib/engine/quality";
import {
  buildWalkBounds,
  buildWalkColliders,
  computeHotspotNodes,
  type HotspotNode,
} from "@/lib/engine/walk";
import { disposeMaterials, hydrateMaterialTextures } from "@/lib/materials/lab";
import type { CameraStop, SceneDocument, TimeOfDay, Vec3 } from "@/lib/schema/scene";
import { CrossfadeArchitecture } from "@/components/studio/CrossfadeArchitecture";
import { DebugPanel, PerfProbe, type LoadStage, type PerfMetrics } from "@/components/studio/DebugPanel";
import { HotspotRings } from "@/components/studio/HotspotRings";
import {
  WalkController,
  type WalkGlideRequest,
  type WalkInitialPose,
  type WalkPoseSnapshot,
} from "@/components/studio/WalkController";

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

export type TourCanvasProps = {
  doc: SceneDocument;
  qualityProfile: QualityProfile & { effectiveDpr: number };
  reduceMotion: boolean;
  activeStopId: string | null;
  stopTrigger: number;
  initialPose: WalkInitialPose | null;
  openingGlideDurationMs?: number;
  suppressInitialStopGlide: boolean;
  skipGlideSignal: number;
  debug: boolean;
  poseRef: React.MutableRefObject<WalkPoseSnapshot | null>;
  onActiveStopChange: (stopId: string | null) => void;
  onGlideActiveChange: (active: boolean) => void;
  onDrawCallsSample?: (drawCalls: number) => void;
};

function TourSceneContents({
  doc,
  compiled,
  qualityProfile,
  reduceMotion,
  activeStopId,
  stopTrigger,
  initialPose,
  openingGlideDurationMs,
  suppressInitialStopGlide,
  skipGlideSignal,
  debug,
  textureEpoch,
  poseRef,
  onActiveStopChange,
  onGlideActiveChange,
  onPerfSample,
}: {
  doc: SceneDocument;
  compiled: CompiledScene;
  qualityProfile: QualityProfile;
  reduceMotion: boolean;
  activeStopId: string | null;
  stopTrigger: number;
  initialPose: WalkInitialPose | null;
  openingGlideDurationMs?: number;
  suppressInitialStopGlide: boolean;
  skipGlideSignal: number;
  debug: boolean;
  textureEpoch: number;
  poseRef: React.MutableRefObject<WalkPoseSnapshot | null>;
  onActiveStopChange: (stopId: string | null) => void;
  onGlideActiveChange: (active: boolean) => void;
  onPerfSample: (metrics: PerfMetrics) => void;
}) {
  const sky = SKIES[doc.lighting.time] ?? SKIES.golden;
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

  const lastStopTriggerRef = useRef(stopTrigger);
  useEffect(() => {
    if (stopTrigger === lastStopTriggerRef.current) return;
    lastStopTriggerRef.current = stopTrigger;
    if (!activeStop) return;
    glideCounterRef.current += 1;
    setGlideRequest({
      id: glideCounterRef.current,
      position: activeStop.position,
      look: activeStop.look,
      preserveOrientation: false,
    });
  }, [stopTrigger, activeStop]);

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
        mode="tour"
        reduceMotion={reduceMotion}
        textureEpoch={textureEpoch}
      />

      <HotspotRings
        nodes={hotspotNodes}
        activeStopId={activeStopId}
        visible
        onSelectNode={handleSelectHotspot}
        onFloorTravel={handleFloorTravel}
        floorElevation={floorElevation}
        pulseTarget={pulseTarget}
      />

      <WalkController
        enabled
        colliders={colliders}
        bounds={walkBounds}
        floorElevation={floorElevation}
        activeStop={activeStop}
        glideRequest={glideRequest}
        reduceMotion={reduceMotion}
        initialPose={initialPose}
        openingGlideDurationMs={openingGlideDurationMs}
        suppressInitialStopGlide={suppressInitialStopGlide}
        skipGlideSignal={skipGlideSignal}
        onGlideActiveChange={onGlideActiveChange}
        poseRef={poseRef}
      />

      <PerfProbe active={debug} onSample={onPerfSample} />
    </>
  );
}

const STAGE_LABEL: Record<LoadStage, string> = {
  poster: "Preparing dusk preview",
  geometry: "Loading architectural geometry",
  textures: "Hydrating surface finishes",
  ready: "Ready",
};

export default function TourCanvas({
  doc,
  qualityProfile,
  reduceMotion,
  activeStopId,
  stopTrigger,
  initialPose,
  openingGlideDurationMs,
  suppressInitialStopGlide,
  skipGlideSignal,
  debug,
  poseRef,
  onActiveStopChange,
  onGlideActiveChange,
  onDrawCallsSample,
}: TourCanvasProps) {
  const [loadStage, setLoadStage] = useState<LoadStage>("poster");
  const [compiled, setCompiled] = useState<CompiledScene | null>(null);
  const [textureProgress, setTextureProgress] = useState({ done: 0, total: 0 });
  const [textureEpoch, setTextureEpoch] = useState(0);
  const [perfMetrics, setPerfMetrics] = useState<PerfMetrics | null>(null);

  useEffect(() => {
    return () => {
      disposeMaterials();
    };
  }, []);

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

  const handlePerfSample = useCallback(
    (metrics: PerfMetrics) => {
      setPerfMetrics(metrics);
      onDrawCallsSample?.(metrics.drawCalls);
    },
    [onDrawCallsSample]
  );

  const safeProfile = qualityProfile ?? QUALITY_PROFILES.medium;
  const dpr = Math.min(2, Math.max(1, safeProfile.effectiveDpr || safeProfile.dprMax));
  const shadowsEnabled = safeProfile.shadows && doc.lighting.shadows;
  const posterVisible = loadStage === "poster" || !compiled;
  const startCamPos: Vec3 = initialPose?.position ?? [11, 15, 15];

  return (
    <div
      data-testid="tour-canvas"
      data-load-stage={loadStage}
      className="relative h-full w-full overflow-hidden bg-[#10141A]"
    >
      {compiled ? (
        <Canvas
          className="h-full w-full"
          shadows={shadowsEnabled}
          dpr={dpr}
          camera={{ fov: doc.camera.fov, near: 0.08, far: 600, position: startCamPos }}
          gl={{
            antialias: safeProfile.antialias,
            powerPreference: "high-performance",
            alpha: false,
            preserveDrawingBuffer: false,
          }}
        >
          <TourSceneContents
            doc={doc}
            compiled={compiled}
            qualityProfile={safeProfile}
            reduceMotion={reduceMotion}
            activeStopId={activeStopId}
            stopTrigger={stopTrigger}
            initialPose={initialPose}
            openingGlideDurationMs={openingGlideDurationMs}
            suppressInitialStopGlide={suppressInitialStopGlide}
            skipGlideSignal={skipGlideSignal}
            debug={debug}
            textureEpoch={textureEpoch}
            poseRef={poseRef}
            onActiveStopChange={onActiveStopChange}
            onGlideActiveChange={onGlideActiveChange}
            onPerfSample={handlePerfSample}
          />
        </Canvas>
      ) : null}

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
          <span className="text-[10px] uppercase tracking-[0.26em] text-[#A9814C]">{doc.name}</span>
          <p className="text-[12px] text-[#F6F3EC]">{STAGE_LABEL[loadStage]}</p>
        </div>
      </div>

      {loadStage !== "ready" ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute left-1/2 top-14 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-[2px] border border-[#A9814C]/40 bg-[#10141A]/85 px-3 py-1.5 text-[9px] uppercase tracking-[0.18em] text-[#F6F3EC] backdrop-blur-md sm:top-4"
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
