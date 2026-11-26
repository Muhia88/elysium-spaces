"use client";

import { ChevronLeft, ChevronRight, Footprints, Box } from "lucide-react";
import type { CameraStop } from "@/lib/schema/scene";
import { cn } from "@/lib/utils";
import type { StudioViewMode } from "./StudioCanvas";

type Props = {
  stops: CameraStop[];
  activeStopId: string | null;
  mode: StudioViewMode;
  onStop: (id: string) => void;
  onStep: (delta: 1 | -1) => void;
  onMode: (mode: StudioViewMode) => void;
};

export function StudioCameraBar({ stops, activeStopId, mode, onStop, onStep, onMode }: Props) {
  const index = Math.max(0, stops.findIndex((stop) => stop.id === activeStopId));

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-3 pb-3">
      {stops.length > 0 ? (
        <div className="pointer-events-auto flex w-full max-w-[720px] items-center gap-1 border border-hair bg-[#0a0a0a]/88 px-1.5 py-1.5 backdrop-blur">
          <button
            type="button"
            onClick={() => onStep(-1)}
            aria-label="Previous camera stop"
            className="grid h-8 w-8 shrink-0 place-items-center text-dim transition-colors hover:text-bone"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto" role="tablist" aria-label="Camera stops">
            {stops.map((stop, position) => {
              const active = stop.id === activeStopId;
              return (
                <button
                  key={stop.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onStop(stop.id)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 border px-2.5 py-1.5 text-[9px] uppercase tracking-[0.16em] transition-colors",
                    active
                      ? "border-rosegold/70 bg-rosegold/15 text-rosegold"
                      : "border-transparent text-dim hover:border-hair hover:text-bone"
                  )}
                >
                  <span className="num text-[8px] text-faint">{String(position + 1).padStart(2, "0")}</span>
                  {stop.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onStep(1)}
            aria-label="Next camera stop"
            className="grid h-8 w-8 shrink-0 place-items-center text-dim transition-colors hover:text-bone"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <span className="num hidden shrink-0 border-l border-hair px-2 text-[9px] text-faint sm:block">
            {stops.length === 0 ? "0 / 0" : `${index + 1} / ${stops.length}`}
          </span>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => onMode(mode === "tour" ? "design" : "tour")}
        aria-pressed={mode === "tour"}
        className="pointer-events-auto flex items-center gap-2 border border-hair bg-[#0a0a0a]/88 px-3 py-1.5 text-[9px] uppercase tracking-[0.2em] text-ash backdrop-blur transition-colors hover:border-hair-strong hover:text-bone sm:hidden"
      >
        {mode === "tour" ? <Box className="h-3.5 w-3.5" aria-hidden /> : <Footprints className="h-3.5 w-3.5" aria-hidden />}
        {mode === "tour" ? "Design mode" : "Walk the tour"}
      </button>
    </div>
  );
}
