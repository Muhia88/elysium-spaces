"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

function useDismiss(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
}

/**
 * Centered dialog. Kept deliberately austere: hairline frame, no rounded
 * corners, one dimming pass.
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  width = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
}) {
  useDismiss(open, onClose);
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[190] flex items-center justify-center p-5">
          <motion.div
            className="absolute inset-0 bg-black/78 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={cn("relative w-full panel-solid shadow-[0_40px_120px_-24px_rgba(0,0,0,0.9)]", width)}
            initial={{ opacity: 0, y: 14, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.995 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
          >
            <header className="flex items-center justify-between border-b border-hair px-5 py-3.5">
              <h2 className="text-[10px] uppercase tracking-[0.24em] text-bone">{title}</h2>
              <button onClick={onClose} aria-label="Close" className="text-dim transition-colors hover:text-bone">
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="max-h-[70vh] overflow-y-auto px-5 py-5">{children}</div>
            {footer ? <footer className="flex justify-end gap-2 border-t border-hair px-5 py-3.5">{footer}</footer> : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}

/** Right-hand drawer for inspectors, spec sheets and lead capture. */
export function Drawer({
  open,
  onClose,
  title,
  eyebrow,
  children,
  footer,
  side = "right",
  width = "w-[min(420px,92vw)]",
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  eyebrow?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  side?: "right" | "left" | "bottom";
  width?: string;
}) {
  useDismiss(open, onClose);
  if (typeof document === "undefined") return null;
  const isBottom = side === "bottom";
  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[185]">
          <motion.div
            className="absolute inset-0 bg-black/65"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={cn(
              "absolute flex flex-col border-hair bg-[#0c0c0c]",
              isBottom
                ? "inset-x-0 bottom-0 h-[62vh] border-t"
                : side === "right"
                  ? "inset-y-0 right-0 border-l"
                  : "inset-y-0 left-0 border-r",
              isBottom ? "" : width
            )}
            initial={
              isBottom ? { y: "100%" } : side === "right" ? { x: "100%" } : { x: "-100%" }
            }
            animate={isBottom ? { y: 0 } : { x: 0 }}
            exit={isBottom ? { y: "100%" } : side === "right" ? { x: "100%" } : { x: "-100%" }}
            transition={{ duration: 0.46, ease: [0.16, 1, 0.3, 1] }}
          >
            <header className="flex items-start justify-between gap-4 border-b border-hair px-5 py-4">
              <div>
                {eyebrow ? <p className="eyebrow mb-1.5">{eyebrow}</p> : null}
                <h2 className="display text-[20px]">{title}</h2>
              </div>
              <button onClick={onClose} aria-label="Close" className="mt-1 text-dim transition-colors hover:text-bone">
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
            {footer ? <footer className="border-t border-hair px-5 py-4">{footer}</footer> : null}
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
