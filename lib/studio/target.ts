import type { CameraStop, Feature, Level, Room, SceneDocument, SceneObject } from "@/lib/schema/scene";

/**
 * What the user has selected.
 *
 * The store keeps one id, because selection is shared by the canvas, the
 * inspector and the keyboard layer. Resolving it to a concrete entity is the
 * single place that decides which command family an edit belongs to.
 */
export type StudioTarget =
  | { kind: "object"; object: SceneObject }
  | { kind: "room"; room: Room; level: Level }
  | { kind: "stop"; stop: CameraStop }
  | { kind: "feature"; feature: Feature }
  | { kind: "none" };

export function resolveTarget(doc: SceneDocument, id: string | null): StudioTarget {
  if (!id) return { kind: "none" };

  const object = doc.objects.find((entry) => entry.id === id);
  if (object) return { kind: "object", object };

  const stop = doc.camera.stops.find((entry) => entry.id === id);
  if (stop) return { kind: "stop", stop };

  const feature = doc.features.find((entry) => entry.id === id);
  if (feature) return { kind: "feature", feature };

  for (const level of doc.levels) {
    const room = level.rooms.find((entry) => entry.id === id);
    if (room) return { kind: "room", room, level };
  }

  return { kind: "none" };
}

/** "obj_3f2a", "r_living"… → a short label for the selection chip. */
export function targetLabel(target: StudioTarget): string {
  switch (target.kind) {
    case "object":
      return target.object.name ?? target.object.def;
    case "room":
      return target.room.name;
    case "stop":
      return target.stop.label;
    case "feature":
      return target.feature.kind.replace(/-/g, " ");
    default:
      return "Nothing selected";
  }
}
