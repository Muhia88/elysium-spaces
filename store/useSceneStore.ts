import { create } from "zustand";
import { SceneDocument } from "@/lib/schema/scene";
import { applyCommand, parseCommand, type SceneCommand } from "@/lib/scene/commands";
import { createStarterDocument } from "@/lib/scene/defaults";

/**
 * The scene store.
 *
 * Holds exactly one SceneDocument plus selection and undo history. Every change
 * to `doc` goes through `dispatch`, which routes a typed command through
 * lib/scene/commands.ts. Components never patch the document directly.
 */

const HISTORY_LIMIT = 100;

export interface SceneState {
  doc: SceneDocument;
  /** Currently selected scene object id, or null. */
  selectedId: string | null;
  past: SceneDocument[];
  future: SceneDocument[];
  /** Last rejected command, phrased for the inspector / toast. */
  lastError: string | null;
  load: (doc: SceneDocument) => void;
  dispatch: (command: SceneCommand) => boolean;
  /** Apply a batch atomically: either every command lands, or none does. */
  dispatchMany: (commands: SceneCommand[]) => boolean;
  undo: () => void;
  redo: () => void;
  select: (id: string | null) => void;
  clearError: () => void;
}

function pushHistory(stack: SceneDocument[], doc: SceneDocument): SceneDocument[] {
  return [...stack, doc].slice(-HISTORY_LIMIT);
}

export const useSceneStore = create<SceneState>()((set, get) => ({
  doc: createStarterDocument(),
  selectedId: null,
  past: [],
  future: [],
  lastError: null,

  load: (doc) => set({ doc, selectedId: null, past: [], future: [], lastError: null }),

  dispatch: (command) => {
    const { doc, past } = get();
    // Re-parse so a hand-built patch gets the same default-filling and
    // validation an AI-emitted command does.
    const parsed = parseCommand(command);
    if (!parsed.ok) {
      set({ lastError: parsed.error });
      return false;
    }
    const result = applyCommand(doc, parsed.command);
    if (!result.ok) {
      set({ lastError: result.error });
      return false;
    }
    set({
      doc: result.doc,
      past: pushHistory(past, doc),
      future: [],
      lastError: null,
    });
    return true;
  },

  dispatchMany: (commands) => {
    const before = get().doc;
    let current = before;
    for (const command of commands) {
      const parsed = parseCommand(command);
      if (!parsed.ok) {
        set({ lastError: parsed.error });
        return false;
      }
      const result = applyCommand(current, parsed.command);
      if (!result.ok) {
        set({ lastError: result.error });
        return false;
      }
      current = result.doc;
    }
    set({
      doc: current,
      past: pushHistory(get().past, before),
      future: [],
      lastError: null,
    });
    return true;
  },

  undo: () => {
    const { past, future, doc } = get();
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    set({
      doc: previous,
      past: past.slice(0, -1),
      future: [doc, ...future].slice(0, HISTORY_LIMIT),
      selectedId: null,
      lastError: null,
    });
  },

  redo: () => {
    const { past, future, doc } = get();
    if (future.length === 0) return;
    const [next, ...rest] = future;
    set({
      doc: next,
      past: pushHistory(past, doc),
      future: rest,
      selectedId: null,
      lastError: null,
    });
  },

  select: (id) => set({ selectedId: id }),
  clearError: () => set({ lastError: null }),
}));
