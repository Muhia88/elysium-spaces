"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { ringProximityOpacity, type HotspotNode } from "@/lib/engine/walk";
import type { Vec3 } from "@/lib/schema/scene";

type HotspotRingsProps = {
  nodes: HotspotNode[];
  activeStopId: string | null;
  visible: boolean;
  onSelectNode: (node: HotspotNode) => void;
  onFloorTravel: (point: Vec3) => void;
  floorElevation: number;
  pulseTarget: Vec3 | null;
};

const BRASS_COLOR = new THREE.Color("#A9814C");
const PORCELAIN_COLOR = new THREE.Color("#F6F3EC");

function RingItem({
  node,
  active,
  outerGeo,
  innerGeo,
  hitGeo,
  onSelect,
}: {
  node: HotspotNode;
  active: boolean;
  outerGeo: THREE.RingGeometry;
  innerGeo: THREE.RingGeometry;
  hitGeo: THREE.CircleGeometry;
  onSelect: (node: HotspotNode) => void;
}) {
  const camera = useThree((state) => state.camera);
  const outerMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: active ? PORCELAIN_COLOR : BRASS_COLOR,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [active]
  );
  const innerMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: active ? BRASS_COLOR : PORCELAIN_COLOR,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [active]
  );
  const hitMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    []
  );

  useEffect(() => {
    return () => {
      outerMat.dispose();
      innerMat.dispose();
      hitMat.dispose();
    };
  }, [outerMat, innerMat, hitMat]);

  const groupRef = useRef<THREE.Group>(null);
  const nodeX = node.position[0];
  const nodeZ = node.position[2];

  useFrame(() => {
    const dist = Math.hypot(camera.position.x - nodeX, camera.position.z - nodeZ);
    const prox = ringProximityOpacity(dist);
    outerMat.opacity = (active ? 0.85 : 0.65) * prox;
    innerMat.opacity = (active ? 0.48 : 0.28) * prox;
    if (groupRef.current) {
      groupRef.current.visible = prox > 0.02;
    }
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    onSelect(node);
  };

  return (
    <group
      ref={groupRef}
      position={[node.position[0], node.position[1] + 0.024, node.position[2]]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <mesh geometry={outerGeo} material={outerMat} />
      <mesh geometry={innerGeo} material={innerMat} />
      <mesh
        geometry={hitGeo}
        material={hitMat}
        onClick={handleClick}
        onPointerOver={() => {
          if (typeof document !== "undefined") document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          if (typeof document !== "undefined") document.body.style.cursor = "auto";
        }}
      />
    </group>
  );
}

/**
 * Architectural floor hotspot rings + tap-to-travel floor plane.
 * Rings fade out smoothly near the camera and glide on tap/click.
 */
export function HotspotRings({
  nodes,
  activeStopId,
  visible,
  onSelectNode,
  onFloorTravel,
  floorElevation,
  pulseTarget,
}: HotspotRingsProps) {
  const outerGeo = useMemo(() => new THREE.RingGeometry(0.24, 0.285, 36), []);
  const innerGeo = useMemo(() => new THREE.RingGeometry(0.09, 0.135, 28), []);
  const hitGeo = useMemo(() => new THREE.CircleGeometry(0.45, 24), []);
  const floorGeo = useMemo(() => new THREE.PlaneGeometry(160, 160), []);
  const floorMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    []
  );
  const pulseGeo = useMemo(() => new THREE.RingGeometry(0.16, 0.22, 32), []);
  const pulseMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: PORCELAIN_COLOR,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    []
  );

  useEffect(() => {
    return () => {
      outerGeo.dispose();
      innerGeo.dispose();
      hitGeo.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      pulseGeo.dispose();
      pulseMat.dispose();
    };
  }, [outerGeo, innerGeo, hitGeo, floorGeo, floorMat, pulseGeo, pulseMat]);

  const pulseRef = useRef<THREE.Mesh>(null);
  const pulseStartRef = useRef<number>(0);
  const lastPulseKeyRef = useRef<string>("");

  useEffect(() => {
    if (!pulseTarget) return;
    const key = `${pulseTarget[0].toFixed(2)}:${pulseTarget[2].toFixed(2)}`;
    if (key !== lastPulseKeyRef.current) {
      lastPulseKeyRef.current = key;
      pulseStartRef.current = performance.now();
    }
  }, [pulseTarget]);

  useFrame(() => {
    const mesh = pulseRef.current;
    if (!mesh || !pulseTarget) return;
    const elapsed = (performance.now() - pulseStartRef.current) / 700;
    if (elapsed >= 1) {
      mesh.visible = false;
      pulseMat.opacity = 0;
      return;
    }
    mesh.visible = true;
    const scale = 0.75 + elapsed * 1.1;
    mesh.scale.set(scale, scale, 1);
    pulseMat.opacity = (1 - elapsed) * 0.8;
  });

  if (!visible) return null;

  return (
    <group>
      {/* Walkable floor plane for tap-to-travel anywhere on the level */}
      <mesh
        geometry={floorGeo}
        material={floorMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, floorElevation + 0.012, 0]}
        onClick={(event) => {
          if (event.delta > 6) return;
          event.stopPropagation();
          onFloorTravel([event.point.x, floorElevation, event.point.z]);
        }}
      />

      {nodes.map((node) => (
        <RingItem
          key={node.id}
          node={node}
          active={Boolean(node.stopId && node.stopId === activeStopId)}
          outerGeo={outerGeo}
          innerGeo={innerGeo}
          hitGeo={hitGeo}
          onSelect={onSelectNode}
        />
      ))}

      {pulseTarget ? (
        <mesh
          ref={pulseRef}
          geometry={pulseGeo}
          material={pulseMat}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[pulseTarget[0], floorElevation + 0.028, pulseTarget[2]]}
        />
      ) : null}
    </group>
  );
}
