import { describe, expect, it } from "vitest";
import { createStarterDocument } from "@/lib/scene/defaults";
import { compileDocument, disposeCompiled } from "./compile";
import {
  QUALITY_PROFILES,
  detectQualityTier,
  resolveQualityProfile,
} from "./quality";
import {
  CROSSFADE_DURATION_MS,
  GLIDE_DURATION_MS,
  WALK_EYE_HEIGHT,
  buildWalkBounds,
  buildWalkColliders,
  computeHotspotNodes,
  easeInOutCubic,
  resolveWalkCollision,
  ringProximityOpacity,
  yawPitchFromLook,
} from "./walk";
import { disposeMaterials, estimateTextureMemoryBytes, getMaterialBase } from "@/lib/materials/lab";
import { resolveMaterial } from "@/lib/materials/library";

describe("viewer walk engine & collision", () => {
  it("uses exact roadmap timing and eye-height constants", () => {
    expect(WALK_EYE_HEIGHT).toBe(1.6);
    expect(GLIDE_DURATION_MS).toBe(700);
    expect(CROSSFADE_DURATION_MS).toBe(400);
  });

  it("eases 700 ms glides smoothly and monotonically with easeInOutCubic", () => {
    expect(easeInOutCubic(-0.2)).toBe(0);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(1.4)).toBe(1);

    let prev = -1;
    for (let i = 0; i <= 20; i++) {
      const val = easeInOutCubic(i / 20);
      expect(val).toBeGreaterThanOrEqual(prev);
      prev = val;
    }
  });

  it("fades hotspot rings out near the camera and restores opacity farther away", () => {
    expect(ringProximityOpacity(0.2)).toBe(0);
    expect(ringProximityOpacity(0.85)).toBe(0);
    expect(ringProximityOpacity(1.5)).toBeGreaterThan(0);
    expect(ringProximityOpacity(1.5)).toBeLessThan(1);
    expect(ringProximityOpacity(2.6)).toBe(1);
    expect(ringProximityOpacity(8)).toBe(1);
  });

  it("blocks solid walls while letting the walker pass cleanly through interior doors and terrace sliders", () => {
    const doc = createStarterDocument();
    const colliders = buildWalkColliders(doc, "l00");
    const bounds = buildWalkBounds(doc);

    expect(colliders.length).toBeGreaterThan(5);

    // North living wall sits at z = -4 (window sill 0.6 m): attempting to walk across z = -4 at x = -3 must stop outside the wall
    const blockedNorth = resolveWalkCollision(colliders, bounds, [-3, -4.0]);
    expect(blockedNorth[1]).toBeGreaterThan(-3.9);

    // Interior door between Living and Hall sits at [-3, 2] (width 0.9 m, sill 0): must pass through cleanly
    const throughLivingHallDoor = resolveWalkCollision(colliders, bounds, [-3, 2.0]);
    expect(throughLivingHallDoor[0]).toBeCloseTo(-3, 2);
    expect(throughLivingHallDoor[1]).toBeCloseTo(2.0, 2);

    // Interior door between Living and Bedroom sits at [0, 0.5]: must pass through cleanly
    const throughBedDoor = resolveWalkCollision(colliders, bounds, [0, 0.5]);
    expect(throughBedDoor[0]).toBeCloseTo(0, 2);
    expect(throughBedDoor[1]).toBeCloseTo(0.5, 2);

    // Terrace slider sits at [-3, 5]: must pass through cleanly onto terrace
    const throughSlider = resolveWalkCollision(colliders, bounds, [-3, 5.0]);
    expect(throughSlider[0]).toBeCloseTo(-3, 2);
    expect(throughSlider[1]).toBeCloseTo(5.0, 2);

    // Terrace balustrade sits at [-3, 7.9]: must block walking off the terrace edge
    const blockedRail = resolveWalkCollision(colliders, bounds, [-3, 7.9]);
    expect(Math.abs(blockedRail[1] - 7.9)).toBeGreaterThan(0.25);

    // Lot bounds clamp far coordinates inside the site
    const clampedLot = resolveWalkCollision(colliders, bounds, [200, -200]);
    expect(clampedLot[0]).toBeLessThanOrEqual(bounds.maxX);
    expect(clampedLot[1]).toBeGreaterThanOrEqual(bounds.minZ);
  });

  it("extracts walkable floor hotspot nodes from walk stops and skips aerial stops", () => {
    const doc = createStarterDocument();
    const nodes = computeHotspotNodes(doc, "l00");
    const stopIds = nodes.map((n) => n.stopId).filter(Boolean);

    expect(stopIds).toContain("c_entry");
    expect(stopIds).toContain("c_living");
    expect(stopIds).toContain("c_terrace");
    expect(stopIds).not.toContain("c_aerial");
    for (const node of nodes) {
      expect(node.position[1]).toBe(0);
    }
  });

  it("computes consistent yaw and clamped pitch from look target", () => {
    const straightNorth = yawPitchFromLook([0, 1.6, 0], [0, 1.6, -5]);
    expect(straightNorth.yaw).toBeCloseTo(0, 4);
    expect(straightNorth.pitch).toBeCloseTo(0, 4);

    const lookingDown = yawPitchFromLook([0, 1.6, 0], [0, -20, -0.01]);
    expect(lookingDown.pitch).toBeGreaterThanOrEqual(-1.3);
  });
});

describe("quality tiers & progressive material budgets", () => {
  it("selects low/medium/high tiers from device capability and software WebGL checks", () => {
    expect(detectQualityTier({ isSoftwareGl: true, deviceMemory: 16, hardwareConcurrency: 16 })).toBe("low");
    expect(detectQualityTier({ deviceMemory: 2, hardwareConcurrency: 8 })).toBe("low");
    expect(detectQualityTier({ deviceMemory: 8, hardwareConcurrency: 2 })).toBe("low");
    expect(detectQualityTier({ deviceMemory: 4, hardwareConcurrency: 8 })).toBe("medium");
    expect(detectQualityTier({ deviceMemory: 8, hardwareConcurrency: 6, isMobile: true })).toBe("medium");
    expect(detectQualityTier({ deviceMemory: 16, hardwareConcurrency: 12, isMobile: false })).toBe("high");
  });

  it("caps pixel ratio at 2 and disables real-time shadows on low quality", () => {
    expect(QUALITY_PROFILES.low.shadows).toBe(false);
    expect(QUALITY_PROFILES.medium.shadows).toBe(true);
    expect(QUALITY_PROFILES.high.shadows).toBe(true);

    const low = resolveQualityProfile("low", "high", 3);
    expect(low.effectiveDpr).toBe(1);
    expect(low.shadows).toBe(false);

    const med = resolveQualityProfile("auto", "medium", 3);
    expect(med.effectiveDpr).toBe(1.5);

    const high = resolveQualityProfile("high", "low", 4);
    expect(high.effectiveDpr).toBe(2);
    expect(high.shadows).toBe(true);
  });

  it("creates fast untextured base materials first and reports texture memory cleanly", () => {
    disposeMaterials();
    const spec = resolveMaterial("wood.oak.wide", {});
    const base = getMaterialBase(spec);
    expect(base.map).toBeNull();
    expect(estimateTextureMemoryBytes()).toBe(0);
    disposeMaterials();
  });

  it("compiles Penthouse VII within mobile draw-call and triangle budgets", () => {
    const doc = createStarterDocument();
    const compiled = compileDocument(doc);
    expect(compiled.stats.buffers).toBeLessThanOrEqual(45);
    expect(compiled.stats.triangles).toBeLessThanOrEqual(100_000);
    disposeCompiled(compiled);
  });
});
