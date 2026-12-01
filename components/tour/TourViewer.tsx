"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, SkipForward } from "lucide-react";
import {
  QUALITY_PROFILES,
  detectQualityTier,
  probeBrowserCapabilities,
  resolveQualityProfile,
  type QualityOverride,
  type QualityTier,
} from "@/lib/engine/quality";
import {
  OPENING_GLIDE_DURATION_MS,
  computeOpeningAerialPose,
  resolveEntryStop,
} from "@/lib/engine/walk";
import { applyCommand, parseCommand, type SceneCommand } from "@/lib/scene/commands";
import { paletteOf } from "@/lib/scene/palette";
import type { SceneDocument } from "@/lib/schema/scene";
import type { TourEntry } from "@/lib/tour/loader";
import { buildTourShareUrl, parseTourShareSearch } from "@/lib/tour/share";
import { useToastStore } from "@/lib/ui/toast";
import type { WalkInitialPose, WalkPoseSnapshot } from "@/components/studio/WalkController";
import { TourDock } from "./TourDock";

const TourCanvas = dynamic(() => import("./TourCanvas"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full w-full place-items-center bg-[#10141A]">
      <p className="text-[10px] uppercase tracking-[0.22em] text-[#A9814C]">Loading tour</p>
    </div>
  ),
});

export type TourDebugApi = {
  getCamera: () => { x: number; y: number; z: number; yaw: number; pitch: number } | null;
  isGliding: () => boolean;
  getDrawCalls: () => number | null;
  getActivePreset: () => string;
  getUndoDepth: () => number;
};

declare global {
  interface Window {
    __ELYSIUM_TOUR__?: TourDebugApi;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

export function TourViewer({ tour }: { tour: TourEntry }) {
  const pushToast = useToastStore((state) => state.push);
  const reduceMotion = usePrefersReducedMotion();

  const [doc, setDoc] = useState<SceneDocument>(tour.doc);
  const [past, setPast] = useState<SceneCommand[]>([]);
  const [mounted, setMounted] = useState(false);
  const [detectedTier, setDetectedTier] = useState<QualityTier>("medium");
  const [qualityOverride, setQualityOverride] = useState<QualityOverride>("auto");
  const [devicePixelRatio, setDevicePixelRatio] = useState(1);
  const [debug, setDebug] = useState(false);

  const entryStop = useMemo(() => resolveEntryStop(doc), [doc]);
  const [activeStopId, setActiveStopId] = useState<string | null>(() => entryStop?.id ?? null);
  const [stopTrigger, setStopTrigger] = useState(0);

  const [initialPose, setInitialPose] = useState<WalkInitialPose | null>(null);
  const [suppressInitialStopGlide, setSuppressInitialStopGlide] = useState(false);
  const [openingGlideDurationMs, setOpeningGlideDurationMs] = useState<number | undefined>(
    OPENING_GLIDE_DURATION_MS
  );
  const [openingGliding, setOpeningGliding] = useState(false);
  const [skipGlideSignal, setSkipGlideSignal] = useState(0);
  const [lastShareUrl, setLastShareUrl] = useState<string>("");

  const poseRef = useRef<WalkPoseSnapshot | null>(null);
  const drawCallsRef = useRef<number | null>(null);
  const glidingRef = useRef(false);

  useEffect(() => {
    const caps = probeBrowserCapabilities();
    setDetectedTier(detectQualityTier(caps));
    setDevicePixelRatio(window.devicePixelRatio || 1);

    const params = new URLSearchParams(window.location.search);
    setDebug(params.has("debug") && params.get("debug") !== "0" && params.get("debug") !== "false");

    const sharedPose = parseTourShareSearch(window.location.search);
    const mqReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let baseDoc = tour.doc;
    if (sharedPose?.variantId && sharedPose.variantId !== baseDoc.style.preset) {
      const parsed = parseCommand({ type: "applyVariant", variantId: sharedPose.variantId });
      if (parsed.ok) {
        const applied = applyCommand(baseDoc, parsed.command);
        if (applied.ok) {
          baseDoc = applied.doc;
          setDoc(baseDoc);
        }
      }
    }

    if (sharedPose) {
      setInitialPose({
        position: sharedPose.position,
        yaw: sharedPose.yaw,
        pitch: sharedPose.pitch,
      });
      setSuppressInitialStopGlide(true);
      setOpeningGlideDurationMs(undefined);
      setOpeningGliding(false);
      glidingRef.current = false;
      if (sharedPose.stopId) setActiveStopId(sharedPose.stopId);
    } else if (mqReduced) {
      const entry = resolveEntryStop(baseDoc);
      setInitialPose(entry ? { position: entry.position, look: entry.look } : null);
      setSuppressInitialStopGlide(true);
      setOpeningGlideDurationMs(undefined);
      setOpeningGliding(false);
      glidingRef.current = false;
    } else {
      const aerial = computeOpeningAerialPose(baseDoc);
      setInitialPose({ position: aerial.position, look: aerial.look });
      setSuppressInitialStopGlide(false);
      setOpeningGlideDurationMs(OPENING_GLIDE_DURATION_MS);
      setOpeningGliding(true);
      glidingRef.current = true;
    }

    setMounted(true);
  }, [tour.doc]);

  const qualityProfile = useMemo(
    () => resolveQualityProfile(qualityOverride, detectedTier, devicePixelRatio),
    [qualityOverride, detectedTier, devicePixelRatio]
  );

  const skipOpeningGlide = useCallback(() => {
    if (!glidingRef.current) return;
    glidingRef.current = false;
    setOpeningGliding(false);
    setSuppressInitialStopGlide(true);
    setOpeningGlideDurationMs(undefined);
    if (entryStop) {
      setInitialPose({ position: entryStop.position, look: entryStop.look });
    }
    setSkipGlideSignal((n) => n + 1);
  }, [entryStop]);

  /* Skip the 2.4 s aerial-to-front-door glide on any tap or key press. */
  useEffect(() => {
    if (!openingGliding) return;
    const onKey = () => skipOpeningGlide();
    const onPointer = () => skipOpeningGlide();
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("pointerdown", onPointer, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("pointerdown", onPointer, { capture: true });
    };
  }, [openingGliding, skipOpeningGlide]);

  const dispatchCommand = useCallback(
    (command: SceneCommand): boolean => {
      const parsed = parseCommand(command);
      if (!parsed.ok) {
        pushToast({ title: "Edit rejected", body: parsed.error, kind: "error" });
        return false;
      }
      const result = applyCommand(doc, parsed.command);
      if (!result.ok) {
        pushToast({ title: "Edit rejected", body: result.error, kind: "error" });
        return false;
      }
      setDoc(result.doc);
      setPast((prev) => [...prev, result.inverse].slice(-50));
      return true;
    },
    [doc, pushToast]
  );

  const handleSwapPalette = useCallback(
    (variantId: string) => {
      if (dispatchCommand({ type: "applyVariant", variantId })) {
        const palette = paletteOf(variantId);
        pushToast({ title: "Finish updated", body: palette.label, kind: "success" });
      }
    },
    [dispatchCommand, pushToast]
  );

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const inverse = past[past.length - 1];
    const result = applyCommand(doc, inverse);
    if (!result.ok) {
      pushToast({ title: "Could not undo", body: result.error, kind: "error" });
      return;
    }
    setDoc(result.doc);
    setPast((prev) => prev.slice(0, -1));
    pushToast({ title: "Change undone", kind: "default" });
  }, [doc, past, pushToast]);

  /* Cmd/Ctrl+Z undo shortcut for finish swaps. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo]);

  const selectStop = useCallback(
    (stopId: string) => {
      skipOpeningGlide();
      setActiveStopId(stopId);
      setStopTrigger((v) => v + 1);
    },
    [skipOpeningGlide]
  );

  const stepStop = useCallback(
    (delta: 1 | -1) => {
      const walkStops = doc.camera.stops.filter((s) => s.kind !== "aerial");
      const list = walkStops.length > 0 ? walkStops : doc.camera.stops;
      if (list.length === 0) return;
      const index = Math.max(0, list.findIndex((s) => s.id === activeStopId));
      const next = list[(index + delta + list.length) % list.length];
      selectStop(next.id);
    },
    [doc.camera.stops, activeStopId, selectStop]
  );

  const handleWalk = useCallback(() => {
    if (glidingRef.current) {
      skipOpeningGlide();
      return;
    }
    const targetStop =
      doc.camera.stops.find((s) => s.id === activeStopId && s.kind !== "aerial") ??
      resolveEntryStop(doc);
    if (targetStop) {
      setActiveStopId(targetStop.id);
      setStopTrigger((v) => v + 1);
    }
  }, [doc, activeStopId, skipOpeningGlide]);

  const handleShare = useCallback(async () => {
    const currentPose = poseRef.current ?? {
      position: entryStop?.position ?? [0, 1.6, 0],
      yaw: 0,
      pitch: 0,
    };
    const url = buildTourShareUrl(window.location.origin, tour.id, {
      position: currentPose.position,
      yaw: currentPose.yaw,
      pitch: currentPose.pitch,
      stopId: activeStopId,
      variantId: doc.style.preset !== tour.doc.style.preset ? doc.style.preset : null,
    });
    setLastShareUrl(url);
    const copied = await copyText(url);
    if (copied) {
      pushToast({
        title: "Tour link copied",
        body: "Opens directly at your current position.",
        kind: "success",
      });
    } else {
      pushToast({
        title: "Share link ready",
        body: "Clipboard access was blocked; copy from the address bar.",
        kind: "default",
      });
    }
  }, [tour.id, tour.doc.style.preset, doc.style.preset, activeStopId, entryStop, pushToast]);

  const handleGlideActiveChange = useCallback((active: boolean) => {
    glidingRef.current = active;
    if (!active) setOpeningGliding(false);
  }, []);

  const handleDrawCallsSample = useCallback((drawCalls: number) => {
    drawCallsRef.current = drawCalls;
  }, []);

  /* Read-only test & diagnostics handle with zero per-frame React state updates. */
  useEffect(() => {
    window.__ELYSIUM_TOUR__ = {
      getCamera: () => {
        const snap = poseRef.current;
        if (!snap) return null;
        return {
          x: snap.position[0],
          y: snap.position[1],
          z: snap.position[2],
          yaw: snap.yaw,
          pitch: snap.pitch,
        };
      },
      isGliding: () => glidingRef.current,
      getDrawCalls: () => drawCallsRef.current,
      getActivePreset: () => doc.style.preset,
      getUndoDepth: () => past.length,
    };
    return () => {
      delete window.__ELYSIUM_TOUR__;
    };
  }, [doc.style.preset, past.length]);

  return (
    <div
      data-testid="tour-viewer"
      data-glide-state={openingGliding ? "gliding" : "ready"}
      data-active-preset={doc.style.preset}
      data-undo-depth={past.length}
      data-last-share-url={lastShareUrl}
      className="relative h-[100dvh] w-full overflow-hidden bg-[#10141A] text-[#F6F3EC]"
    >
      {mounted ? (
        <TourCanvas
          doc={doc}
          qualityProfile={qualityProfile}
          reduceMotion={reduceMotion}
          activeStopId={activeStopId}
          stopTrigger={stopTrigger}
          initialPose={initialPose}
          openingGlideDurationMs={openingGlideDurationMs}
          suppressInitialStopGlide={suppressInitialStopGlide}
          skipGlideSignal={skipGlideSignal}
          debug={debug}
          poseRef={poseRef}
          onActiveStopChange={setActiveStopId}
          onGlideActiveChange={handleGlideActiveChange}
          onDrawCallsSample={handleDrawCallsSample}
        />
      ) : (
        <div className="grid h-full w-full place-items-center bg-[#10141A]" />
      )}

      {/* Minimal top header */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="pointer-events-auto flex min-w-0 items-center gap-2.5 rounded-[2px] border border-white/15 bg-[#10141A]/85 px-3 py-2 backdrop-blur-md">
          <Link
            href="/"
            aria-label="Back to Elysium Spaces"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-[2px] border border-white/15 text-[#E7E0D2] transition-colors hover:border-[#A9814C] hover:text-[#F6F3EC]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate font-serif text-[15px] leading-tight text-[#F6F3EC] sm:text-[17px]">
              {doc.name}
            </h1>
            <p className="truncate text-[10px] uppercase tracking-[0.16em] text-[#E7E0D2]/70">
              {tour.location} · {paletteOf(doc.style.preset).label}
            </p>
          </div>
        </div>

        <label className="pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-[2px] border border-white/15 bg-[#10141A]/85 px-2.5 py-2 text-[9px] uppercase tracking-[0.14em] text-[#E7E0D2]/80 backdrop-blur-md">
          <span className="hidden sm:inline">Quality</span>
          <select
            aria-label="Render quality"
            value={qualityOverride}
            onChange={(event) => setQualityOverride(event.target.value as QualityOverride)}
            className="bg-transparent text-[9px] uppercase tracking-[0.14em] text-[#F6F3EC] focus:outline-none"
          >
            <option value="auto" className="bg-[#10141A] text-[#F6F3EC]">
              Auto ({QUALITY_PROFILES[detectedTier].label})
            </option>
            <option value="low" className="bg-[#10141A] text-[#F6F3EC]">
              Low
            </option>
            <option value="medium" className="bg-[#10141A] text-[#F6F3EC]">
              Medium
            </option>
            <option value="high" className="bg-[#10141A] text-[#F6F3EC]">
              High
            </option>
          </select>
        </label>
      </header>

      {openingGliding ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-[132px] z-30 flex justify-center px-3">
          <button
            type="button"
            onClick={skipOpeningGlide}
            data-testid="skip-glide-button"
            className="pointer-events-auto flex items-center gap-2 rounded-[2px] border border-[#A9814C]/65 bg-[#10141A]/90 px-3 py-1.5 text-[10px] uppercase tracking-[0.16em] text-[#F6F3EC] backdrop-blur-md transition-colors hover:border-[#A9814C]"
          >
            <SkipForward className="h-3 w-3 text-[#A9814C]" aria-hidden />
            <span>Approaching entrance · Tap or press any key to skip</span>
          </button>
        </div>
      ) : null}

      <TourDock
        stops={doc.camera.stops}
        activeStopId={activeStopId}
        activePreset={doc.style.preset}
        canUndo={past.length > 0}
        openingGliding={openingGliding}
        onWalk={handleWalk}
        onStop={selectStop}
        onStep={stepStop}
        onSwapPalette={handleSwapPalette}
        onUndo={handleUndo}
        onShare={handleShare}
      />
    </div>
  );
}
