/**
 * Commercial packaging: plans, entitlements and usage limits.
 *
 * Upsell rules are data here (not scattered `if` statements). `planCan` is
 * the single authority consulted by the studio, tour chrome and dashboard.
 */

export type PlanId = "atelier" | "studio" | "agency" | "enterprise";

export type Capability =
  | "removeWatermark"
  | "customEmbed"
  | "panoramaTours"
  | "photoTours"
  | "glbExport"
  | "pdfSpecSheet"
  | "whiteLabel"
  | "aiCopilot"
  | "aiUnlimited"
  | "deepAnalytics"
  | "bulkImport"
  | "apiAccess"
  | "customDomain"
  | "priorityRender";

export interface PlanLimits {
  /** Published, shareable tours. -1 = unlimited */
  tours: number;
  /** Media library storage in MB. -1 = unlimited */
  mediaMb: number;
  /** Seats in the workspace */
  seats: number;
  /** Studio projects (unpublished drafts) */
  projects: number;
  /** Peak render resolution for panorama stops */
  panoramaMaxRes: number;
  /** AI copilot generations per month. -1 = unlimited */
  aiActionsMonthly: number;
}

export interface Plan {
  id: PlanId;
  name: string;
  priceMonthly: number;
  priceAnnual: number;
  tagline: string;
  bestFor: string;
  accent: "ash" | "rosegold" | "champagne" | "bone";
  featured?: boolean;
  includes: Capability[];
  limits: PlanLimits;
  bullets: string[];
}

export const PLANS: Record<PlanId, Plan> = {
  atelier: {
    id: "atelier",
    name: "Atelier",
    priceMonthly: 0,
    priceAnnual: 0,
    tagline: "For your first listing",
    bestFor: "Private sellers and agents testing the water",
    accent: "ash",
    includes: ["photoTours", "aiCopilot", "pdfSpecSheet"],
    limits: { tours: 3, mediaMb: 500, seats: 1, projects: 5, panoramaMaxRes: 2048, aiActionsMonthly: 40 },
    bullets: [
      "3 published tours, forever",
      "Parametric 3D builds + photo tours",
      "AI copilot (40 actions / month)",
      "Elysium signature end-card + watermark",
    ],
  },
  studio: {
    id: "studio",
    name: "Studio",
    priceMonthly: 49,
    priceAnnual: 490,
    tagline: "The working agent's tool",
    bestFor: "Solo agents publishing a dozen listings a month",
    accent: "rosegold",
    featured: true,
    includes: [
      "photoTours",
      "panoramaTours",
      "removeWatermark",
      "customEmbed",
      "glbExport",
      "pdfSpecSheet",
      "aiCopilot",
      "deepAnalytics",
      "priorityRender",
    ],
    limits: { tours: 40, mediaMb: 20480, seats: 2, projects: 80, panoramaMaxRes: 6144, aiActionsMonthly: 600 },
    bullets: [
      "40 published tours",
      "360° panorama + guided auto-tours",
      "Watermark removed, embed on any portal",
      "Per-stop engagement analytics",
      "Scene (GLB) + spec-sheet export",
    ],
  },
  agency: {
    id: "agency",
    name: "Agency",
    priceMonthly: 199,
    priceAnnual: 1990,
    tagline: "White-label for teams",
    bestFor: "Brokerages and developers running many brands",
    accent: "champagne",
    includes: [
      "photoTours",
      "panoramaTours",
      "removeWatermark",
      "customEmbed",
      "glbExport",
      "pdfSpecSheet",
      "aiCopilot",
      "aiUnlimited",
      "deepAnalytics",
      "bulkImport",
      "apiAccess",
      "customDomain",
      "whiteLabel",
      "priorityRender",
    ],
    limits: { tours: -1, mediaMb: 204800, seats: 12, projects: -1, panoramaMaxRes: 8192, aiActionsMonthly: -1 },
    bullets: [
      "Unlimited published tours",
      "White-label: your mark, your domain",
      "12 seats with roles + approval queue",
      "Bulk import from portal CSV/XML",
      "Unlimited AI copilot + bulk restaging",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    priceMonthly: 0,
    priceAnnual: 0,
    tagline: "Bespoke, private, at scale",
    bestFor: "Dev studios, banks, sovereign and hospitality groups",
    accent: "bone",
    includes: [
      "photoTours",
      "panoramaTours",
      "removeWatermark",
      "customEmbed",
      "glbExport",
      "pdfSpecSheet",
      "aiCopilot",
      "aiUnlimited",
      "deepAnalytics",
      "bulkImport",
      "apiAccess",
      "customDomain",
      "whiteLabel",
      "priorityRender",
    ],
    limits: { tours: -1, mediaMb: -1, seats: -1, projects: -1, panoramaMaxRes: 12288, aiActionsMonthly: -1 },
    bullets: [
      "Dedicated reconstruction GPU pool",
      "SSO / SAML, audit log, data residency",
      "On-premise or private VPC",
      "Named engineering contact + SLA",
    ],
  },
};

export const PLAN_ORDER: PlanId[] = ["atelier", "studio", "agency", "enterprise"];

/** Higher plans never lose an entitlement that a lower plan grants. */
const LADDER_CUMULATIVE: Record<PlanId, Set<Capability>> = (() => {
  const out = {} as Record<PlanId, Set<Capability>>;
  let carry = new Set<Capability>();
  for (const id of PLAN_ORDER) {
    carry = new Set<Capability>([...carry, ...PLANS[id].includes]);
    out[id] = carry;
  }
  return out;
})();

/** True when `plan` (or a lower tier's entitlement, carried upward) grants `cap`. */
export function planCan(plan: PlanId, cap: Capability): boolean {
  return LADDER_CUMULATIVE[plan].has(cap);
}

export function limitOf(plan: PlanId, key: keyof PlanLimits): number {
  return PLANS[plan].limits[key];
}

/** -1 means unlimited, which must never render as "-1" in the UI. */
export function formatLimit(value: number, unit?: "mb"): string {
  if (value === -1) return "Unlimited";
  if (unit === "mb") return value >= 1024 ? `${Math.round(value / 1024)} GB` : `${value} MB`;
  return value.toLocaleString();
}

export interface UsageSnapshot {
  tours: number;
  mediaMb: number;
  seats: number;
  projects: number;
  aiActionsThisMonth: number;
}

export const EMPTY_USAGE: UsageSnapshot = {
  tours: 0,
  mediaMb: 0,
  seats: 1,
  projects: 0,
  aiActionsThisMonth: 0,
};

export interface UsageRow {
  label: string;
  used: number;
  cap: number;
  unit?: "mb";
}

export function usageRows(usage: UsageSnapshot, plan: PlanId): UsageRow[] {
  const l = PLANS[plan].limits;
  return [
    { label: "Published tours", used: usage.tours, cap: l.tours },
    { label: "Studio projects", used: usage.projects, cap: l.projects },
    { label: "Media library", used: usage.mediaMb, cap: l.mediaMb, unit: "mb" },
    { label: "Seats", used: usage.seats, cap: l.seats },
    { label: "AI actions this month", used: usage.aiActionsThisMonth, cap: l.aiActionsMonthly },
  ];
}

/** 0..1, or 0 when unlimited. Over-cap is allowed to exceed 1 for the bar. */
export function usageRatio(used: number, cap: number): number {
  if (cap === -1) return 0;
  return cap <= 0 ? 1 : used / cap;
}

/** Why an action is blocked, phrased as an upsell rather than an error. */
export function gateMessage(plan: PlanId, cap: Capability): string | null {
  if (planCan(plan, cap)) return null;
  const needed = PLAN_ORDER.find((p) => PLANS[p].includes.includes(cap));
  const names: Record<Capability, string> = {
    removeWatermark: "Removing the Elysium signature",
    customEmbed: "Embedding on portals",
    panoramaTours: "360° panorama stops",
    photoTours: "Photo tours",
    glbExport: "Scene (GLB) export",
    pdfSpecSheet: "Spec-sheet export",
    whiteLabel: "White-label branding",
    aiCopilot: "The AI copilot",
    aiUnlimited: "Unlimited AI actions",
    deepAnalytics: "Per-stop analytics",
    bulkImport: "Bulk import",
    apiAccess: "API access",
    customDomain: "A custom domain",
    priorityRender: "Priority rendering",
  };
  return `${names[cap]} is available on ${needed ? PLANS[needed].name : "a higher plan"}.`;
}

/** True when publishing/creating one more is allowed by the plan limit. */
export function withinLimit(used: number, cap: number): boolean {
  return cap === -1 || used < cap;
}

export function priceLabel(plan: PlanId, annual = false): string {
  const p = PLANS[plan];
  if (plan === "enterprise") return "On request";
  if (p.priceMonthly === 0) return "Free";
  const v = annual ? Math.round(p.priceAnnual / 12) : p.priceMonthly;
  return `$${v}`;
}


