import type { SceneDocument } from "@/lib/scene/schema";
import { decodeScene, listScenes } from "./persistence";

export type ShareResolution = "none" | "loaded" | "invalid";

export type InitialSessionResult = {
  /** Present when a valid `#doc=` share link was in the URL hash. */
  sharedDoc: SceneDocument | null;
  shareStatus: ShareResolution;
  /** Most recent locally saved scene in IndexedDB when no share link overrode the session. */
  restorable: SceneDocument | null;
};

/**
 * Resolve initial `/studio` session state on mount:
 * 1. If `#doc=` is present in the URL hash and valid, load it immediately.
 * 2. Otherwise inspect IndexedDB (`listScenes`) for a saved scene so the user
 *    can choose "Restore last session" or "Start fresh".
 */
export async function resolveInitialSession(options: {
  hash?: string;
  loadSavedScenes?: () => Promise<SceneDocument[]>;
} = {}): Promise<InitialSessionResult> {
  const rawHash = (options.hash ?? "").replace(/^#/, "");
  const token = rawHash ? new URLSearchParams(rawHash).get("doc") : null;

  if (token) {
    const decoded = decodeScene(token);
    if (decoded) {
      return {
        sharedDoc: decoded,
        shareStatus: "loaded",
        restorable: null,
      };
    }
  }

  const shareStatus: ShareResolution = token ? "invalid" : "none";
  const loader = options.loadSavedScenes ?? listScenes;

  try {
    const saved = await loader();
    const newest = saved[0] ?? null;
    return {
      sharedDoc: null,
      shareStatus,
      restorable: newest,
    };
  } catch {
    return {
      sharedDoc: null,
      shareStatus,
      restorable: null,
    };
  }
}
