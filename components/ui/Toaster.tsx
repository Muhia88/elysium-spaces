"use client";

import { X, Check, TriangleAlert, CircleAlert, Info } from "lucide-react";
import { useToastStore, type ToastKind } from "@/lib/ui/toast";
import { cn } from "@/lib/utils";

const ICONS: Record<ToastKind, React.ReactNode> = {
  default: <Info className="h-3.5 w-3.5" />,
  success: <Check className="h-3.5 w-3.5" />,
  warn: <TriangleAlert className="h-3.5 w-3.5" />,
  error: <CircleAlert className="h-3.5 w-3.5" />,
};

const TONE: Record<ToastKind, string> = {
  default: "text-ash",
  success: "text-signal",
  warn: "text-champagne",
  error: "text-alert",
};

/** Replaces the native `alert()` the prototype used for save feedback. */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[200] flex w-[min(92vw,380px)] -translate-x-1/2 flex-col gap-2 sm:left-auto sm:right-5 sm:translate-x-0">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className="pointer-events-auto animate-[rise_0.4s_cubic-bezier(0.16,1,0.3,1)_both] panel px-4 py-3"
        >
          <div className="flex items-start gap-3">
            <span className={cn("mt-[3px] shrink-0", TONE[t.kind])}>{ICONS[t.kind]}</span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-[0.14em] text-bone">{t.title}</p>
              {t.body ? <p className="mt-1 text-[11px] leading-relaxed text-dim">{t.body}</p> : null}
              {t.action ? (
                <button
                  onClick={() => {
                    t.action?.run();
                    dismiss(t.id);
                  }}
                  className="link-underline mt-2 text-[10px] uppercase tracking-[0.18em] text-rosegold"
                >
                  {t.action.label}
                </button>
              ) : null}
            </div>
            <button
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss"
              className="-mr-1 -mt-1 p-1 text-dim transition-colors hover:text-bone"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
