"use client";

import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Sharp-cornered, hairline-outlined controls. Filled variant is reserved for
 * the single primary action per surface — anything else is outline or quiet.
 */
export const buttonClass = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[2px] font-medium uppercase tracking-[0.16em] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] disabled:pointer-events-none disabled:opacity-35 select-none",
  {
    variants: {
      variant: {
        primary:
          "bg-rosegold text-[#0a0a0a] hover:bg-rosegold-light active:bg-rosegold-dark shadow-[0_0_0_0_rgba(183,110,121,0.35)] hover:shadow-[0_10px_40px_-12px_rgba(183,110,121,0.7)]",
        outline: "border border-hair-strong text-bone hover:border-rosegold hover:text-rosegold bg-transparent",
        ghost: "text-ash hover:text-bone hover:bg-white/[0.045] border border-transparent",
        solid: "bg-elev text-bone border border-hair hover:border-hair-strong hover:bg-[#212121]",
        gold: "border border-champagne/50 text-champagne hover:bg-champagne/10",
        danger: "border border-alert/45 text-alert hover:bg-alert/12",
        link: "text-ash hover:text-bone underline-offset-4 tracking-[0.12em]",
      },
      size: {
        xs: "h-7 px-3 text-[9px]",
        sm: "h-9 px-4 text-[10px]",
        md: "h-11 px-6 text-[11px]",
        lg: "h-14 px-9 text-[11px] tracking-[0.2em]",
        icon: "h-9 w-9 text-[11px]",
        "icon-lg": "h-11 w-11 text-[12px]",
      },
      full: { true: "w-full", false: "" },
    },
    defaultVariants: { variant: "outline", size: "md", full: false },
  }
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonClass>["variant"]>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonClass>["size"]>;

export function Button({
  className,
  loading,
  children,
  disabled,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonClass> & { loading?: boolean }) {
  return (
    <button
      className={cn(buttonClass({ variant: props.variant, size: props.size, full: props.full }), className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({
  className,
  href,
  children,
  ...props
}: React.ComponentProps<typeof Link> & VariantProps<typeof buttonClass>) {
  return (
    <Link href={href} className={cn(buttonClass({ variant: props.variant, size: props.size, full: props.full }), className)} {...props}>
      {children}
    </Link>
  );
}

/** Small square tool button used in the studio/tour chrome. */
export function ToolButton({
  active,
  label,
  hint,
  className,
  children,
  ...props
}: React.ComponentProps<"button"> & { active?: boolean; label: string; hint?: string }) {
  return (
    <button
      title={hint ?? label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "group relative grid h-9 w-9 place-items-center rounded-[2px] border transition-all duration-200",
        active
          ? "border-rosegold/70 bg-rosegold/12 text-rosegold"
          : "border-hair text-ash hover:border-hair-strong hover:bg-white/[0.05] hover:text-bone",
        className
      )}
      {...props}
    >
      {children}
      {hint ? (
        <span className="pointer-events-none absolute left-1/2 top-[115%] z-50 hidden -translate-x-1/2 whitespace-nowrap border border-hair bg-[#0d0d0d] px-2 py-1 text-[9px] uppercase tracking-[0.18em] text-ash group-hover:block">
          {hint}
        </span>
      ) : null}
    </button>
  );
}
