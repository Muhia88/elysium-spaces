"use client";

import Link from "next/link";
import { Wordmark } from "@/components/site/Header";

const COLS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "Product",
    links: [
      { href: "/studio", label: "Design Studio" },
      { href: "/listings", label: "Residences" },
      { href: "/tours", label: "Tour gallery" },
      { href: "/pricing", label: "Membership" },
    ],
  },
  {
    title: "For",
    links: [
      { href: "/pricing", label: "Agents & brokerages" },
      { href: "/pricing", label: "Developers" },
      { href: "/pricing", label: "Private sellers" },
      { href: "/pricing", label: "Interior practitioners" },
    ],
  },
  {
    title: "Studio",
    links: [
      { href: "/contact", label: "Concierge service" },
      { href: "/contact", label: "White-label programme" },
      { href: "/contact", label: "Press & partnerships" },
      { href: "/contact", label: "Support" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative border-t border-hair bg-void">
      <div className="mx-auto max-w-[1560px] px-5 py-16 md:px-10">
        <div className="grid gap-12 lg:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div className="flex flex-col gap-5">
            <Wordmark />
            <p className="max-w-xs text-[12px] leading-relaxed text-dim">
              A virtual-tour and property-design studio. Photographs in, walkable architecture out — from a
              single flat to a whole gated compound.
            </p>
            <p className="text-[10px] uppercase tracking-[0.24em] text-faint">Nairobi · London · Dubai</p>
          </div>

          {COLS.map((c) => (
            <div key={c.title} className="flex flex-col gap-3.5">
              <p className="eyebrow">{c.title}</p>
              {c.links.map((l) => (
                <Link
                  key={l.label}
                  href={l.href}
                  className="w-fit text-[11px] text-ash transition-colors hover:text-rosegold"
                >
                  {l.label}
                </Link>
              ))}
            </div>
          ))}
        </div>

        <div className="mt-14 flex flex-col gap-4 border-t border-hair pt-6 text-[10px] uppercase tracking-[0.2em] text-faint sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} Elysium Spaces Ltd. All rights reserved.</span>
          <span className="num normal-case tracking-normal text-dim">contact@elysiumspaces.com</span>
          <div className="flex gap-6">
            <Link href="/pricing" className="transition-colors hover:text-ash">
              Terms
            </Link>
            <Link href="/pricing" className="transition-colors hover:text-ash">
              Privacy
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
