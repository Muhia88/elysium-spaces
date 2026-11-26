"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

const CONTROL =
  "w-full rounded-[2px] border border-hair bg-[#0e0e0e] px-3 py-2.5 text-[12px] text-bone placeholder:text-faint transition-colors hover:border-hair-strong focus:border-rosegold focus:outline-none";

export function Label({
  children,
  htmlFor,
  className,
  hint,
}: {
  children: React.ReactNode;
  htmlFor?: string;
  className?: string;
  hint?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn("flex items-baseline justify-between gap-3 text-[9px] uppercase tracking-[0.22em] text-dim", className)}
    >
      <span>{children}</span>
      {hint ? <span className="num text-[10px] tracking-normal normal-case text-faint">{hint}</span> : null}
    </label>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label?: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label ? <Label hint={hint}>{label}</Label> : null}
      {children}
      {error ? <p className="text-[10px] text-alert">{error}</p> : null}
    </div>
  );
}

export function TextInput({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(CONTROL, className)} {...props} />;
}

export function TextArea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(CONTROL, "min-h-[86px] resize-y leading-relaxed", className)} {...props} />;
}

export function Select({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className="relative">
      <select className={cn(CONTROL, "appearance-none pr-8 [color-scheme:dark]", className)} {...props}>
        {children}
      </select>
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[8px] text-dim">▼</span>
    </div>
  );
}

/** Range slider with a hairline track and a live numeric readout. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = "",
  onChange,
  format,
  className,
}: {
  label?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {label ? <Label hint={format ? format(value) : `${value}${suffix}`}>{label}</Label> : null}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full"
      />
    </div>
  );
}

export function NumberField({
  label,
  value,
  step = 1,
  min = -Infinity,
  max = Infinity,
  suffix,
  onChange,
  className,
}: {
  label?: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  onChange: (v: number) => void;
  className?: string;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label ? <Label>{label}</Label> : null}
      <div className="flex items-stretch rounded-[2px] border border-hair bg-[#0e0e0e]">
        <button
          type="button"
          aria-label={`Decrease ${label ?? "value"}`}
          onClick={() => onChange(clamp(+(value - step).toFixed(4)))}
          className="grid w-9 place-items-center text-dim transition-colors hover:bg-white/5 hover:text-bone"
        >
          <Minus className="h-3 w-3" />
        </button>
        <div className="flex flex-1 items-baseline justify-center gap-1 border-x border-hair px-2">
          <input
            type="number"
            value={value}
            step={step}
            aria-label={label}
            onChange={(e) => onChange(clamp(parseFloat(e.target.value || "0")))}
            className="num w-full max-w-[76px] bg-transparent py-2.5 text-center text-[12px] text-bone focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          />
          {suffix ? <span className="text-[9px] text-dim">{suffix}</span> : null}
        </div>
        <button
          type="button"
          aria-label={`Increase ${label ?? "value"}`}
          onClick={() => onChange(clamp(+(value + step).toFixed(4)))}
          className="grid w-9 place-items-center text-dim transition-colors hover:bg-white/5 hover:text-bone"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  className,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("group flex items-center gap-2.5", className)}
    >
      <span
        className={cn(
          "relative h-[18px] w-[34px] rounded-full border transition-colors duration-300",
          checked ? "border-rosegold/70 bg-rosegold/25" : "border-hair bg-white/[0.04]"
        )}
      >
        <span
          className={cn(
            "absolute top-[2px] h-[12px] w-[12px] rounded-full transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
            checked ? "left-[18px] bg-rosegold" : "left-[2px] bg-dim"
          )}
        />
      </span>
      {label ? <span className="text-[10px] uppercase tracking-[0.16em] text-ash group-hover:text-bone">{label}</span> : null}
    </button>
  );
}

/** Hairline segmented control — the mode switch in studio + tour chrome. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  className,
}: {
  options: { value: T; label: string; icon?: React.ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div className={cn("inline-flex border border-hair bg-[#0d0d0d] p-[3px]", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={active}
            className={cn(
              "flex items-center gap-1.5 rounded-[1px] uppercase tracking-[0.16em] transition-all duration-300",
              size === "sm" ? "px-2.5 py-1 text-[9px]" : "px-3.5 py-1.5 text-[10px]",
              active
                ? "bg-white/[0.09] text-bone shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
                : "text-dim hover:text-ash"
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function SearchInput({ className, ...props }: React.ComponentProps<"input">) {
  return <input type="search" className={cn(CONTROL, "pl-3", className)} {...props} />;
}
