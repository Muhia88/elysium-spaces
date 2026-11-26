"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, ButtonLink } from "@/components/ui/Button";

export function Wordmark({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <Link href="/" className={cn("group flex items-baseline gap-2.5", className)} aria-label="Elysium Spaces home">
      <span className="relative grid h-6 w-6 place-items-center border border-hair-strong text-rosegold transition-colors group-hover:border-rosegold">
        <span className="text-[11px] leading-none">E</span>
        <span className="absolute -right-px -top-px h-1 w-1 bg-rosegold" />
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[12px] uppercase tracking-[0.4em] text-bone">Elysium</span>
          <span className="mt-[3px] text-[8px] uppercase tracking-[0.42em] text-dim">Spaces</span>
        </span>
      )}
    </Link>
  );
}

const NAV = [
  { href: "/listings", label: "Residences" },
  { href: "/studio", label: "Studio" },
  { href: "/tours", label: "Tours" },
  { href: "/pricing", label: "Membership" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-[120] transition-all duration-500",
        scrolled ? "bg-void/88 backdrop-blur-xl hair-b" : "bg-transparent"
      )}
    >
      <div className="mx-auto flex h-[68px] max-w-[1560px] items-center justify-between px-5 md:px-10">
        <Wordmark />

        <nav className="hidden items-center gap-9 lg:flex" aria-label="Primary">
          {NAV.map((n) => {
            const active = pathname === n.href || pathname.startsWith(`${n.href}/`);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  "link-underline text-[10px] uppercase tracking-[0.24em] transition-colors",
                  active ? "text-bone" : "text-dim hover:text-ash"
                )}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="hidden text-[10px] uppercase tracking-[0.24em] text-dim transition-colors hover:text-bone sm:block"
          >
            Dashboard
          </Link>
          <ButtonLink href="/studio" size="sm" variant="primary" className="hidden sm:inline-flex">
            Start building
            <ArrowUpRight className="h-3 w-3" />
          </ButtonLink>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-hair bg-void/97 px-5 py-6 backdrop-blur-xl lg:hidden">
          <nav className="flex flex-col gap-4" aria-label="Mobile">
            {[...NAV, { href: "/dashboard", label: "Dashboard" }].map((n) => (
              <Link key={n.href} href={n.href} className="text-[13px] uppercase tracking-[0.2em] text-ash">
                {n.label}
              </Link>
            ))}
            <ButtonLink href="/studio" variant="outline" size="sm" full className="mt-3">
              Start building
            </ButtonLink>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
