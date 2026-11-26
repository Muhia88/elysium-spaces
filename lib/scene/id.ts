/**
 * Small id helper. Deterministic ids belong to authored documents (see
 * lib/scene/defaults.ts); runtime-generated entities use this.
 */
export function uid(prefix = "id"): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${rand}`;
}
