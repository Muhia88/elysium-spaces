"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Box, Check, Footprints, Redo2, Save, Share2, Sparkles, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ToolButton } from "@/components/ui/Button";
import type { StudioViewMode } from "./StudioCanvas";

type Props = {
  name: string;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  mode: StudioViewMode;
  saving: boolean;
  onRename: (name: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onShare: () => void;
  onMode: (mode: StudioViewMode) => void;
  onCopilot: () => void;
};

function ModeButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-3 py-1.5 text-[9px] uppercase tracking-[0.2em] transition-colors",
        active ? "bg-rosegold/15 text-rosegold" : "text-dim hover:text-bone"
      )}
    >
      {icon}
      <span className="hidden sm:inline">{children}</span>
    </button>
  );
}

export function StudioTopBar({
  name,
  dirty,
  canUndo,
  canRedo,
  mode,
  saving,
  onRename,
  onUndo,
  onRedo,
  onSave,
  onShare,
  onMode,
  onCopilot,
}: Props) {
  const [draft, setDraft] = useState(name);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(name);
  }, [name, editing]);

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (!next) {
      setDraft(name);
      return;
    }
    if (next !== name) onRename(next);
  };

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center gap-2 border-b border-hair bg-[#0a0a0a]/95 px-3 backdrop-blur sm:gap-4 sm:px-4">
      <Link
        href="/"
        className="flex shrink-0 items-baseline gap-2.5"
        aria-label="Elysium Spaces home"
      >
        <span className="relative grid h-6 w-6 place-items-center border border-hair-strong text-rosegold">
          <span className="text-[11px] leading-none">E</span>
          <span className="absolute -right-px -top-px h-1 w-1 bg-rosegold" />
        </span>
        <span className="hidden flex-col leading-none md:flex">
          <span className="text-[11px] uppercase tracking-[0.4em] text-bone">Elysium</span>
          <span className="mt-[3px] text-[8px] uppercase tracking-[0.42em] text-dim">Studio</span>
        </span>
      </Link>

      <div className="mx-1 h-6 w-px bg-hair" aria-hidden />

      <div className="flex min-w-0 flex-1 items-center gap-2">
        <input
          value={draft}
          aria-label="Project name"
          onChange={(event) => setDraft(event.target.value)}
          onFocus={() => setEditing(true)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              setDraft(name);
              setEditing(false);
              event.currentTarget.blur();
            }
          }}
          className="min-w-0 max-w-[220px] flex-1 truncate border border-transparent bg-transparent px-1 py-1 text-[12px] tracking-[0.04em] text-bone transition-colors hover:border-hair focus:border-rosegold focus:outline-none sm:max-w-[320px]"
        />
        <span
          className={cn(
            "hidden shrink-0 items-center gap-1.5 text-[9px] uppercase tracking-[0.2em] sm:flex",
            dirty ? "text-champagne" : "text-dim"
          )}
        >
          {dirty ? (
            <span className="h-1.5 w-1.5 rounded-full bg-champagne" aria-hidden />
          ) : (
            <Check className="h-3 w-3" aria-hidden />
          )}
          {dirty ? "Unsaved" : "Saved"}
        </span>
      </div>

      <div className="flex items-center gap-1">
        <ToolButton label="Undo" hint="Undo  ⌘Z" onClick={onUndo} disabled={!canUndo}>
          <Undo2 className="h-3.5 w-3.5" />
        </ToolButton>
        <ToolButton label="Redo" hint="Redo  ⇧⌘Z" onClick={onRedo} disabled={!canRedo}>
          <Redo2 className="h-3.5 w-3.5" />
        </ToolButton>
      </div>

      <div className="hidden items-center rounded-[2px] border border-hair sm:flex" role="group" aria-label="View mode">
        <ModeButton active={mode === "design"} onClick={() => onMode("design")} icon={<Box className="h-3.5 w-3.5" />}>
          Design
        </ModeButton>
        <span className="h-4 w-px bg-hair" aria-hidden />
        <ModeButton active={mode === "tour"} onClick={() => onMode("tour")} icon={<Footprints className="h-3.5 w-3.5" />}>
          Walk
        </ModeButton>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onCopilot}
          className="group relative hidden items-center gap-1.5 rounded-[2px] border border-hair px-2.5 py-1.5 text-[9px] uppercase tracking-[0.2em] text-dim transition-colors hover:border-champagne/40 hover:text-champagne sm:flex"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          Copilot
          <span className="border border-champagne/30 px-1 py-px text-[8px] tracking-[0.12em] text-champagne/80">
            Soon
          </span>
        </button>
        <ToolButton label="Save to this device" hint="Save" onClick={onSave} disabled={saving}>
          <Save className={cn("h-3.5 w-3.5", saving && "animate-pulse")} />
        </ToolButton>
        <ToolButton label="Copy share link" hint="Copy link" onClick={onShare}>
          <Share2 className="h-3.5 w-3.5" />
        </ToolButton>
      </div>
    </header>
  );
}
