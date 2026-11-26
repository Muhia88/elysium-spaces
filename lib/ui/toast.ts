"use client";

import { create } from "zustand";

export type ToastKind = "default" | "success" | "warn" | "error";

export interface Toast {
  id: string;
  title: string;
  body?: string;
  kind: ToastKind;
  /** ms; 0 keeps it until dismissed */
  ttl: number;
  action?: { label: string; run: () => void };
}

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, "id" | "kind" | "ttl"> & { kind?: ToastKind; ttl?: number }) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: ({ title, body, kind = "default", ttl = 4200, action }) => {
    const id = `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, title, body, kind, ttl, action }] }));
    if (ttl > 0 && typeof window !== "undefined") {
      window.setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ttl);
    }
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] }),
}));

/** Imperative helper usable from non-component code (repo, engine, exporters). */
export function toast(
  title: string,
  opts: { body?: string; kind?: ToastKind; ttl?: number; action?: Toast["action"] } = {}
) {
  return useToastStore.getState().push({ title, ...opts });
}
