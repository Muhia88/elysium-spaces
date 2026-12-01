export type QualityTier = "low" | "medium" | "high";
export type QualityOverride = "auto" | QualityTier;

export type QualityProfile = {
  tier: QualityTier;
  label: string;
  /** Strictly capped at <= 2 to respect mobile GPU fill-rate budgets. */
  dprMax: number;
  antialias: boolean;
  /** Disabled on low tier per viewer budget. */
  shadows: boolean;
  shadowMapSize: number;
  maxPointLights: number;
  /** Procedural PBR texture resolution (px) on each axis. */
  textureSize: 128 | 256 | 512;
  anisotropy: number;
};

export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  low: {
    tier: "low",
    label: "Low",
    dprMax: 1,
    antialias: false,
    shadows: false,
    shadowMapSize: 0,
    maxPointLights: 2,
    textureSize: 128,
    anisotropy: 1,
  },
  medium: {
    tier: "medium",
    label: "Medium",
    dprMax: 1.5,
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    maxPointLights: 5,
    textureSize: 256,
    anisotropy: 4,
  },
  high: {
    tier: "high",
    label: "High",
    dprMax: 2,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    maxPointLights: 10,
    textureSize: 512,
    anisotropy: 8,
  },
};

export type DeviceCapabilityProbe = {
  deviceMemory?: number;
  hardwareConcurrency?: number;
  isMobile?: boolean;
  isSoftwareGl?: boolean;
};

const SOFTWARE_GL_PATTERN = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

/** Detect software rasterizers (e.g. headless SwiftShader) to avoid heavy shader stalls. */
export function isSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return false;
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = ext
      ? (gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string | null)
      : (gl.getParameter(gl.RENDERER) as string | null);
    return typeof renderer === "string" && SOFTWARE_GL_PATTERN.test(renderer);
  } catch {
    return false;
  }
}

/** Probe a fresh offscreen WebGL context when available in the browser. */
export function probeBrowserCapabilities(): DeviceCapabilityProbe {
  if (typeof navigator === "undefined") return {};
  const nav = navigator as Navigator & { deviceMemory?: number };
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent ?? "");
  let isSoftwareGl = false;
  if (typeof document !== "undefined") {
    try {
      const canvas = document.createElement("canvas");
      const gl =
        (canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) as WebGL2RenderingContext | null) ??
        (canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null);
      isSoftwareGl = isSoftwareWebGL(gl);
      if (!isSoftwareGl && gl) {
        const probeCanvas = document.createElement("canvas");
        const fastGl =
          probeCanvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ??
          probeCanvas.getContext("webgl", { failIfMajorPerformanceCaveat: true });
        if (!fastGl) isSoftwareGl = true;
      }
    } catch {
      isSoftwareGl = false;
    }
  }
  return {
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    isMobile,
    isSoftwareGl,
  };
}

/** Choose a safe rendering tier from device capability signals. */
export function detectQualityTier(probe: DeviceCapabilityProbe = {}): QualityTier {
  if (probe.isSoftwareGl) return "low";

  const mem = probe.deviceMemory;
  const cores = probe.hardwareConcurrency;

  if ((typeof mem === "number" && mem <= 2) || (typeof cores === "number" && cores <= 2)) {
    return "low";
  }

  if (
    (typeof mem === "number" && mem <= 4) ||
    (typeof cores === "number" && cores <= 6) ||
    Boolean(probe.isMobile)
  ) {
    return "medium";
  }

  return "high";
}

/** Resolve the effective profile given an optional manual override and device DPR. */
export function resolveQualityProfile(
  override: QualityOverride,
  detected: QualityTier,
  devicePixelRatio = 1
): QualityProfile & { effectiveDpr: number } {
  const tier = override === "auto" ? detected : override;
  const profile = QUALITY_PROFILES[tier];
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return {
    ...profile,
    effectiveDpr: Math.min(2, Math.min(safeDpr, profile.dprMax)),
  };
}
