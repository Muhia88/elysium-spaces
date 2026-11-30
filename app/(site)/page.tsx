import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Box, Camera, Sparkles } from "lucide-react";
import { Badge, Eyebrow, Hairline, Panel, Stat } from "@/components/ui/Primitives";
import { ButtonLink } from "@/components/ui/Button";
import { Reveal, RevealLine } from "@/components/ui/Reveal";
import { getStarterShowcaseStats } from "@/lib/scene/showcase";

export const metadata: Metadata = {
  title: "Walk through it before it's built",
  description:
    "Elysium Spaces turns a property into one precise document: a walkable tour, a design studio and a share link that opens in three seconds.",
};

const WAYS = [
  {
    id: "tours",
    label: "Instant tours",
    blurb:
      "Upload listing photographs and receive a walkable model of the home, with camera stops already framed.",
    status: "Soon" as const,
    icon: Camera,
    href: "/tours",
  },
  {
    id: "studio",
    label: "The Studio",
    blurb:
      "Draw rooms, punch openings, choose finishes and furnish a whole property — interior, exterior and site.",
    status: "Live" as const,
    icon: Box,
    href: "/studio",
  },
  {
    id: "copilot",
    label: "The Copilot",
    blurb:
      "Ask for the change in plain language. The copilot answers with typed commands you can review before applying.",
    status: "Soon" as const,
    icon: Sparkles,
    href: "/pricing",
  },
];

export default function HomePage() {
  const starterStats = getStarterShowcaseStats();

  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-hair">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_70%_-10%,rgba(183,110,121,0.16),transparent_60%)]" />
        <div className="relative mx-auto grid max-w-[1240px] gap-12 px-5 pb-16 pt-12 md:px-8 md:pb-24 md:pt-20 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16">
          <div>
            <Reveal>
              <Eyebrow>Elysium Spaces · Spatial property platform</Eyebrow>
            </Reveal>

            <h1 className="display mt-6 text-[clamp(2.6rem,7vw,5.4rem)] leading-[0.94] tracking-[-0.02em]">
              <RevealLine>Walk through it</RevealLine>
              <RevealLine delay={0.08}>
                <em className="italic text-rosegold">before</em> it&rsquo;s built.
              </RevealLine>
            </h1>

            <Reveal delay={0.16}>
              <p className="mt-7 max-w-[46ch] text-[14px] leading-relaxed text-ash md:text-[15px]">
                A buyer opens one link and stands inside the home. Not a gallery of
                renders — a single, precise document that the tour, the design studio
                and the copilot all read and write.
              </p>
            </Reveal>

            <Reveal delay={0.24} className="mt-9 flex flex-wrap items-center gap-3">
              <ButtonLink href="/studio" variant="primary" size="lg">
                Enter the Studio
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
              </ButtonLink>
              <ButtonLink href="/tours" variant="outline" size="lg">
                See the tour programme
              </ButtonLink>
            </Reveal>

            <Reveal delay={0.3} className="mt-10 grid max-w-[520px] grid-cols-3 gap-5 border-t border-hair pt-6">
              <Stat label="Downloaded assets" value="0" sub="Generated on device" />
              <Stat label="Palettes" value="6" sub="One command each" />
              <Stat label="Undo depth" value="100" sub="Steps per document" />
            </Reveal>
          </div>

          <Reveal delay={0.18} className="lg:pt-4">
            <Panel className="h-full p-5 md:p-6">
              <div className="flex items-center justify-between gap-3">
                <Eyebrow>Starter residence</Eyebrow>
                <Badge tone="rose">Open now</Badge>
              </div>
              <h2 className="display mt-3 text-[26px] leading-tight">{starterStats.name}</h2>
              <p className="mt-2 text-[12px] leading-relaxed text-dim">
                A furnished one-level apartment on a private lot: living, kitchen,
                bedroom suite, hall and terrace. Authored entirely in the scene
                document — no imported models.
              </p>

              <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-hair pt-5">
                {[
                  ["Rooms", String(starterStats.rooms)],
                  ["Openings", `${starterStats.openingsPlaced} placed`],
                  ["Objects", String(starterStats.objects)],
                  ["Camera stops", String(starterStats.cameraStops)],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-2">
                    <dt className="text-[10px] uppercase tracking-[0.18em] text-dim">{label}</dt>
                    <dd className="num text-[13px] text-bone">{value}</dd>
                  </div>
                ))}
              </dl>

              <div className="mt-5 border-t border-hair pt-5">
                <p className="text-[10px] uppercase tracking-[0.2em] text-faint">Procedural finishes</p>
                <div className="mt-2 flex gap-1" aria-hidden>
                  {["#e8e5df", "#c9b393", "#8f7d6b", "#b76e79", "#2c2c2a"].map((color) => (
                    <span
                      key={color}
                      className="h-6 flex-1 border border-black/40"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>

              <Link
                href="/studio"
                className="mt-5 flex items-center justify-between border-t border-hair pt-4 text-[10px] uppercase tracking-[0.2em] text-rosegold transition-colors hover:text-rosegold-light"
              >
                Open the residence
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </Panel>
          </Reveal>
        </div>
      </section>

      {/* ── Three ways in ────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-[1240px] px-5 py-16 md:px-8 md:py-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Eyebrow>Three ways in</Eyebrow>
            <h2 className="display mt-3 text-[clamp(1.9rem,3.6vw,2.9rem)] leading-tight">
              One document, three surfaces.
            </h2>
          </div>
          <p className="max-w-[38ch] text-[12px] leading-relaxed text-dim">
            Every edit — a moved sofa, a new facade, an AI instruction — is a typed
            command. That is why the tour and the studio can never disagree.
          </p>
        </div>

        <Hairline className="mt-8" />

        <div className="grid gap-px bg-hair md:grid-cols-3">
          {WAYS.map((way, index) => {
            const Icon = way.icon;
            return (
              <Reveal key={way.id} delay={index * 0.08} className="bg-void">
                <div className="flex h-full flex-col gap-4 p-6">
                  <div className="flex items-center justify-between">
                    <span className="grid h-9 w-9 place-items-center border border-hair-strong text-rosegold">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <Badge tone={way.status === "Live" ? "signal" : "gold"}>{way.status}</Badge>
                  </div>
                  <div>
                    <h3 className="text-[15px] text-bone">{way.label}</h3>
                    <p className="mt-2 text-[12px] leading-relaxed text-dim">{way.blurb}</p>
                  </div>
                  <Link
                    href={way.href}
                    className="mt-auto flex items-center justify-between border-t border-hair pt-4 text-[10px] uppercase tracking-[0.18em] text-ash transition-colors hover:text-bone"
                  >
                    {way.status === "Live" ? "Open" : "Programme"}
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* ── Honest status ────────────────────────────────────────────────── */}
      <section className="border-y border-hair bg-[#080808]">
        <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-16 md:grid-cols-2 md:px-8 md:py-20">
          <div>
            <Eyebrow>Shipping honestly</Eyebrow>
            <h2 className="display mt-3 text-[clamp(1.8rem,3.2vw,2.6rem)] leading-tight">
              What this build does, and what it does not.
            </h2>
            <p className="mt-4 max-w-[44ch] text-[12px] leading-relaxed text-dim">
              No feature is shown as working unless it is. Anything unfinished carries
              a visible label, and the interface never asks for a key it does not use.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <Badge tone="signal">Works now</Badge>
              <ul className="mt-3 flex flex-col gap-2 text-[12px] leading-relaxed text-ash">
                <li>· Studio editing with 100-step undo</li>
                <li>· Procedural architecture, furniture and finishes</li>
                <li>· Palettes applied as one atomic command batch</li>
                <li>· Share links that carry the whole scene</li>
                <li>· Local save in the browser</li>
              </ul>
            </div>
            <div>
              <Badge tone="gold">Not built yet</Badge>
              <ul className="mt-3 flex flex-col gap-2 text-[12px] leading-relaxed text-dim">
                <li>· Photo-to-tour reconstruction</li>
                <li>· The AI copilot</li>
                <li>· Listings, accounts and publishing</li>
                <li>· GLB and PDF export</li>
                <li>· Payments and memberships</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ── Close ────────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-[1240px] px-5 py-16 md:px-8 md:py-24">
        <div className="flex flex-col items-start justify-between gap-8 border border-hair bg-[radial-gradient(90%_140%_at_10%_0%,rgba(183,110,121,0.12),transparent_60%)] p-8 md:flex-row md:items-center md:p-12">
          <div>
            <Eyebrow>The invitation</Eyebrow>
            <h2 className="display mt-3 max-w-[26ch] text-[clamp(1.8rem,3.4vw,2.8rem)] leading-tight">
              Stand in the room before the room exists.
            </h2>
          </div>
          <ButtonLink href="/studio" variant="primary" size="lg" className="shrink-0">
            Enter the Studio
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
