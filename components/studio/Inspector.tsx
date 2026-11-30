"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, Flag, Trash2 } from "lucide-react";
import { dimensionsFor, CATALOG_BY_ID } from "@/lib/engine/catalog";
import { shapeArea } from "@/lib/geo/polygon";
import { MATERIALS, MATERIAL_GROUPS } from "@/lib/materials/library";
import { floorArea, RoomKind } from "@/lib/schema/scene";
import type { SceneCommand } from "@/lib/scene/commands";
import type { SceneDocument, SceneObject } from "@/lib/schema/scene";
import { uid } from "@/lib/scene/id";
import { Badge } from "@/components/ui/Primitives";
import { NumberField, SelectField, TextField } from "./Fields";
import { resolveTarget, targetLabel } from "@/lib/studio/target";
import { cn } from "@/lib/utils";

type Props = {
  doc: SceneDocument;
  selectedId: string | null;
  onDispatch: (command: SceneCommand) => void;
  onSelect: (id: string | null) => void;
  className?: string;
};

function materialGroups(current?: string): { label: string; options: { value: string; label: string }[] }[] {
  const groups = MATERIAL_GROUPS.map((group) => ({
    label: group,
    options: MATERIALS.filter((material) => material.group === group).map((material) => ({
      value: material.id,
      label: material.label,
    })),
  })).filter((group) => group.options.length > 0);

  if (current && !MATERIALS.some((material) => material.id === current)) {
    groups.unshift({ label: "Custom", options: [{ value: current, label: `${current} (not in library)` }] });
  }
  return groups;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-hair px-4 py-4 last:border-b-0">
      <h3 className="eyebrow mb-3">{title}</h3>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

function DestructiveButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  return (
    <button
      type="button"
      onClick={() => {
        if (armed) {
          onConfirm();
          setArmed(false);
        } else setArmed(true);
      }}
      className={cn(
        "flex w-full items-center justify-center gap-2 rounded-[2px] border px-3 py-2 text-[9px] uppercase tracking-[0.2em] transition-colors",
        armed
          ? "border-alert/60 bg-alert/15 text-alert"
          : "border-hair text-dim hover:border-alert/40 hover:text-alert"
      )}
    >
      <Trash2 className="h-3.5 w-3.5" aria-hidden />
      {armed ? "Confirm delete" : label}
    </button>
  );
}

export function StudioInspector({ doc, selectedId, onDispatch, onSelect, className }: Props) {
  const target = useMemo(() => resolveTarget(doc, selectedId), [doc, selectedId]);

  return (
    <div className={cn("flex h-full min-h-0 flex-col", className)}>
      <div className="shrink-0 border-b border-hair px-4 py-4">
        <p className="eyebrow mb-1.5">Inspector</p>
        <p className="truncate text-[13px] text-bone">{targetLabel(target)}</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {target.kind === "none" ? (
          <EmptyInspector doc={doc} />
        ) : null}

        {target.kind === "object" ? (
          <ObjectInspector object={target.object} onDispatch={onDispatch} onSelect={onSelect} />
        ) : null}

        {target.kind === "room" ? (
          <RoomInspector
            id={target.room.id}
            name={target.room.name}
            kind={target.room.kind}
            area={shapeArea(target.room.shape)}
            ceilingHeight={target.room.ceilingHeight}
            floorMaterial={target.room.floorMaterial}
            wallMaterial={target.room.wallMaterial}
            ceilingMaterial={target.room.ceilingMaterial}
            onDispatch={onDispatch}
          />
        ) : null}

        {target.kind === "stop" ? (
          <StopInspector
            id={target.stop.id}
            label={target.stop.label}
            kind={target.stop.kind}
            dwell={target.stop.dwell}
            isStart={doc.camera.start === target.stop.id}
            onDispatch={onDispatch}
          />
        ) : null}

        {target.kind === "feature" ? (
          <Section title="Architecture">
            <p className="text-[11px] leading-relaxed text-dim">
              {target.feature.kind.replace(/-/g, " ")} · {target.feature.w.toFixed(2)} ×{" "}
              {target.feature.d.toFixed(2)} m · {target.feature.h.toFixed(2)} m high
            </p>
            <DestructiveButton
              label="Delete feature"
              onConfirm={() => {
                onDispatch({ type: "feature.remove", id: target.feature.id });
                onSelect(null);
              }}
            />
          </Section>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-hair px-4 py-3">
        <p className="text-[10px] leading-relaxed text-faint">
          {doc.objects.length} objects · {doc.levels.reduce((sum, level) => sum + level.rooms.length, 0)} rooms ·{" "}
          {doc.camera.stops.length} stops
        </p>
      </div>
    </div>
  );
}

function EmptyInspector({ doc }: { doc: SceneDocument }) {
  return (
    <div className="flex flex-col gap-4 px-4 py-5">
      <div>
        <p className="mb-1 text-[12px] text-bone">Nothing selected</p>
        <p className="text-[11px] leading-relaxed text-dim">
          Tap a piece to move it, a floor to select the room, or open Walk to step
          through the camera stops.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="eyebrow">Floor area</dt>
          <dd className="num mt-1 text-[15px] text-bone">{floorArea(doc).toFixed(0)} m²</dd>
        </div>
        <div>
          <dt className="eyebrow">Finishes</dt>
          <dd className="num mt-1 text-[15px] text-bone">{MATERIALS.length}</dd>
        </div>
      </dl>
      <p className="border-t border-hair pt-3 text-[10px] leading-relaxed text-faint">
        Edit by command: every change is undoable and serialisable, so the same
        document drives the tour, share links and the copilot.
      </p>
    </div>
  );
}

function ObjectInspector({
  object,
  onDispatch,
  onSelect,
}: {
  object: SceneObject;
  onDispatch: (command: SceneCommand) => void;
  onSelect: (id: string | null) => void;
}) {
  const dims = dimensionsFor(object);
  const entry = CATALOG_BY_ID.get(object.def);
  const rotation = Math.round((object.rotation * 180) / Math.PI);

  const setSize = (axis: 0 | 1 | 2, value: number) => {
    const next: [number, number, number] = [dims.w, dims.h, dims.d];
    next[axis] = value;
    onDispatch({ type: "object.update", id: object.id, patch: { size: next } });
  };

  return (
    <>
      <Section title="Identity">
        <TextField
          label="Name"
          value={object.name ?? entry?.label ?? object.def}
          onCommit={(name) => onDispatch({ type: "object.update", id: object.id, patch: { name } })}
        />
        <div className="flex items-center gap-2">
          <Badge tone="neutral">{entry?.group ?? object.def}</Badge>
          {entry && !entry.interior ? <Badge tone="gold">Exterior</Badge> : null}
        </div>
      </Section>

      <Section title="Placement">
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="X"
            value={object.position[0]}
            step={0.1}
            hint="m"
            onCommit={(x) =>
              onDispatch({
                type: "moveObject",
                id: object.id,
                position: [x, object.position[1], object.position[2]],
              })
            }
          />
          <NumberField
            label="Z"
            value={object.position[2]}
            step={0.1}
            hint="m"
            onCommit={(z) =>
              onDispatch({
                type: "moveObject",
                id: object.id,
                position: [object.position[0], object.position[1], z],
              })
            }
          />
          <NumberField
            label="Height"
            value={object.position[1]}
            step={0.05}
            hint="m"
            onCommit={(y) =>
              onDispatch({
                type: "moveObject",
                id: object.id,
                position: [object.position[0], y, object.position[2]],
              })
            }
          />
          <NumberField
            label="Rotation"
            value={rotation}
            step={15}
            hint="°"
            onCommit={(degrees) =>
              onDispatch({
                type: "rotateObject",
                id: object.id,
                rotation: (degrees * Math.PI) / 180,
              })
            }
          />
        </div>
      </Section>

      <Section title="Size">
        <div className="grid grid-cols-3 gap-2">
          <NumberField label="W" value={dims.w} min={0.05} step={0.05} onCommit={(value) => setSize(0, value)} />
          <NumberField label="H" value={dims.h} min={0.02} step={0.05} onCommit={(value) => setSize(1, value)} />
          <NumberField label="D" value={dims.d} min={0.05} step={0.05} onCommit={(value) => setSize(2, value)} />
        </div>
        {object.size ? (
          <button
            type="button"
            onClick={() => onDispatch({ type: "object.resetSize", id: object.id })}
            className="text-left text-[9px] uppercase tracking-[0.18em] text-dim transition-colors hover:text-bone"
          >
            Reset to catalog size
          </button>
        ) : null}
      </Section>

      <Section title="Finish">
        <SelectField
          label="Primary"
          value={object.materials.primary ?? entry?.primary ?? "wood.oak.wide"}
          groups={materialGroups(object.materials.primary ?? entry?.primary)}
          onCommit={(primary) =>
            onDispatch({
              type: "setMaterial",
              target: { kind: "object", id: object.id, slot: "primary", materialId: primary },
            })
          }
        />
        <SelectField
          label="Accent"
          value={object.materials.accent ?? entry?.accent ?? "metal.anodised"}
          groups={materialGroups(object.materials.accent ?? entry?.accent)}
          onCommit={(accent) =>
            onDispatch({
              type: "setMaterial",
              target: { kind: "object", id: object.id, slot: "accent", materialId: accent },
            })
          }
        />
      </Section>

      <Section title="Actions">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              const newId = uid("obj");
              onDispatch({ type: "object.duplicate", id: object.id, newId });
              onSelect(newId);
            }}
            className="flex items-center justify-center gap-2 rounded-[2px] border border-hair px-2 py-2 text-[9px] uppercase tracking-[0.18em] text-ash transition-colors hover:border-hair-strong hover:text-bone"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden /> Duplicate
          </button>
          <button
            type="button"
            onClick={() =>
              onDispatch({
                type: "object.update",
                id: object.id,
                patch: { locked: !object.locked },
              })
            }
            className="flex items-center justify-center gap-2 rounded-[2px] border border-hair px-2 py-2 text-[9px] uppercase tracking-[0.18em] text-ash transition-colors hover:border-hair-strong hover:text-bone"
          >
            {object.locked ? "Unlock" : "Lock"}
          </button>
        </div>
        <DestructiveButton
          label="Delete object"
          onConfirm={() => {
            onDispatch({ type: "deleteObject", id: object.id });
            onSelect(null);
          }}
        />
      </Section>
    </>
  );
}

function RoomInspector({
  id,
  name,
  kind,
  area,
  ceilingHeight,
  floorMaterial,
  wallMaterial,
  ceilingMaterial,
  onDispatch,
}: {
  id: string;
  name: string;
  kind: string;
  area: number;
  ceilingHeight: number;
  floorMaterial: string;
  wallMaterial: string;
  ceilingMaterial: string;
  onDispatch: (command: SceneCommand) => void;
}) {
  return (
    <>
      <Section title="Room">
        <TextField
          label="Name"
          value={name}
          onCommit={(next) => onDispatch({ type: "room.update", id, patch: { name: next } })}
        />
        <SelectField
          label="Type"
          value={kind}
          options={RoomKind.options.map((option) => ({ value: option, label: option.replace(/-/g, " ") }))}
          onCommit={(next) =>
            onDispatch({ type: "room.update", id, patch: { kind: next as (typeof RoomKind.options)[number] } })
          }
        />
        <div className="flex items-baseline justify-between border-t border-hair pt-2">
          <span className="eyebrow">Floor area</span>
          <span className="num text-[13px] text-bone">{area.toFixed(1)} m²</span>
        </div>
      </Section>

      <Section title="Surfaces">
        <NumberField
          label="Ceiling height"
          value={ceilingHeight}
          min={2}
          max={8}
          step={0.05}
          hint="m"
          onCommit={(value) => onDispatch({ type: "room.update", id, patch: { ceilingHeight: value } })}
        />
        <SelectField
          label="Floor"
          value={floorMaterial}
          groups={materialGroups(floorMaterial)}
          onCommit={(material) =>
            onDispatch({ type: "setMaterial", target: { kind: "room", id, surface: "floor", materialId: material } })
          }
        />
        <SelectField
          label="Walls"
          value={wallMaterial}
          groups={materialGroups(wallMaterial)}
          onCommit={(material) =>
            onDispatch({ type: "setMaterial", target: { kind: "room", id, surface: "wall", materialId: material } })
          }
        />
        <SelectField
          label="Ceiling"
          value={ceilingMaterial}
          groups={materialGroups(ceilingMaterial)}
          onCommit={(material) =>
            onDispatch({ type: "setMaterial", target: { kind: "room", id, surface: "ceiling", materialId: material } })
          }
        />
      </Section>

      <Section title="Actions">
        <DestructiveButton
          label="Delete room"
          onConfirm={() => onDispatch({ type: "room.remove", id })}
        />
        <p className="text-[10px] leading-relaxed text-faint">
          Deleting a room also removes its openings, features and furniture.
        </p>
      </Section>
    </>
  );
}

function StopInspector({
  id,
  label,
  kind,
  dwell,
  isStart,
  onDispatch,
}: {
  id: string;
  label: string;
  kind: string;
  dwell: number;
  isStart: boolean;
  onDispatch: (command: SceneCommand) => void;
}) {
  return (
    <>
      <Section title="Camera stop">
        <TextField
          label="Label"
          value={label}
          onCommit={(next) => onDispatch({ type: "camera.stop.update", id, patch: { label: next } })}
        />
        <SelectField
          label="Kind"
          value={kind}
          options={["exterior", "aerial", "walk", "orbit", "detail", "panorama"].map((value) => ({
            value,
            label: value,
          }))}
          onCommit={(next) =>
            onDispatch({
              type: "camera.stop.update",
              id,
              patch: { kind: next as "exterior" | "aerial" | "walk" | "orbit" | "detail" | "panorama" },
            })
          }
        />
        <NumberField
          label="Dwell"
          value={dwell}
          min={1}
          max={60}
          step={1}
          hint="s"
          onCommit={(value) => onDispatch({ type: "camera.stop.update", id, patch: { dwell: value } })}
        />
        <button
          type="button"
          disabled={isStart}
          onClick={() => onDispatch({ type: "camera.setStart", id })}
          className="flex items-center justify-center gap-2 rounded-[2px] border border-hair px-3 py-2 text-[9px] uppercase tracking-[0.18em] text-ash transition-colors hover:border-rosegold hover:text-rosegold disabled:opacity-40"
        >
          <Flag className="h-3.5 w-3.5" aria-hidden />
          {isStart ? "Tour starts here" : "Make tour start"}
        </button>
      </Section>

      <Section title="Actions">
        <DestructiveButton
          label="Delete stop"
          onConfirm={() => onDispatch({ type: "camera.stop.remove", id })}
        />
      </Section>
    </>
  );
}
