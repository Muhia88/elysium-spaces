"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { disposeCompiled, type CompiledGeometry, type CompiledScene } from "@/lib/engine/compile";
import { CROSSFADE_DURATION_MS } from "@/lib/engine/walk";
import { getMaterialBase } from "@/lib/materials/lab";
import type { StudioViewMode } from "./StudioCanvas";

type CrossfadeArchitectureProps = {
  compiled: CompiledScene;
  mode: StudioViewMode;
  reduceMotion: boolean;
  /** Bumped when progressive textures finish hydrating so shared materials refresh cleanly. */
  textureEpoch: number;
};

type FadeSlot = {
  entry: CompiledGeometry;
  material: THREE.MeshPhysicalMaterial;
  targetOpacity: number;
};

type ActiveCrossfade = {
  startMs: number;
  outgoingScene: CompiledScene;
  outgoingSlots: FadeSlot[];
  incomingSlots: Map<string, FadeSlot>;
};

const skipRaycast = () => undefined;

function entryKey(entry: CompiledGeometry, index: number): string {
  return `${entry.materialId}|${entry.layer}|${index}`;
}

function bucketFingerprint(entry: CompiledGeometry): string {
  const pos = entry.geometry.getAttribute("position");
  const count = pos ? pos.count : 0;
  if (!entry.geometry.boundingBox) entry.geometry.computeBoundingBox();
  const b = entry.geometry.boundingBox;
  const boxSig = b
    ? `${b.min.x.toFixed(3)},${b.min.y.toFixed(3)},${b.min.z.toFixed(3)}:${b.max.x.toFixed(3)},${b.max.y.toFixed(3)},${b.max.z.toFixed(3)}`
    : "empty";
  const first = count > 0 ? `${pos.getX(0).toFixed(3)},${pos.getY(0).toFixed(3)},${pos.getZ(0).toFixed(3)}` : "0";
  const midIdx = Math.floor(count / 2);
  const mid = count > 1 ? `${pos.getX(midIdx).toFixed(3)},${pos.getY(midIdx).toFixed(3)},${pos.getZ(midIdx).toFixed(3)}` : "0";
  return `${entry.materialId}|${entry.layer}|${count}|${boxSig}|${first}|${mid}|${entry.sources.join(",")}`;
}

function makeFadeMaterial(base: THREE.MeshPhysicalMaterial, initialOpacity: number, isOutgoing: boolean): THREE.MeshPhysicalMaterial {
  const cloned = base.clone();
  cloned.transparent = true;
  cloned.opacity = initialOpacity;
  if (isOutgoing) cloned.depthWrite = false;
  cloned.needsUpdate = true;
  return cloned;
}

/**
 * Renders compiled architecture and furniture with a 400 ms cross-fade whenever
 * furniture or surface materials are edited, while keeping unchanged structural
 * geometry opaque and disposing outgoing GPU buffers cleanly.
 */
export function CrossfadeArchitecture({
  compiled,
  mode,
  reduceMotion,
  textureEpoch,
}: CrossfadeArchitectureProps) {
  void textureEpoch;

  const committedRef = useRef<CompiledScene | null>(null);
  const [fade, setFade] = useState<ActiveCrossfade | null>(null);
  const fadeRef = useRef<ActiveCrossfade | null>(null);
  fadeRef.current = fade;

  const disposeFade = (active: ActiveCrossfade | null, disposeOutgoing = true) => {
    if (!active) return;
    active.outgoingSlots.forEach((slot) => slot.material.dispose());
    active.incomingSlots.forEach((slot) => slot.material.dispose());
    if (disposeOutgoing) disposeCompiled(active.outgoingScene);
  };

  useEffect(() => {
    const prev = committedRef.current;
    if (!prev) {
      committedRef.current = compiled;
      return;
    }
    if (prev === compiled) return;

    // Clean up any in-progress transition before starting a new one.
    if (fadeRef.current) {
      const prior = fadeRef.current;
      disposeFade(prior, prior.outgoingScene !== prev);
      fadeRef.current = null;
      setFade(null);
    }

    committedRef.current = compiled;

    if (reduceMotion) {
      disposeCompiled(prev);
      return;
    }

    const prevMap = new Map<string, { entry: CompiledGeometry; sig: string }>();
    prev.geometries.forEach((entry, idx) => {
      prevMap.set(entryKey(entry, idx), { entry, sig: bucketFingerprint(entry) });
    });

    const nextMap = new Map<string, { entry: CompiledGeometry; sig: string }>();
    compiled.geometries.forEach((entry, idx) => {
      nextMap.set(entryKey(entry, idx), { entry, sig: bucketFingerprint(entry) });
    });

    const outgoingSlots: FadeSlot[] = [];
    for (const [key, item] of prevMap.entries()) {
      const matching = nextMap.get(key);
      if (!matching || matching.sig !== item.sig) {
        const base = getMaterialBase(item.entry.material);
        const targetOpacity = item.entry.material.opacity;
        outgoingSlots.push({
          entry: item.entry,
          material: makeFadeMaterial(base, targetOpacity, true),
          targetOpacity,
        });
      }
    }

    const incomingSlots = new Map<string, FadeSlot>();
    for (const [key, item] of nextMap.entries()) {
      const matching = prevMap.get(key);
      if (!matching || matching.sig !== item.sig) {
        const base = getMaterialBase(item.entry.material);
        const targetOpacity = item.entry.material.opacity;
        incomingSlots.set(key, {
          entry: item.entry,
          material: makeFadeMaterial(base, 0, false),
          targetOpacity,
        });
      }
    }

    if (outgoingSlots.length === 0 && incomingSlots.size === 0) {
      disposeCompiled(prev);
      return;
    }

    setFade({
      startMs: performance.now(),
      outgoingScene: prev,
      outgoingSlots,
      incomingSlots,
    });
  }, [compiled, reduceMotion]);

  // Final cleanup on unmount
  useEffect(() => {
    return () => {
      if (fadeRef.current) {
        disposeFade(fadeRef.current, true);
        fadeRef.current = null;
      }
      if (committedRef.current) {
        disposeCompiled(committedRef.current);
        committedRef.current = null;
      }
    };
  }, []);

  useFrame(() => {
    const active = fadeRef.current;
    if (!active) return;

    const elapsed = performance.now() - active.startMs;
    const t = Math.min(1, elapsed / CROSSFADE_DURATION_MS);
    const eased = t * t * (3 - 2 * t);

    for (let i = 0; i < active.outgoingSlots.length; i++) {
      const slot = active.outgoingSlots[i];
      slot.material.opacity = slot.targetOpacity * (1 - eased);
    }
    active.incomingSlots.forEach((slot) => {
      slot.material.opacity = slot.targetOpacity * eased;
    });

    if (t >= 1) {
      fadeRef.current = null;
      setFade(null);
      disposeFade(active, true);
    }
  });

  const entries = useMemo(() => {
    const list = compiled.geometries.map((entry, idx) => ({ entry, key: entryKey(entry, idx) }));
    return mode === "design" ? list.filter((item) => item.entry.layer !== "roof") : list;
  }, [compiled, mode]);

  const outgoingEntries = useMemo(() => {
    if (!fade) return [];
    return mode === "design"
      ? fade.outgoingSlots.filter((slot) => slot.entry.layer !== "roof")
      : fade.outgoingSlots;
  }, [fade, mode]);

  return (
    <group>
      {entries.map(({ entry, key }) => {
        const fadingIn = fade?.incomingSlots.get(key);
        const mat = fadingIn ? fadingIn.material : getMaterialBase(entry.material);
        return (
          <mesh
            key={key}
            geometry={entry.geometry}
            material={mat}
            castShadow={entry.role === "opaque"}
            receiveShadow={entry.role === "opaque"}
            raycast={skipRaycast}
          />
        );
      })}

      {outgoingEntries.map((slot, index) => (
        <mesh
          key={`out-${slot.entry.materialId}-${slot.entry.layer}-${index}`}
          geometry={slot.entry.geometry}
          material={slot.material}
          raycast={skipRaycast}
        />
      ))}
    </group>
  );
}
