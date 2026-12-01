import { describe, expect, it } from "vitest";
import {
  OPENING_GLIDE_DURATION_MS,
  computeOpeningAerialPose,
  resolveEntryStop,
} from "@/lib/engine/walk";
import { listStaticTourIds, loadTourById } from "./loader";
import { buildTourShareUrl, parseTourShareSearch } from "./share";

describe("tour loader & share position helpers", () => {
  it("loads known static tours and returns null for unknown ids", async () => {
    const ids = listStaticTourIds();
    expect(ids).toContain("penthouse-vii");

    const tour = await loadTourById("penthouse-vii");
    expect(tour).not.toBeNull();
    expect(tour?.title).toBe("Penthouse VII");
    expect(tour?.doc.levels.length).toBeGreaterThan(0);

    const missing = await loadTourById("does-not-exist");
    expect(missing).toBeNull();
  });

  it("computes 2.4 s opening aerial vantage and entry stop", async () => {
    expect(OPENING_GLIDE_DURATION_MS).toBe(2400);
    const tour = await loadTourById("penthouse-vii");
    expect(tour).not.toBeNull();
    if (!tour) return;

    const entry = resolveEntryStop(tour.doc);
    const aerial = computeOpeningAerialPose(tour.doc);
    expect(entry?.id).toBe("c_entry");
    expect(aerial.position[1]).toBeGreaterThan(10);
  });

  it("round-trips current camera pose in share URL query params", () => {
    const url = buildTourShareUrl("https://elysiumspaces.com", "penthouse-vii", {
      position: [-2.45, 1.6, 1.35],
      yaw: 0.725,
      pitch: -0.12,
      stopId: "c_living",
      variantId: "modern-noir",
    });

    const parsed = parseTourShareSearch(new URL(url).search);
    expect(parsed).toEqual({
      position: [-2.45, 1.6, 1.35],
      yaw: 0.725,
      pitch: -0.12,
      stopId: "c_living",
      variantId: "modern-noir",
    });

    expect(parseTourShareSearch("")).toBeNull();
    expect(parseTourShareSearch("?x=invalid&z=2")).toBeNull();
  });
});
