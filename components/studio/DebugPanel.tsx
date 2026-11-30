"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { estimateTextureMemoryBytes } from "@/lib/materials/lab";
import type { QualityTier } from "@/lib/engine/quality";

export type LoadStage = "poster" | "geometry" | "textures" | "ready";

export type PerfMetrics = {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  gpuTextures: number;
  textureMemBytes: number;
};

/**
 * Lightweight frame telemetry sampler living inside `<Canvas>` and emitting
 * snapshots every 250 ms when `?debug` is active. Zero allocations in `useFrame`.
 */
export function PerfProbe({
  active,
  onSample,
}: {
  active: boolean;
  onSample: (metrics: PerfMetrics) => void;
}) {
  const gl = useThree((state) => state.gl);
  const framesRef = useRef(0);
  const lastSampleRef = useRef(typeof performance !== "undefined" ? performance.now() : 0);

  useFrame(() => {
    if (!active) return;
    framesRef.current += 1;
    const now = performance.now();
    const elapsed = now - lastSampleRef.current;
    if (elapsed < 250) return;

    const fps = Math.round((framesRef.current * 1000) / elapsed);
    const frameMs = Number((elapsed / framesRef.current).toFixed(1));
    framesRef.current = 0;
    lastSampleRef.current = now;

    onSample({
      fps,
      frameMs,
      drawCalls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      gpuTextures: gl.info.memory.textures,
      textureMemBytes: estimateTextureMemoryBytes(),
    });
  });

  return null;
}

/** On-screen performance panel rendered when `?debug` query parameter is present. */
export function DebugPanel({
  metrics,
  tier,
  dpr,
  shadows,
  loadStage,
  textureProgress,
}: {
  metrics: PerfMetrics | null;
  tier: QualityTier;
  dpr: number;
  shadows: boolean;
  loadStage: LoadStage;
  textureProgress: { done: number; total: number };
}) {
  const memMb = metrics ? (metrics.textureMemBytes / (1024 * 1024)).toFixed(2) : "0.00";

  return (
    <aside
      aria-label="Performance diagnostics"
      className="pointer-events-none absolute bottom-[136px] left-3 z-30 w-[236px] rounded-[2px] border border-[#A9814C]/40 bg-[#10141A]/90 px-3 py-2.5 text-[10px] text-[#F6F3EC] backdrop-blur-md sm:bottom-[72px]"
    >
      <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5">
        <span className="uppercase tracking-[0.2em] text-[#A9814C]">Perf Debug</span>
        <span className="uppercase tracking-[0.14em] text-[#E7E0D2]/70">{loadStage}</span>
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[10px]">
        <div>
          <dt className="text-[8px] uppercase tracking-[0.16em] text-[#E7E0D2]/55">FPS</dt>
          <dd className={metrics && metrics.fps < 30 ? "text-[#d97777]" : "text-[#F6F3EC]"}>
            {metrics ? `${metrics.fps} (${metrics.frameMs} ms)` : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-[8px] uppercase tracking-[0.16em] text-[#E7E0D2]/55">Draw calls</dt>
          <dd className="text-[#F6F3EC]">{metrics ? metrics.drawCalls : "—"}</dd>
        </div>
        <div>
          <dt className="text-[8px] uppercase tracking-[0.16em] text-[#E7E0D2]/55">Tex memory</dt>
          <dd className="text-[#F6F3EC]">{memMb} MB</dd>
        </div>
        <div>
          <dt className="text-[8px] uppercase tracking-[0.16em] text-[#E7E0D2]/55">GPU textures</dt>
          <dd className="text-[#F6F3EC]">{metrics ? metrics.gpuTextures : "—"}</dd>
        </div>
        <div>
          <dt className="text-[8px] uppercase tracking-[0.16em] text-[#E7E0D2]/55">Quality / DPR</dt>
          <dd className="uppercase text-[#E7E0D2]">
            {tier} · {dpr.toFixed(2)}x
          </dd>
        </div>
        <div>
          <dt className="text-[8px] uppercase tracking-[0.16em] text-[#E7E0D2]/55">Shadows</dt>
          <dd className="text-[#E7E0D2]">{shadows ? "On" : "Off"}</dd>
        </div>
      </dl>

      {textureProgress.total > 0 && loadStage !== "ready" ? (
        <div className="mt-2 border-t border-white/10 pt-1.5 text-[9px] text-[#E7E0D2]/75">
          Hydrating finishes: {textureProgress.done} / {textureProgress.total}
        </div>
      ) : null}
    </aside>
  );
}
