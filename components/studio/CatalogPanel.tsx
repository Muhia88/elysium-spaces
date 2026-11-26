"use client";

import { useMemo, useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import { CATALOG, CATALOG_GROUPS, type CatalogEntry } from "@/lib/engine/catalog";
import { shapeArea } from "@/lib/geo/polygon";
import { resolveMaterial } from "@/lib/materials/library";
import { PALETTES, paletteOf } from "@/lib/scene/palette";
import type { SceneDocument } from "@/lib/schema/scene";
import { Badge } from "@/components/ui/Primitives";
import { ToggleField } from "./Fields";
import { cn } from "@/lib/utils";

type Tab = "catalog" | "rooms" | "style";

type Props = {
  doc: SceneDocument;
  selectedId: string | null;
  placingDef: string | null;
  onPick: (def: string) => void;
  onSelect: (id: string) => void;
  onPalette: (id: string) => void;
  onSiteToggle: (key: "pool" | "terrace" | "driveway", value: boolean) => void;
};

function swatchColors(id: string): string[] {
  const palette = paletteOf(id);
  return [
    palette.slots.wall,
    palette.slots.floorLiving,
    palette.slots.fabric,
    palette.slots.facade,
    palette.slots.accent,
  ].map((material) => resolveMaterial(material).color);
}

export function StudioCatalogPanel({
  doc,
  selectedId,
  placingDef,
  onPick,
  onSelect,
  onPalette,
  onSiteToggle,
}: Props) {
  const [tab, setTab] = useState<Tab>("catalog");
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = CATALOG.filter(
      (entry) =>
        !needle ||
        entry.label.toLowerCase().includes(needle) ||
        entry.group.toLowerCase().includes(needle) ||
        entry.id.includes(needle)
    );
    return CATALOG_GROUPS.map((group) => ({
      group,
      entries: matches.filter((entry) => entry.group === group),
    })).filter((bucket) => bucket.entries.length > 0);
  }, [query]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 border-b border-hair" role="tablist" aria-label="Studio panels">
        {(
          [
            { id: "catalog", label: "Catalog" },
            { id: "rooms", label: "Rooms" },
            { id: "style", label: "Style" },
          ] as const
        ).map((entry) => (
          <button
            key={entry.id}
            role="tab"
            aria-selected={tab === entry.id}
            onClick={() => setTab(entry.id)}
            className={cn(
              "flex-1 border-b-2 px-2 py-3 text-[9px] uppercase tracking-[0.2em] transition-colors",
              tab === entry.id
                ? "border-rosegold text-bone"
                : "border-transparent text-dim hover:text-ash"
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === "catalog" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 px-4 pb-3 pt-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" aria-hidden />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search the catalog"
                aria-label="Search catalog"
                className="w-full rounded-[2px] border border-hair bg-[#0e0e0e] py-2 pl-8 pr-3 text-[12px] text-bone placeholder:text-faint focus:border-rosegold focus:outline-none"
              />
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-dim">
              Pick a piece, then tap the floor to place it. Everything is generated —
              no downloaded models.
            </p>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
            {groups.length === 0 ? (
              <p className="px-2 py-6 text-[11px] text-dim">Nothing matches “{query}”.</p>
            ) : (
              groups.map((bucket) => (
                <section key={bucket.group} className="mb-5">
                  <h3 className="eyebrow mb-2 px-1">{bucket.group}</h3>
                  <ul className="flex flex-col gap-1">
                    {bucket.entries.map((entry) => (
                      <CatalogRow
                        key={entry.id}
                        entry={entry}
                        active={placingDef === entry.id}
                        onPick={onPick}
                      />
                    ))}
                  </ul>
                </section>
              ))
            )}
          </div>
        </div>
      ) : null}

      {tab === "rooms" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
          {doc.levels.map((level) => (
            <section key={level.id} className="mb-6">
              <div className="mb-2 flex items-baseline justify-between px-1">
                <h3 className="eyebrow">{level.name}</h3>
                <span className="num text-[10px] text-faint">+{level.elevation.toFixed(2)} m</span>
              </div>
              <ul className="flex flex-col gap-1">
                {level.rooms.map((room) => (
                  <li key={room.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(room.id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-[2px] border px-3 py-2.5 text-left transition-colors",
                        selectedId === room.id
                          ? "border-rosegold/60 bg-rosegold/10"
                          : "border-transparent hover:border-hair hover:bg-white/[0.03]"
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[12px] text-bone">{room.name}</span>
                        <span className="block text-[10px] capitalize text-dim">{room.kind.replace(/-/g, " ")}</span>
                      </span>
                      <span className="num shrink-0 text-[10px] text-ash">
                        {shapeArea(room.shape).toFixed(1)} m²
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : null}

      {tab === "style" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
          <p className="mb-3 px-1 text-[10px] leading-relaxed text-dim">
            A palette rewrites floors, walls, facade and site finishes in one undoable
            step. Colours and textures are generated on this device.
          </p>
          <ul className="flex flex-col gap-2">
            {PALETTES.map((palette) => {
              const active = doc.style.preset === palette.id;
              return (
                <li key={palette.id}>
                  <div
                    className={cn(
                      "rounded-[2px] border p-3 transition-colors",
                      active ? "border-rosegold/60 bg-rosegold/[0.07]" : "border-hair"
                    )}
                  >
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[12px] text-bone">{palette.label}</p>
                        <p className="text-[10px] leading-relaxed text-dim">{palette.blurb}</p>
                      </div>
                      {active ? (
                        <Badge tone="rose" className="shrink-0">
                          <Check className="h-2.5 w-2.5" aria-hidden /> In use
                        </Badge>
                      ) : null}
                    </div>
                    <div className="mb-2 flex gap-1" aria-hidden>
                      {swatchColors(palette.id).map((color, index) => (
                        <span
                          key={`${palette.id}-${index}`}
                          className="h-4 flex-1 rounded-[1px] border border-black/40"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => onPalette(palette.id)}
                      disabled={active}
                      className="w-full rounded-[2px] border border-hair-strong py-1.5 text-[9px] uppercase tracking-[0.2em] text-ash transition-colors hover:border-rosegold hover:text-rosegold disabled:opacity-40"
                    >
                      {active ? "Applied" : "Apply palette"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-6 flex flex-col gap-2">
            <h3 className="eyebrow px-1">Site</h3>
            <ToggleField
              label="Swimming pool"
              description="Adds coping, water and deck"
              checked={doc.site.pool.enabled}
              onChange={(value) => onSiteToggle("pool", value)}
            />
            <ToggleField
              label="Terrace"
              description="Outdoor floor and steps"
              checked={doc.site.terrace.enabled}
              onChange={(value) => onSiteToggle("terrace", value)}
            />
            <ToggleField
              label="Driveway"
              description="Approach and gate edge"
              checked={doc.site.driveway.enabled}
              onChange={(value) => onSiteToggle("driveway", value)}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CatalogRow({
  entry,
  active,
  onPick,
}: {
  entry: CatalogEntry;
  active: boolean;
  onPick: (def: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(entry.id)}
        aria-pressed={active}
        className={cn(
          "group flex w-full items-center gap-3 rounded-[2px] border px-2.5 py-2 text-left transition-colors",
          active
            ? "border-rosegold/60 bg-rosegold/10"
            : "border-transparent hover:border-hair hover:bg-white/[0.03]"
        )}
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center border border-hair text-dim transition-colors group-hover:border-hair-strong group-hover:text-bone">
          <Plus className="h-3.5 w-3.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] text-bone">{entry.label}</span>
          <span className="num block text-[10px] text-dim">
            {entry.size[0].toFixed(1)} × {entry.size[1].toFixed(1)} m
          </span>
        </span>
        {entry.exterior && !entry.interior ? <Badge tone="neutral">Out</Badge> : null}
      </button>
    </li>
  );
}
