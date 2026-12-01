import type { Vec3 } from "@/lib/schema/scene";

export type TourCameraPose = {
  position: Vec3;
  yaw: number;
  pitch: number;
  stopId?: string | null;
  variantId?: string | null;
};

function roundNum(value: number, decimals = 3): string {
  return Number(value.toFixed(decimals)).toString();
}

function parseFinite(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Build a share URL that opens `/tour/[id]` at the viewer's current position
 * and look orientation (plus optional active finish preset).
 */
export function buildTourShareUrl(origin: string, tourId: string, pose: TourCameraPose): string {
  const params = new URLSearchParams();
  params.set("x", roundNum(pose.position[0], 2));
  params.set("y", roundNum(pose.position[1], 2));
  params.set("z", roundNum(pose.position[2], 2));
  params.set("yaw", roundNum(pose.yaw, 3));
  params.set("pitch", roundNum(pose.pitch, 3));
  if (pose.stopId) params.set("stop", pose.stopId);
  if (pose.variantId) params.set("variant", pose.variantId);
  return `${origin}/tour/${encodeURIComponent(tourId)}?${params.toString()}`;
}

/**
 * Parse camera pose parameters from `window.location.search`.
 * Returns null if coordinates are absent or invalid.
 */
export function parseTourShareSearch(search: string): TourCameraPose | null {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const x = parseFinite(params.get("x"));
  const y = parseFinite(params.get("y"));
  const z = parseFinite(params.get("z"));
  const yaw = parseFinite(params.get("yaw"));
  const pitch = parseFinite(params.get("pitch"));
  const stopId = params.get("stop");
  const variantId = params.get("variant");

  if (x === null || z === null) return null;
  return {
    position: [x, y ?? 1.6, z],
    yaw: yaw ?? 0,
    pitch: Math.max(-1.3, Math.min(1.3, pitch ?? 0)),
    stopId: stopId || null,
    variantId: variantId || null,
  };
}
