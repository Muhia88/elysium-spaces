"use client";

import { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Footprints, Palette, Share2, Undo2 } from "lucide-react";
import type { CameraStop } from "@/lib/schema/scene";
import { PALETTES } from "@/lib/scene/palette";
import { resolveMaterial } from "@/lib/materials/library";
import { cn } from "@/lib/utils";

type TourDockProps = {
  stops: CameraStop[];
  activeStopId: string | null;
  activePreset: string;
  canUndo: boolean;
  openingGliding: boolean;
  onWalk: () => void;
  onStop: (stopId: string) => void;
  onStep: (delta: 1 | -1) => void;
  onSwapPalette: (paletteId: string) => void;
  onUndo: () => void;
  onShare: () => void;
};

function swatchColors(paletteId: string): string[] {
  const palette = PALETTES.find((p) => p.id === paletteId) ?? PALETTES[0];
  return [palette.slots.wall, palette.slots.floorLiving, palette.slots.fabric, palette.slots.accent].map(
    (id) => resolveMaterial(id).color
  );
}

export function TourDock({
  stops,
  activeStopId,
  activePreset,
  canUndo,
  openingGliding,
  onWalk,
  onStop,
  onStep,
  onSwapPalette,
  onUndo,
  onShare,
}: TourDockProps) {
  const [swapsOpen, setSwapsOpen] = useState(false);
  const walkStops = stops.filter((s) => s.kind !== "aerial");
  const visibleStops = walkStops.length > 0 ? walkStops : stops;

  useEffect(() => {
    if (!swapsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSwapsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [swapsOpen]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 px-3 pb-3">
      {swapsOpen ? (
        <section
          aria-label="Finish palettes"
          className="pointer-events-auto w-full max-w-[540px] rounded-[2px] border border-white/15 bg-[#10141A]/92 p-3 text-[#F6F3EC] backdrop-blur-md"
        >
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
            <div>
              <p className="text-[9px] uppercase tracking-[0.2em] text-[#A9814C]">Finish palette</p>
              <p className="text-[11px] text-[#E7E0D2]/80">Preview finishes across floors, walls and joinery</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                aria-label="Undo finish swap"
                className="flex items-center gap-1 rounded-[2px] border border-white/15 px-2.5 py-1.5 text-[9px] uppercase tracking-[0.16em] text-[#E7E0D2] transition-colors hover:border-[#A9814C] hover:text-[#F6F3EC] disabled:opacity-35"
              >
                <Undo2 className="h-3 w-3" aria-hidden />
                Undo
              </button>
              <button
                type="button"
                onClick={() => setSwapsOpen(false)}
                className="rounded-[2px] border border-white/15 px-2.5 py-1.5 text-[9px] uppercase tracking-[0.16em] text-[#E7E0D2]/70 transition-colors hover:text-[#F6F3EC]"
              >
                Done
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {PALETTES.map((palette) => {
              const active = activePreset === palette.id;
              return (
                <button
                  key={palette.id}
                  type="button"
                  onClick={() => onSwapPalette(palette.id)}
                  disabled={active}
                  aria-pressed={active}
                  className={cn(
                    "flex flex-col gap-1.5 rounded-[2px] border px-2.5 py-2 text-left transition-colors",
                    active
                      ? "border-[#A9814C] bg-[#A9814C]/18 text-[#F6F3EC]"
                      : "border-white/12 bg-white/[0.02] text-[#E7E0D2] hover:border-[#A9814C]/60"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[11px]">{palette.label}</span>
                    {active ? <Check className="h-3 w-3 shrink-0 text-[#A9814C]" aria-hidden /> : null}
                  </div>
                  <div className="flex gap-1" aria-hidden>
                    {swatchColors(palette.id).map((hex, i) => (
                      <span
                        key={`${palette.id}-${i}`}
                        className="h-2.5 flex-1 rounded-[1px] border border-black/30"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {visibleStops.length > 0 ? (
        <div className="pointer-events-auto flex w-full max-w-[680px] items-center gap-1 rounded-[2px] border border-white/15 bg-[#10141A]/85 px-1.5 py-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => onStep(-1)}
            aria-label="Previous camera stop"
            className="grid h-8 w-8 shrink-0 place-items-center text-[#E7E0D2]/70 transition-colors hover:text-[#F6F3EC]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>

          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto" role="tablist" aria-label="Tour stops">
            {visibleStops.map((stop, idx) => {
              const active = stop.id === activeStopId;
              return (
                <button
                  key={stop.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onStop(stop.id)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-[2px] border px-2.5 py-1.5 text-[9px] uppercase tracking-[0.16em] transition-colors",
                    active
                      ? "border-[#A9814C]/75 bg-[#A9814C]/18 text-[#F6F3EC]"
                      : "border-transparent text-[#E7E0D2]/65 hover:border-white/15 hover:text-[#F6F3EC]"
                  )}
                >
                  <span className="num text-[8px] text-[#A9814C]">{String(idx + 1).padStart(2, "0")}</span>
                  {stop.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onStep(1)}
            aria-label="Next camera stop"
            className="grid h-8 w-8 shrink-0 place-items-center text-[#E7E0D2]/70 transition-colors hover:text-[#F6F3EC]"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ) : null}

      <nav
        aria-label="Tour dock"
        className="pointer-events-auto flex w-full max-w-[440px] items-center justify-between gap-1.5 rounded-[2px] border border-white/15 bg-[#10141A]/90 p-1.5 text-[#F6F3EC] backdrop-blur-md"
      >
        <button
          type="button"
          onClick={onWalk}
          aria-pressed={!openingGliding}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-[2px] border border-[#A9814C]/65 bg-[#A9814C]/18 px-3 py-2 text-[10px] uppercase tracking-[0.16em] text-[#F6F3EC] transition-colors hover:bg-[#A9814C]/28"
        >
          <Footprints className="h-3.5 w-3.5 text-[#A9814C]" aria-hidden />
          <span>Walk</span>
        </button>

        <button
          type="button"
          onClick={() => setSwapsOpen((open) => !open)}
          aria-expanded={swapsOpen}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-[2px] border px-3 py-2 text-[10px] uppercase tracking-[0.16em] transition-colors",
            swapsOpen
              ? "border-[#A9814C]/75 bg-[#A9814C]/18 text-[#F6F3EC]"
              : "border-white/15 text-[#E7E0D2] hover:border-[#A9814C]/55 hover:text-[#F6F3EC]"
          )}
        >
          <Palette className="h-3.5 w-3.5 text-[#A9814C]" aria-hidden />
          <span>Finishes</span>
        </button>

        {canUndo ? (
          <button
            type="button"
            onClick={onUndo}
            aria-label="Undo change"
            className="flex items-center justify-center gap-1 rounded-[2px] border border-white/15 px-2.5 py-2 text-[10px] uppercase tracking-[0.16em] text-[#E7E0D2] transition-colors hover:border-[#A9814C]/60 hover:text-[#F6F3EC]"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Undo</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onShare}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-[2px] border border-white/15 px-3 py-2 text-[10px] uppercase tracking-[0.16em] text-[#E7E0D2] transition-colors hover:border-[#A9814C]/60 hover:text-[#F6F3EC]"
        >
          <Share2 className="h-3.5 w-3.5 text-[#A9814C]" aria-hidden />
          <span>Share</span>
        </button>
      </nav>
    </div>
  );
}
