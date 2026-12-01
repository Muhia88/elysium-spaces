import { createStarterDocument } from "@/lib/scene/defaults";
import type { SceneDocument } from "@/lib/schema/scene";

export type TourEntry = {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  location: string;
  doc: SceneDocument;
};

/**
 * Backend-agnostic loader interface for buyer tours.
 * Currently backed by a static demo registry; a database or API loader can
 * replace this implementation without changing `/tour/[id]` or `TourViewer`.
 */
export interface TourLoader {
  loadTour(id: string): Promise<TourEntry | null>;
  listTours(): Promise<TourEntry[]>;
}

const PENTHOUSE_DOC = createStarterDocument("doc_penthouse_vii");

const DEMO_TOURS: TourEntry[] = [
  {
    id: "penthouse-vii",
    slug: "penthouse-vii",
    title: PENTHOUSE_DOC.name,
    subtitle: "Private-lot residence · 6 rooms · Golden hour",
    location: "Nairobi",
    doc: PENTHOUSE_DOC,
  },
];

const TOUR_BY_KEY = new Map<string, TourEntry>();
for (const entry of DEMO_TOURS) {
  TOUR_BY_KEY.set(entry.id, entry);
  TOUR_BY_KEY.set(entry.slug, entry);
  TOUR_BY_KEY.set(entry.doc.id, entry);
}

export const staticTourLoader: TourLoader = {
  async loadTour(id: string): Promise<TourEntry | null> {
    const normalized = decodeURIComponent(id).trim().toLowerCase();
    return TOUR_BY_KEY.get(normalized) ?? null;
  },
  async listTours(): Promise<TourEntry[]> {
    return DEMO_TOURS;
  },
};

export async function loadTourById(id: string): Promise<TourEntry | null> {
  return staticTourLoader.loadTour(id);
}

export function listStaticTourIds(): string[] {
  return DEMO_TOURS.map((entry) => entry.id);
}
