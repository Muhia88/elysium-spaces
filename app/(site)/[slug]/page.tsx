import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { Badge, Eyebrow, Panel } from "@/components/ui/Primitives";
import { ButtonLink } from "@/components/ui/Button";

/**
 * Honest placeholders for the navigation the header and footer already ship.
 *
 * These routes are real rather than 404s because the nav links exist, but
 * nothing here pretends to work. Unknown slugs still 404.
 */

type Page = { title: string; eyebrow: string; blurb: string; detail: string };

const PAGES: Record<string, Page> = {
  listings: {
    eyebrow: "Residences",
    title: "Listings are not open yet",
    blurb:
      "The listing index will show photographed properties with their walkable tour, price, beds, baths and land size.",
    detail: "Until then, the Studio is the only complete surface in this build.",
  },
  tours: {
    eyebrow: "Tour programme",
    title: "Photo-to-tour is coming",
    blurb:
      "Upload a set of listing photographs and receive a walkable model with camera stops already framed.",
    detail:
      "The reconstruction pipeline is not implemented. No upload form is shown until the pipeline exists.",
  },
  pricing: {
    eyebrow: "Membership",
    title: "Plans are not on sale",
    blurb:
      "Plan entitlements and limits are already modelled in the codebase, but there is no checkout and nothing to buy.",
    detail: "The studio runs in full on this device without an account.",
  },
  dashboard: {
    eyebrow: "Workspace",
    title: "Accounts are not open",
    blurb:
      "A workspace will hold projects, media, published tours and team seats. Today the Studio saves scenes locally in your browser.",
    detail: "No sign-in, no server storage, no billing.",
  },
  contact: {
    eyebrow: "Concierge",
    title: "The desk is not staffed yet",
    blurb:
      "Concierge, white-label and partnership enquiries will be answered here once the team is in place.",
    detail: "No contact form is shown because there is nowhere for it to send.",
  },
  explore: {
    eyebrow: "Explore",
    title: "The map is not live",
    blurb:
      "Natural-language property search, filters and a map view are planned, backed by the same scene document.",
    detail: "Search is not wired to a model or an index in this build.",
  },
};

export function generateStaticParams() {
  return Object.keys(PAGES).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = PAGES[slug];
  return {
    title: page ? page.title : "Not found",
    robots: { index: false, follow: false },
  };
}

export default async function PlaceholderPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = PAGES[slug];
  if (!page) notFound();

  return (
    <section className="mx-auto max-w-[900px] px-5 py-20 md:px-8 md:py-28">
      <Badge tone="gold">Coming soon</Badge>
      <Eyebrow className="mt-8">{page.eyebrow}</Eyebrow>
      <h1 className="display mt-3 text-[clamp(2rem,5vw,3.6rem)] leading-[1.02]">{page.title}</h1>
      <p className="mt-6 max-w-[52ch] text-[14px] leading-relaxed text-ash">{page.blurb}</p>
      <p className="mt-3 max-w-[52ch] text-[12px] leading-relaxed text-dim">{page.detail}</p>

      <Panel className="mt-10 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[12px] text-bone">The Studio is available now.</p>
          <p className="mt-1 text-[11px] text-dim">Design, furnish and share a residence in this build.</p>
        </div>
        <ButtonLink href="/studio" variant="outline">
          Open the Studio
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </ButtonLink>
      </Panel>

      <Link href="/" className="mt-10 inline-block text-[10px] uppercase tracking-[0.2em] text-dim transition-colors hover:text-bone">
        ← Back to the overview
      </Link>
    </section>
  );
}
