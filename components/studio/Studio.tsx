"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Plus, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useSceneStore } from "@/store/useSceneStore";
import { CATALOG_BY_ID } from "@/lib/engine/catalog";
import { compileScene } from "@/lib/engine/compile";
import { shapePoints, pointInPoly } from "@/lib/geo/polygon";
import { paletteOf } from "@/lib/scene/palette";
import { encodeScene, saveScene } from "@/lib/scene/persistence";
import { resolveInitialSession } from "@/lib/scene/session";
import { uid } from "@/lib/scene/id";
import {
  QUALITY_PROFILES,
  detectQualityTier,
  probeBrowserCapabilities,
  resolveQualityProfile,
  type QualityOverride,
  type QualityTier,
} from "@/lib/engine/quality";
import type { SceneCommand } from "@/lib/scene/commands";
import type { StudioViewMode } from "./StudioCanvas";
import { StudioTopBar } from "./TopBar";
import { StudioCatalogPanel } from "./CatalogPanel";
import { StudioInspector } from "./Inspector";
import { StudioCameraBar } from "./CameraBar";
import { Drawer } from "@/components/ui/Overlay";
import { Badge, Spinner } from "@/components/ui/Primitives";
import { useToastStore } from "@/lib/ui/toast";
import type { SceneDocument, Vec3 } from "@/lib/schema/scene";

const StudioCanvas = dynamic(() => import("./StudioCanvas"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full w-full place-items-center bg-[#151310]">
      <div className="flex flex-col items-center gap-3">
        <Spinner />
        <p className="eyebrow">Building the model</p>
      </div>
    </div>
  ),
});

type Panel = "catalog" | "inspect" | "copilot" | null;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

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

export function Studio() {
  const doc = useSceneStore((state) => state.doc);
  const selectedId = useSceneStore((state) => state.selectedId);
  const past = useSceneStore((state) => state.past);
  const future = useSceneStore((state) => state.future);
  const lastError = useSceneStore((state) => state.lastError);
  const load = useSceneStore((state) => state.load);
  const dispatch = useSceneStore((state) => state.dispatch);
  const undo = useSceneStore((state) => state.undo);
  const redo = useSceneStore((state) => state.redo);
  const select = useSceneStore((state) => state.select);
  const clearError = useSceneStore((state) => state.clearError);

  const push = useToastStore((state) => state.push);
  const reduceMotion = useReducedMotion() ?? false;

  const [mounted, setMounted] = useState(false);
  const [mode, setMode] = useState<StudioViewMode>("design");
  const [placingDef, setPlacingDef] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [detectedTier, setDetectedTier] = useState<QualityTier>("medium");
  const [qualityOverride, setQualityOverride] = useState<QualityOverride>("auto");
  const [devicePixelRatio, setDevicePixelRatio] = useState(1);
  const [debug, setDebug] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(0);
  const [restorable, setRestorable] = useState<SceneDocument | null>(null);
  const [activeStopId, setActiveStopId] = useState<string | null>(null);
  const [stopTrigger, setStopTrigger] = useState(0);

  useEffect(() => setMounted(true), []);

  /* Device tier + ?debug telemetry flag: keep mobile 3D smooth and cap DPR <= 2. */
  useEffect(() => {
    const caps = probeBrowserCapabilities();
    setDetectedTier(detectQualityTier(caps));
    setDevicePixelRatio(window.devicePixelRatio || 1);
    const params = new URLSearchParams(window.location.search);
    setDebug(params.has("debug") && params.get("debug") !== "0" && params.get("debug") !== "false");
  }, []);

  const qualityProfile = useMemo(
    () => resolveQualityProfile(qualityOverride, detectedTier, devicePixelRatio),
    [qualityOverride, detectedTier, devicePixelRatio]
  );

  /* Resolve #doc= share link first, otherwise surface any saved IndexedDB session. */
  useEffect(() => {
    let cancelled = false;
    void resolveInitialSession({ hash: window.location.hash }).then((result) => {
      if (cancelled) return;
      if (result.shareStatus === "loaded" && result.sharedDoc) {
        load(result.sharedDoc);
        setSavedAt(0);
        setRestorable(null);
        push({ title: "Shared scene loaded", body: result.sharedDoc.name, kind: "success" });
        return;
      }
      if (result.shareStatus === "invalid") {
        push({ title: "That share link is not a valid scene", kind: "error" });
      }
      if (result.restorable) {
        setRestorable(result.restorable);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load, push]);

  const handleRestoreSession = useCallback(() => {
    if (!restorable) return;
    load(restorable);
    select(null);
    setSavedAt(restorable.updatedAt);
    setRestorable(null);
    push({ title: "Last session restored", body: restorable.name, kind: "success" });
  }, [restorable, load, select, push]);

  const handleStartFresh = useCallback(() => {
    setRestorable(null);
    push({ title: "Started fresh residence", kind: "default" });
  }, [push]);

  /* A rejected command is always surfaced, never swallowed. */
  useEffect(() => {
    if (!lastError) return;
    push({ title: "Command rejected", body: lastError, kind: "error" });
    clearError();
  }, [lastError, push, clearError]);

  /* Keep the active stop pointing at something that exists. */
  useEffect(() => {
    const stops = doc.camera.stops;
    if (stops.length === 0) {
      setActiveStopId(null);
      return;
    }
    if (activeStopId && stops.some((stop) => stop.id === activeStopId)) return;
    const start = stops.find((stop) => stop.id === doc.camera.start);
    setActiveStopId(start?.id ?? stops[0].id);
  }, [doc.camera.stops, doc.camera.start, activeStopId]);

  const stats = useMemo(() => (mounted ? compileScene(doc).stats : null), [doc, mounted]);

  const handleCommand = useCallback(
    (command: SceneCommand) => {
      dispatch(command);
    },
    [dispatch]
  );

  const handlePlace = useCallback(
    (def: string, point: Vec3) => {
      const [lotW, lotD] = doc.site.lot.size;
      const [lotX, lotZ] = doc.site.lot.center;
      const x = clamp(point[0], lotX - lotW / 2 + 0.6, lotX + lotW / 2 - 0.6);
      const z = clamp(point[2], lotZ - lotD / 2 + 0.6, lotZ + lotD / 2 - 0.6);

      let levelId = doc.levels[0]?.id ?? "l00";
      let roomId: string | undefined;
      findRoom: for (const level of doc.levels) {
        for (const room of level.rooms) {
          if (pointInPoly(shapePoints(room.shape), [x, z])) {
            levelId = level.id;
            roomId = room.id;
            break findRoom;
          }
        }
      }

      const entry = CATALOG_BY_ID.get(def);
      const id = uid("obj");
      const ok = dispatch({
        type: "placeObject",
        object: {
          id,
          def,
          name: entry?.label,
          kind: entry && !entry.interior ? "exterior" : "furniture",
          position: [x, 0, z],
          rotation: 0,
          levelId,
          roomId,
          materials: {},
          locked: false,
          hidden: false,
        },
      });

      if (ok) {
        select(id);
        setPlacingDef(null);
        setMode("design");
      }
    },
    [doc, dispatch, select]
  );

  const handleDelete = useCallback(() => {
    if (!selectedId) return;
    const stop = doc.camera.stops.find((entry) => entry.id === selectedId);
    const object = doc.objects.find((entry) => entry.id === selectedId);
    const feature = doc.features.find((entry) => entry.id === selectedId);
    const roomLevel = doc.levels.find((level) => level.rooms.some((room) => room.id === selectedId));

    if (object) {
      dispatch({ type: "deleteObject", id: object.id });
    } else if (roomLevel) {
      dispatch({ type: "room.remove", id: selectedId });
    } else if (stop) {
      dispatch({ type: "camera.stop.remove", id: stop.id });
    } else if (feature) {
      dispatch({ type: "feature.remove", id: feature.id });
    } else {
      return;
    }
    select(null);
  }, [doc, selectedId, dispatch, select]);

  const stepStop = useCallback(
    (delta: 1 | -1) => {
      const stops = doc.camera.stops;
      if (stops.length === 0) return;
      const index = stops.findIndex((stop) => stop.id === activeStopId);
      const next = stops[(index + delta + stops.length) % stops.length];
      setActiveStopId(next.id);
      setStopTrigger((v) => v + 1);
      select(next.id);
      // A camera stop is a place to stand; choosing one always enters Walk.
      setMode("tour");
    },
    [doc.camera.stops, activeStopId, select]
  );

  const applyPalette = useCallback(
    (paletteId: string) => {
      if (dispatch({ type: "applyVariant", variantId: paletteId })) {
        const palette = paletteOf(paletteId);
        push({ title: "Palette applied", body: palette.label, kind: "success" });
      }
    },
    [dispatch, push]
  );

  const toggleSite = useCallback(
    (key: "pool" | "terrace" | "driveway", value: boolean) => {
      dispatch({ type: "site.update", patch: { [key]: { enabled: value } } });
    },
    [dispatch]
  );

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await saveScene(doc);
      setSavedAt(doc.updatedAt);
      push({ title: "Saved to this device", body: doc.name, kind: "success" });
    } catch {
      push({ title: "Could not save", body: "IndexedDB is unavailable in this browser.", kind: "error" });
    } finally {
      setSaving(false);
    }
  }, [doc, push]);

  const handleShare = useCallback(async () => {
    const token = encodeScene(doc);
    const url = `${window.location.origin}/studio#doc=${token}`;
    const copied = await copyText(url);
    if (copied) {
      push({
        title: "Share link copied",
        body: `${Math.round(token.length / 1024)} KB of scene data, encoded in the link.`,
        kind: "success",
      });
    } else {
      push({
        title: "Could not reach the clipboard",
        body: "Select the address bar and copy the link manually.",
        kind: "error",
      });
    }
  }, [doc, push]);

  /* Keyboard: undo/redo, delete, escape, and stop stepping in Walk. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        handleDelete();
        return;
      }
      if (event.key === "Escape") {
        setPlacingDef(null);
        select(null);
        setPanel(null);
        return;
      }
      if (mode === "tour" && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
        event.preventDefault();
        stepStop(event.key === "ArrowRight" ? 1 : -1);
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, redo, undo, handleDelete, select, stepStop]);

  const dirty = doc.updatedAt > savedAt;
  const placingLabel = placingDef ? CATALOG_BY_ID.get(placingDef)?.label ?? placingDef : null;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-void text-bone">
      <StudioTopBar
        name={doc.name}
        dirty={dirty}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        mode={mode}
        saving={saving}
        onRename={(name) => dispatch({ type: "doc.rename", name })}
        onUndo={undo}
        onRedo={redo}
        onSave={handleSave}
        onShare={handleShare}
        onMode={(next) => {
          setMode(next);
          if (next === "tour" && activeStopId) select(activeStopId);
        }}
        onCopilot={() => setPanel("copilot")}
      />

      <div className="relative flex min-h-0 flex-1">
        <aside className="hidden w-[292px] shrink-0 border-r border-hair bg-[#080808] lg:block">
          <StudioCatalogPanel
            doc={doc}
            selectedId={selectedId}
            placingDef={placingDef}
            onPick={(def) => setPlacingDef((current) => (current === def ? null : def))}
            onSelect={select}
            onPalette={applyPalette}
            onSiteToggle={toggleSite}
          />
        </aside>

        <div className="relative min-w-0 flex-1">
          {mounted ? (
            <StudioCanvas
              doc={doc}
              mode={mode}
              qualityProfile={qualityProfile}
              reduceMotion={reduceMotion}
              selectedId={selectedId}
              activeStopId={activeStopId}
              stopTrigger={stopTrigger}
              placingDef={placingDef}
              debug={debug}
              onSelect={select}
              onPlace={handlePlace}
              onActiveStopChange={setActiveStopId}
            />
          ) : (
            <div className="grid h-full w-full place-items-center bg-[#151310]">
              <Spinner />
            </div>
          )}

          <div className="absolute left-3 top-3 z-20 flex max-w-[calc(100%-96px)] flex-wrap items-center gap-1.5 lg:max-w-none">
            {stats ? (
              <div className="pointer-events-none flex items-center gap-2 border border-hair bg-[#0a0a0a]/72 px-2 py-1 text-[9px] uppercase tracking-[0.14em] text-dim backdrop-blur">
                <span className="num">{stats.buffers} buffers</span>
                <span className="h-2.5 w-px bg-hair" aria-hidden />
                <span className="num">{(stats.triangles / 1000).toFixed(0)}k tris</span>
                <span className="hidden h-2.5 w-px bg-hair sm:block" aria-hidden />
                <span className="num hidden sm:block">{stats.lights} lights</span>
              </div>
            ) : null}

            <label className="flex items-center gap-1.5 border border-hair bg-[#0a0a0a]/80 px-2 py-1 text-[9px] uppercase tracking-[0.14em] text-dim backdrop-blur">
              <span className="hidden sm:inline">Quality</span>
              <select
                aria-label="Render quality"
                value={qualityOverride}
                onChange={(event) => setQualityOverride(event.target.value as QualityOverride)}
                className="bg-transparent text-[9px] uppercase tracking-[0.14em] text-bone focus:outline-none"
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
          </div>

          <div className="absolute right-3 top-3 z-20 flex gap-1.5 lg:hidden">
            <button
              type="button"
              onClick={() => setPanel("catalog")}
              className="flex items-center gap-1.5 border border-hair bg-[#0a0a0a]/88 px-2.5 py-2 text-[9px] uppercase tracking-[0.16em] text-ash backdrop-blur transition-colors hover:text-bone"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden /> Add
            </button>
          </div>
          <div className="absolute right-3 top-[52px] z-20 flex gap-1.5 lg:top-3 xl:hidden">
            <button
              type="button"
              onClick={() => setPanel("inspect")}
              className="flex items-center gap-1.5 border border-hair bg-[#0a0a0a]/88 px-2.5 py-2 text-[9px] uppercase tracking-[0.16em] text-dim backdrop-blur transition-colors hover:text-bone"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden /> Inspect
            </button>
          </div>

          {restorable && !placingLabel ? (
            <div className="pointer-events-none absolute inset-x-0 top-[96px] z-30 flex justify-center px-3 lg:top-14">
              <div
                role="region"
                aria-label="Saved session prompt"
                className="pointer-events-auto flex w-full max-w-[520px] flex-col gap-2.5 rounded-[2px] border border-[#A9814C]/55 bg-[#10141A]/95 px-3.5 py-3 text-[#F6F3EC] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.18em] text-[#A9814C]">
                    Saved session found
                  </p>
                  <p className="mt-0.5 truncate text-[12px] text-[#E7E0D2]">
                    {restorable.name} · saved{" "}
                    {new Date(restorable.updatedAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestoreSession}
                    className="rounded-[2px] border border-[#A9814C] bg-[#A9814C]/20 px-2.5 py-1.5 text-[9px] uppercase tracking-[0.18em] text-[#F6F3EC] transition-colors hover:bg-[#A9814C]/35"
                  >
                    Restore last session
                  </button>
                  <button
                    type="button"
                    onClick={handleStartFresh}
                    className="rounded-[2px] border border-white/15 px-2.5 py-1.5 text-[9px] uppercase tracking-[0.18em] text-[#E7E0D2]/80 transition-colors hover:border-white/35 hover:text-[#F6F3EC]"
                  >
                    Start fresh
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {placingLabel ? (
            <div className="absolute inset-x-0 top-[96px] z-20 flex justify-center px-3 lg:top-14">
              <div className="flex items-center gap-3 border border-rosegold/50 bg-[#0b0a09]/92 px-3 py-2 backdrop-blur">
                <span className="text-[10px] uppercase tracking-[0.18em] text-bone">
                  Tap the floor to place {placingLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setPlacingDef(null)}
                  aria-label="Cancel placement"
                  className="grid h-6 w-6 place-items-center border border-hair text-dim transition-colors hover:text-bone"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          ) : null}

          {mode === "tour" && !placingLabel ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-[104px] z-20 flex justify-center px-3 sm:bottom-[68px]">
              <p className="border border-hair bg-[#10141A]/80 px-2.5 py-1 text-[9px] uppercase tracking-[0.16em] text-[#E7E0D2]/80 backdrop-blur">
                Drag to look · WASD or tap floor rings to walk
              </p>
            </div>
          ) : null}

          <StudioCameraBar
            stops={doc.camera.stops}
            activeStopId={activeStopId}
            mode={mode}
            onStop={(id) => {
              setActiveStopId(id);
              setStopTrigger((v) => v + 1);
              select(id);
              setMode("tour");
            }}
            onStep={stepStop}
            onMode={setMode}
          />
        </div>

        <aside className="hidden w-[312px] shrink-0 border-l border-hair bg-[#080808] xl:block">
          <StudioInspector doc={doc} selectedId={selectedId} onDispatch={handleCommand} onSelect={select} />
        </aside>
      </div>

      <Drawer open={panel === "catalog"} onClose={() => setPanel(null)} title="Catalog" eyebrow="Add to the scene" side="bottom">
        <div className="-mx-5 -my-5 h-[52vh]">
          <StudioCatalogPanel
            doc={doc}
            selectedId={selectedId}
            placingDef={placingDef}
            onPick={(def) => {
              setPlacingDef((current) => (current === def ? null : def));
              setPanel(null);
              setMode("design");
            }}
            onSelect={(id) => {
              select(id);
              setPanel(null);
            }}
            onPalette={applyPalette}
            onSiteToggle={toggleSite}
          />
        </div>
      </Drawer>

      <Drawer open={panel === "inspect"} onClose={() => setPanel(null)} title="Inspector" eyebrow="Selection" side="bottom">
        <div className="-mx-5 -my-5 h-[54vh]">
          <StudioInspector
            doc={doc}
            selectedId={selectedId}
            onDispatch={handleCommand}
            onSelect={(id) => {
              select(id);
              if (!id) setPanel(null);
            }}
          />
        </div>
      </Drawer>

      <Drawer open={panel === "copilot"} onClose={() => setPanel(null)} title="Copilot" eyebrow="Natural-language editing" side="right">
        <div className="flex flex-col gap-4">
          <Badge tone="gold">
            <Sparkles className="h-2.5 w-2.5" aria-hidden /> Coming soon
          </Badge>
          <p className="text-[12px] leading-relaxed text-ash">
            The copilot will read the document and answer with typed scene commands —
            “swap the kitchen to japandi”, “add a pergola over the terrace”, “raise the
            bedroom ceiling to three metres”. You will see each command before it is
            applied, and every apply stays undoable.
          </p>
          <div className="border border-hair px-3 py-3">
            <p className="eyebrow mb-2">Already built</p>
            <ul className="flex flex-col gap-1.5 text-[11px] text-dim">
              <li>· The typed command layer it must target</li>
              <li>· Document validation that rejects bad edits</li>
              <li>· Atomic batches and 100-step undo</li>
            </ul>
          </div>
          <p className="text-[10px] leading-relaxed text-faint">
            Not wired to a model in this build. No API key is present in the client
            bundle, and this button will never pretend to be live.
          </p>
        </div>
      </Drawer>
    </div>
  );
}
