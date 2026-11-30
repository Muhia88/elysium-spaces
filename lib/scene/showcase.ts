import { compileDocument, disposeCompiled } from "@/lib/engine/compile";
import { createStarterDocument } from "./defaults";

export type StarterShowcaseStats = {
  name: string;
  rooms: number;
  openingsPlaced: number;
  objects: number;
  cameraStops: number;
};

/**
 * Derive landing page metrics directly from `createStarterDocument()` and the
 * scene compiler so marketing copy can never drift out of sync with the scene.
 */
export function getStarterShowcaseStats(): StarterShowcaseStats {
  const doc = createStarterDocument();
  const compiled = compileDocument(doc);
  try {
    return {
      name: doc.name,
      rooms: compiled.stats.rooms,
      openingsPlaced: compiled.stats.placedOpenings,
      objects: compiled.stats.objects,
      cameraStops: doc.camera.stops.length,
    };
  } finally {
    disposeCompiled(compiled);
  }
}
