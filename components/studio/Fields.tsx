"use client";

import { useEffect, useId, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Inspector controls.
 *
 * Every field is *local until committed*: typing does not dispatch a command per
 * keystroke, so undo history stays meaningful and the scene does not recompile
 * on every character. Enter or blur commits one command.
 */

const INPUT =
  "w-full rounded-[2px] border border-hair bg-[#0e0e0e] px-2.5 py-2 text-[12px] text-bone placeholder:text-faint transition-colors hover:border-hair-strong focus:border-rosegold focus:outline-none";

function format(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export function NumberField({
  label,
  value,
  onCommit,
  min,
  max,
  step = 0.1,
  hint,
  className,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  className?: string;
}) {
  const id = useId();
  const [text, setText] = useState(() => format(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(format(value));
  }, [value, focused]);

  const commit = () => {
    const parsed = Number.parseFloat(text);
    if (!Number.isFinite(parsed)) {
      setText(format(value));
      return;
    }
    const clamped = Math.min(max ?? Number.POSITIVE_INFINITY, Math.max(min ?? Number.NEGATIVE_INFINITY, parsed));
    onCommit(clamped);
    setText(format(clamped));
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-[9px] uppercase tracking-[0.22em] text-dim">
        <span>{label}</span>
        {hint ? <span className="num text-[10px] normal-case tracking-normal text-faint">{hint}</span> : null}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
        className={INPUT}
      />
    </div>
  );
}

export function TextField({
  label,
  value,
  onCommit,
  placeholder,
  className,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const id = useId();
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(value);
  }, [value, focused]);

  const commit = () => {
    const next = text.trim();
    if (!next || next === value) {
      setText(value);
      return;
    }
    onCommit(next);
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[9px] uppercase tracking-[0.22em] text-dim">
        {label}
      </label>
      <input
        id={id}
        value={text}
        placeholder={placeholder}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className={INPUT}
      />
    </div>
  );
}

export type Option = { value: string; label: string; disabled?: boolean };

export function SelectField({
  label,
  value,
  options,
  onCommit,
  groups,
  className,
}: {
  label: string;
  value: string;
  options?: Option[];
  onCommit: (value: string) => void;
  /** Optional grouped listing: label → options. Overrides `options`. */
  groups?: { label: string; options: Option[] }[];
  className?: string;
}) {
  const id = useId();

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[9px] uppercase tracking-[0.22em] text-dim">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onCommit(event.target.value)}
        className={cn(INPUT, "appearance-none")}
      >
        {groups
          ? groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.options.map((option) => (
                  <option key={option.value} value={option.value} disabled={option.disabled}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            ))
          : options?.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
      </select>
    </div>
  );
}

export function ToggleField({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-[2px] border border-hair px-3 py-2.5 text-left transition-colors hover:border-hair-strong"
    >
      <span className="flex flex-col gap-0.5">
        <span className="text-[11px] text-bone">{label}</span>
        {description ? <span className="text-[10px] text-dim">{description}</span> : null}
      </span>
      <span
        aria-hidden
        className={cn(
          "relative h-4 w-7 shrink-0 rounded-full border transition-colors",
          checked ? "border-rosegold/70 bg-rosegold/30" : "border-hair-strong bg-white/[0.04]"
        )}
      >
        <span
          className={cn(
            "absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full transition-all",
            checked ? "left-[15px] bg-rosegold" : "left-[3px] bg-dim"
          )}
        />
      </span>
    </button>
  );
}
