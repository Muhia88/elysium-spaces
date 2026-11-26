"use client";

import { cn } from "@/lib/utils";

/** Micro all-caps label above a value or control. */
export function Eyebrow({ className, children }: { className?: string; children: React.ReactNode }) {
  return <p className={cn("eyebrow", className)}>{children}</p>;
}

export function Hairline({ className, vertical }: { className?: string; vertical?: boolean }) {
  return <div className={cn(vertical ? "w-px self-stretch bg-hair" : "h-px w-full bg-hair", className)} />;
}

export function Panel({
  className,
  children,
  solid,
  ...rest
}: React.ComponentProps<"div"> & { solid?: boolean }) {
  return (
    <div className={cn(solid ? "panel-solid" : "panel", "rounded-[3px]", className)} {...rest}>
      {children}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "gold" | "rose" | "signal" | "alert";
  className?: string;
}) {
  const tones = {
    neutral: "border-hair text-ash",
    gold: "border-champagne/40 text-champagne",
    rose: "border-rosegold/45 text-rosegold",
    signal: "border-signal/40 text-signal",
    alert: "border-alert/45 text-alert",
  } as const;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 border px-2 py-[3px] text-[9px] uppercase tracking-[0.2em]",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

/** Statistic lockup: label over tabular figure. */
export function Stat({
  label,
  value,
  sub,
  className,
  tone = "bone",
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
  className?: string;
  tone?: "bone" | "gold" | "rose";
}) {
  const tones = { bone: "text-bone", gold: "text-champagne", rose: "text-rosegold" } as const;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <span className="eyebrow">{label}</span>
      <span className={cn("display text-[26px] num leading-none", tones[tone])}>{value}</span>
      {sub ? <span className="text-[11px] text-dim">{sub}</span> : null}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-block h-4 w-4 animate-spin rounded-full border border-hair border-t-rosegold",
        className
      )}
      aria-hidden
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-[2px]", className)} />;
}

/** Empty-state block used across dashboard surfaces. */
export function Empty({
  title,
  body,
  action,
  icon,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 border border-dashed border-hair px-8 py-14 text-center">
      {icon ? <div className="text-dim">{icon}</div> : null}
      <p className="display text-[20px]">{title}</p>
      {body ? <p className="max-w-sm text-[12px] leading-relaxed text-dim">{body}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/** Deterministic decorative gradient plate standing in for a photo. */
export function Plate({
  seed = 0,
  className,
  ratio = "16/10",
}: {
  seed?: number;
  className?: string;
  ratio?: string;
}) {
  const h = (seed * 137.508) % 360;
  return (
    <div
      className={cn("relative overflow-hidden bg-[#0e0e0e]", className)}
      style={{ aspectRatio: ratio }}
      aria-hidden
    >
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(120% 100% at ${20 + (seed % 5) * 12}% ${
            12 + (seed % 3) * 16
          }%, hsl(${h} 16% 22%) 0%, #0b0b0b 58%, #060606 100%)`,
        }}
      />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 to-transparent" />
      <div className="absolute inset-0 opacity-[0.10] mix-blend-overlay [background-image:linear-gradient(0deg,transparent_49%,white_50%,transparent_51%),linear-gradient(90deg,transparent_49%,white_50%,transparent_51%)] [background-size:38px_38px]" />
    </div>
  );
}
