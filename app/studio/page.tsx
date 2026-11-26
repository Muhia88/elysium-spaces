import type { Metadata } from "next";
import { Studio } from "@/components/studio/Studio";

export const metadata: Metadata = {
  title: "Studio",
  description:
    "Design a residence from the lot line in: rooms, openings, roofs, site and furniture, all in one walkable document.",
  robots: { index: false, follow: false },
};

export default function StudioPage() {
  return <Studio />;
}
