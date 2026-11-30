import { create } from "zustand";
import { type SceneDocument } from "@/lib/scene/schema";
import {
  applyCommand,
  parseCommand,
  type LeafCommand,
  type SceneCommand,
} from "@/lib/scene/commands";
import { createStarterDocument } from "@/lib/scene/defaults";

/**
 * The scene store.
 *
 * Holds one SceneDocument plus selection, command-based undo/redo history, and
 * multi-command transactions. Every change to `doc` runs through `applyCommand`
 * in lib/scene/commands.ts and records its inverse command for undo/redo.
 */

const HISTORY_LIMIT = 100;

export interface ActiveTransaction {
  label?: string;
  before: SceneDocument;
  inverses: LeafCommand[];
}

export interface SceneState {
  doc: SceneDocument;
  /** Currently selected scene entity id, or null. */
  selectedId: string | null;
  /** Inverse commands for undo (most recent at the tail). */
  past: SceneCommand[];
  /** Forward commands for redo (next step at index 0). */
  future: SceneCommand[];
  /** Open transaction buffering dispatches into a single undo step. */
  activeTransaction: ActiveTransaction | null;
  /** Last rejected command, phrased for the inspector / toast. */
  lastError: string | null;
  load: (doc: SceneDocument) => void;
  dispatch: (command: SceneCommand) => boolean;
  /** Apply a batch atomically as one transaction (single undo step). */
  dispatchMany: (commands: SceneCommand[], label?: string) => boolean;
  /** Start grouping subsequent dispatches into one undoable transaction. */
  beginTransaction: (label?: string) => void;
  /** Finalize the open transaction and push a single inverse onto undo history. */
  commitTransaction: () => boolean;
  /** Abort the open transaction and revert any buffered edits without pushing undo history. */
  rollbackTransaction: () => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null) => void;
  clearError: () => void;
}

function pushHistory(stack: SceneCommand[], command: SceneCommand): SceneCommand[] {
  return [...stack, command].slice(-HISTORY_LIMIT);
}

function flattenLeaves(commands: SceneCommand[]): LeafCommand[] {
  const leaves: LeafCommand[] = [];
  for (const command of commands) {
    if (command.type === "transaction") {
      leaves.push(...command.commands);
    } else {
      leaves.push(command);
    }
  }
  return leaves;
}

export const useSceneStore = create<SceneState>()((set, get) => ({
  doc: createStarterDocument(),
  selectedId: null,
  past: [],
  future: [],
  activeTransaction: null,
  lastError: null,

  load: (doc) =>
    set({
      doc,
      selectedId: null,
      past: [],
      future: [],
      activeTransaction: null,
      lastError: null,
    }),

  dispatch: (command) => {
    const { doc, past, activeTransaction } = get();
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

    if (activeTransaction) {
      const stepInverses =
        result.inverse.type === "transaction" ? result.inverse.commands : [result.inverse];
      set({
        doc: result.doc,
        activeTransaction: {
          ...activeTransaction,
          inverses: [...stepInverses, ...activeTransaction.inverses],
        },
        future: [],
        lastError: null,
      });
      return true;
    }

    set({
      doc: result.doc,
      past: pushHistory(past, result.inverse),
      future: [],
      lastError: null,
    });
    return true;
  },

  dispatchMany: (commands, label) => {
    if (commands.length === 0) return true;
    const parsedCommands: SceneCommand[] = [];
    for (const command of commands) {
      const parsed = parseCommand(command);
      if (!parsed.ok) {
        set({ lastError: parsed.error });
        return false;
      }
      parsedCommands.push(parsed.command);
    }

    const txCommand: SceneCommand = {
      type: "transaction",
      label,
      commands: flattenLeaves(parsedCommands),
    };
    return get().dispatch(txCommand);
  },

  beginTransaction: (label) => {
    const { activeTransaction, doc } = get();
    if (activeTransaction) return;
    set({
      activeTransaction: {
        label,
        before: doc,
        inverses: [],
      },
      lastError: null,
    });
  },

  commitTransaction: () => {
    const { activeTransaction, past } = get();
    if (!activeTransaction) return false;
    if (activeTransaction.inverses.length === 0) {
      set({ activeTransaction: null });
      return true;
    }
    const combinedInverse: SceneCommand = {
      type: "transaction",
      label: activeTransaction.label,
      commands: activeTransaction.inverses,
    };
    set({
      activeTransaction: null,
      past: pushHistory(past, combinedInverse),
      future: [],
      lastError: null,
    });
    return true;
  },

  rollbackTransaction: () => {
    const { activeTransaction, doc } = get();
    if (!activeTransaction) return;
    if (activeTransaction.inverses.length === 0) {
      set({ activeTransaction: null, lastError: null });
      return;
    }
    const rollbackCmd: SceneCommand = {
      type: "transaction",
      label: activeTransaction.label,
      commands: activeTransaction.inverses,
    };
    const rolled = applyCommand(doc, rollbackCmd);
    set({
      doc: rolled.ok ? rolled.doc : activeTransaction.before,
      activeTransaction: null,
      lastError: null,
    });
  },

  undo: () => {
    const { past, future, doc, activeTransaction } = get();
    if (activeTransaction) {
      get().rollbackTransaction();
      return;
    }
    if (past.length === 0) return;
    const inverse = past[past.length - 1];
    const result = applyCommand(doc, inverse);
    if (!result.ok) {
      set({ lastError: result.error });
      return;
    }
    set({
      doc: result.doc,
      past: past.slice(0, -1),
      future: [result.inverse, ...future].slice(0, HISTORY_LIMIT),
      selectedId: null,
      lastError: null,
    });
  },

  redo: () => {
    const { past, future, doc } = get();
    if (future.length === 0) return;
    const [nextCmd, ...rest] = future;
    const result = applyCommand(doc, nextCmd);
    if (!result.ok) {
      set({ lastError: result.error });
      return;
    }
    set({
      doc: result.doc,
      past: pushHistory(past, result.inverse),
      future: rest,
      selectedId: null,
      lastError: null,
    });
  },

  select: (id) => set({ selectedId: id }),
  clearError: () => set({ lastError: null }),
}));
