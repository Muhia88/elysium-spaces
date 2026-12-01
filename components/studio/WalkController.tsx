"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  GLIDE_DURATION_MS,
  WALK_EYE_HEIGHT,
  easeInOutCubic,
  resolveWalkCollision,
  yawPitchFromLook,
  type WalkBounds,
  type WalkCollider,
} from "@/lib/engine/walk";
import type { CameraStop, Vec3 } from "@/lib/schema/scene";

export type WalkGlideRequest = {
  id: number;
  position: Vec3;
  look?: Vec3;
  preserveOrientation?: boolean;
  durationMs?: number;
};

export type WalkInitialPose = {
  position: Vec3;
  look?: Vec3;
  yaw?: number;
  pitch?: number;
};

export type WalkPoseSnapshot = {
  position: Vec3;
  yaw: number;
  pitch: number;
};

type WalkControllerProps = {
  enabled: boolean;
  colliders: WalkCollider[];
  bounds: WalkBounds;
  floorElevation: number;
  activeStop: CameraStop | null;
  glideRequest: WalkGlideRequest | null;
  reduceMotion: boolean;
  /** Optional starting pose before gliding to activeStop (or holding when suppressInitialStopGlide is true). */
  initialPose?: WalkInitialPose | null;
  /** Duration in ms for the initial glide from initialPose to activeStop (e.g. 2400 ms). */
  openingGlideDurationMs?: number;
  /** When true, holds initialPose on mount instead of gliding to activeStop (used for shared position links). */
  suppressInitialStopGlide?: boolean;
  /** Incrementing this counter immediately snaps an active glide to its destination. */
  skipGlideSignal?: number;
  /** Notifies parent when a glide starts or finishes/skips. */
  onGlideActiveChange?: (active: boolean) => void;
  /** Zero-GC mutable snapshot updated every frame for Share links and tests. */
  poseRef?: React.MutableRefObject<WalkPoseSnapshot | null>;
};

type GlideState = {
  active: boolean;
  isOpening: boolean;
  startMs: number;
  durationMs: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromYaw: number;
  toYaw: number;
  fromPitch: number;
  toPitch: number;
};

const WALK_SPEED = 3.4; // m/s
const LOOK_SENSITIVITY_MOUSE = 0.0038;
const LOOK_SENSITIVITY_TOUCH = 0.0052;
const MAX_PITCH = 1.28; // ~73 deg

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * First-person Walk controller:
 * - Desktop: WASD (and Up/Down arrows) movement + mouse drag look
 * - Mobile: one-finger drag look + tap-to-travel floor rings
 * - Wall collision sliding against compiled wall pieces
 * - Locked 1.6 m eye height above the active level
 * - 700 ms eased glide to stops & hotspot rings (cut if reduceMotion)
 */
export function WalkController({
  enabled,
  colliders,
  bounds,
  floorElevation,
  activeStop,
  glideRequest,
  reduceMotion,
  initialPose = null,
  openingGlideDurationMs,
  suppressInitialStopGlide = false,
  skipGlideSignal = 0,
  onGlideActiveChange,
  poseRef,
}: WalkControllerProps) {
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);

  const eyeHeight = floorElevation + WALK_EYE_HEIGHT;

  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const keysRef = useRef<Record<string, boolean>>({});
  const activePointerRef = useRef<{
    id: number;
    x: number;
    y: number;
    isTouch: boolean;
  } | null>(null);

  const glideRef = useRef<GlideState>({
    active: false,
    isOpening: false,
    startMs: 0,
    durationMs: GLIDE_DURATION_MS,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    fromYaw: 0,
    toYaw: 0,
    fromPitch: 0,
    toPitch: 0,
  });

  // Pre-allocated vectors for zero per-frame allocations
  const moveDirRef = useRef(new THREE.Vector3());
  const forwardRef = useRef(new THREE.Vector3());
  const rightRef = useRef(new THREE.Vector3());
  const eulerRef = useRef(new THREE.Euler(0, 0, 0, "YXZ"));

  const collidersRef = useRef(colliders);
  collidersRef.current = colliders;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;
  const activeStopRef = useRef(activeStop);
  activeStopRef.current = activeStop;
  const onGlideActiveChangeRef = useRef(onGlideActiveChange);
  onGlideActiveChangeRef.current = onGlideActiveChange;

  const syncPoseSnapshot = () => {
    if (!poseRef) return;
    if (!poseRef.current) {
      poseRef.current = {
        position: [camera.position.x, camera.position.y, camera.position.z],
        yaw: yawRef.current,
        pitch: pitchRef.current,
      };
    } else {
      poseRef.current.position[0] = camera.position.x;
      poseRef.current.position[1] = camera.position.y;
      poseRef.current.position[2] = camera.position.z;
      poseRef.current.yaw = yawRef.current;
      poseRef.current.pitch = pitchRef.current;
    }
  };

  const snapActiveGlideToEnd = () => {
    const g = glideRef.current;
    if (!g.active) return;
    camera.position.copy(g.toPos);
    yawRef.current = g.toYaw;
    pitchRef.current = g.toPitch;
    eulerRef.current.set(pitchRef.current, yawRef.current, 0, "YXZ");
    camera.quaternion.setFromEuler(eulerRef.current);
    g.active = false;
    g.isOpening = false;
    syncPoseSnapshot();
    onGlideActiveChangeRef.current?.(false);
  };

  const startGlide = (
    targetPos: Vec3,
    targetLook?: Vec3,
    preserveOrientation = false,
    durationMs = GLIDE_DURATION_MS,
    isOpening = false
  ) => {
    const isAerial = targetPos[1] > floorElevation + 3.2;
    const clampedXZ = isAerial
      ? [targetPos[0], targetPos[2]]
      : resolveWalkCollision(collidersRef.current, boundsRef.current, [targetPos[0], targetPos[2]]);
    const destY = isAerial ? targetPos[1] : eyeHeight;
    const dest = new THREE.Vector3(clampedXZ[0], destY, clampedXZ[1]);

    let nextYaw = yawRef.current;
    let nextPitch = pitchRef.current;
    if (!preserveOrientation && targetLook) {
      const angles = yawPitchFromLook([dest.x, dest.y, dest.z], targetLook);
      nextYaw = angles.yaw;
      nextPitch = angles.pitch;
    }

    if (reduceMotion) {
      camera.position.copy(dest);
      yawRef.current = nextYaw;
      pitchRef.current = nextPitch;
      eulerRef.current.set(pitchRef.current, yawRef.current, 0, "YXZ");
      camera.quaternion.setFromEuler(eulerRef.current);
      glideRef.current.active = false;
      glideRef.current.isOpening = false;
      syncPoseSnapshot();
      onGlideActiveChangeRef.current?.(false);
      return;
    }

    const g = glideRef.current;
    g.fromPos.copy(camera.position);
    g.toPos.copy(dest);
    g.fromYaw = yawRef.current;
    g.toYaw = g.fromYaw + shortestAngleDiff(g.fromYaw, nextYaw);
    g.fromPitch = pitchRef.current;
    g.toPitch = nextPitch;
    g.startMs = performance.now();
    g.durationMs = Math.max(16, durationMs);
    g.isOpening = isOpening;
    g.active = true;
    onGlideActiveChangeRef.current?.(true);
  };

  // Sync camera to active stop on entering Walk mode or switching stops
  const lastStopIdRef = useRef<string | null>(null);
  const wasEnabledRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      wasEnabledRef.current = false;
      glideRef.current.active = false;
      glideRef.current.isOpening = false;
      onGlideActiveChangeRef.current?.(false);
      return;
    }
    const entering = !wasEnabledRef.current;
    wasEnabledRef.current = true;

    if (entering && initialPose) {
      camera.position.set(initialPose.position[0], initialPose.position[1], initialPose.position[2]);
      if (typeof initialPose.yaw === "number" && typeof initialPose.pitch === "number") {
        yawRef.current = initialPose.yaw;
        pitchRef.current = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, initialPose.pitch));
      } else if (initialPose.look) {
        const angles = yawPitchFromLook(initialPose.position, initialPose.look);
        yawRef.current = angles.yaw;
        pitchRef.current = angles.pitch;
      }
      eulerRef.current.set(pitchRef.current, yawRef.current, 0, "YXZ");
      camera.quaternion.setFromEuler(eulerRef.current);
      syncPoseSnapshot();

      if (suppressInitialStopGlide) {
        lastStopIdRef.current = activeStopRef.current?.id ?? null;
        glideRef.current.active = false;
        glideRef.current.isOpening = false;
        onGlideActiveChangeRef.current?.(false);
        return;
      }
    }

    const stop = activeStopRef.current;
    if (stop && (entering || lastStopIdRef.current !== stop.id)) {
      lastStopIdRef.current = stop.id;
      // Snapshot current camera orientation on entry so glide is seamless
      if (entering && !initialPose) {
        eulerRef.current.setFromQuaternion(camera.quaternion, "YXZ");
        yawRef.current = eulerRef.current.y;
        pitchRef.current = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, eulerRef.current.x));
      }
      const duration = entering && openingGlideDurationMs ? openingGlideDurationMs : GLIDE_DURATION_MS;
      const isOpening = Boolean(entering && openingGlideDurationMs);
      startGlide(stop.position, stop.look, false, duration, isOpening);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, activeStop?.id]);

  // Snap active glide immediately when skipGlideSignal increments (tap/key skip during opening glide)
  const lastSkipSignalRef = useRef(skipGlideSignal);
  useEffect(() => {
    if (skipGlideSignal === lastSkipSignalRef.current) return;
    lastSkipSignalRef.current = skipGlideSignal;
    snapActiveGlideToEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipGlideSignal]);

  // Trigger 700 ms glide when user taps a hotspot ring or floor target
  const lastRequestIdRef = useRef<number>(-1);
  useEffect(() => {
    if (!enabled || !glideRequest) return;
    if (glideRequest.id === lastRequestIdRef.current) return;
    lastRequestIdRef.current = glideRequest.id;
    startGlide(
      glideRequest.position,
      glideRequest.look,
      glideRequest.preserveOrientation ?? false,
      glideRequest.durationMs ?? GLIDE_DURATION_MS,
      false
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, glideRequest]);

  // Keyboard listeners for WASD movement
  useEffect(() => {
    if (!enabled) {
      keysRef.current = {};
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      keysRef.current[event.code] = true;
    };

    const onKeyUp = (event: KeyboardEvent) => {
      keysRef.current[event.code] = false;
    };

    const onBlur = () => {
      keysRef.current = {};
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [enabled]);

  // Pointer/touch look (desktop mouse drag + mobile one-finger drag)
  useEffect(() => {
    if (!enabled) return;
    const dom = gl.domElement;
    const prevTouchAction = dom.style.touchAction;
    dom.style.touchAction = "none";

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      if (activePointerRef.current !== null) return;
      activePointerRef.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        isTouch: event.pointerType === "touch",
      };
    };

    const onPointerMove = (event: PointerEvent) => {
      const active = activePointerRef.current;
      if (!active || active.id !== event.pointerId) return;
      const dx = event.clientX - active.x;
      const dy = event.clientY - active.y;
      active.x = event.clientX;
      active.y = event.clientY;

      if (Math.abs(dx) + Math.abs(dy) > 0.2) {
        // User manually looking cancels any orientation lock from an active glide
        glideRef.current.active = false;
      }

      const sens = active.isTouch ? LOOK_SENSITIVITY_TOUCH : LOOK_SENSITIVITY_MOUSE;
      yawRef.current -= dx * sens;
      pitchRef.current = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitchRef.current - dy * sens));
    };

    const onPointerEnd = (event: PointerEvent) => {
      if (activePointerRef.current?.id === event.pointerId) {
        activePointerRef.current = null;
      }
    };

    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    return () => {
      dom.style.touchAction = prevTouchAction;
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
    };
  }, [enabled, gl]);

  useFrame((_, rawDelta) => {
    if (!enabled) return;
    const delta = Math.min(rawDelta, 0.1);
    const keys = keysRef.current;

    const fwdInput =
      (keys["KeyW"] || keys["ArrowUp"] ? 1 : 0) - (keys["KeyS"] || keys["ArrowDown"] ? 1 : 0);
    const strafeInput = (keys["KeyD"] ? 1 : 0) - (keys["KeyA"] ? 1 : 0);

    if (fwdInput !== 0 || strafeInput !== 0) {
      if (glideRef.current.active) {
        if (glideRef.current.isOpening) {
          snapActiveGlideToEnd();
        } else {
          glideRef.current.active = false;
          onGlideActiveChangeRef.current?.(false);
        }
      }
      const yaw = yawRef.current;
      forwardRef.current.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      rightRef.current.set(Math.cos(yaw), 0, -Math.sin(yaw));

      moveDirRef.current
        .set(0, 0, 0)
        .addScaledVector(forwardRef.current, fwdInput)
        .addScaledVector(rightRef.current, strafeInput);

      if (moveDirRef.current.lengthSq() > 0) {
        moveDirRef.current.normalize().multiplyScalar(WALK_SPEED * delta);
        const [nextX, nextZ] = resolveWalkCollision(
          collidersRef.current,
          boundsRef.current,
          [camera.position.x + moveDirRef.current.x, camera.position.z + moveDirRef.current.z]
        );
        camera.position.set(nextX, eyeHeight, nextZ);
      }
    } else if (glideRef.current.active) {
      const g = glideRef.current;
      const t = Math.min(1, (performance.now() - g.startMs) / g.durationMs);
      const eased = easeInOutCubic(t);
      camera.position.lerpVectors(g.fromPos, g.toPos, eased);
      yawRef.current = THREE.MathUtils.lerp(g.fromYaw, g.toYaw, eased);
      pitchRef.current = THREE.MathUtils.lerp(g.fromPitch, g.toPitch, eased);
      if (t >= 1) {
        camera.position.copy(g.toPos);
        yawRef.current = g.toYaw;
        pitchRef.current = g.toPitch;
        g.active = false;
        g.isOpening = false;
        onGlideActiveChangeRef.current?.(false);
      }
    } else if (camera.position.y <= floorElevation + 3.2) {
      // Hold eye height strictly at 1.6 m while walking
      camera.position.y = eyeHeight;
    }

    eulerRef.current.set(pitchRef.current, yawRef.current, 0, "YXZ");
    camera.quaternion.setFromEuler(eulerRef.current);
    syncPoseSnapshot();
  });

  return null;
}
