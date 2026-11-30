import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";
import { parseScene, type SceneDocument } from "@/lib/scene/schema";

/**
 * Deterministic round-trip serialization for SceneDocument.
 *
 * Pure and DOM-free so tests, CLI tools, share links, and server routes share
 * the exact same JSON and compressed token format.
 */

export const SCENE_FORMAT = "elysium.scene";

export type DeserializeResult =
  | { ok: true; doc: SceneDocument }
  | { ok: false; error: string };

/** Serialize a SceneDocument to validated canonical JSON. */
export function serializeScene(doc: SceneDocument, pretty = false): string {
  const valid = parseScene(doc);
  return JSON.stringify(valid, null, pretty ? 2 : undefined);
}

/** Parse and validate a JSON string into a SceneDocument; throws on invalid data. */
export function deserializeScene(json: string): SceneDocument {
  const parsedJson: unknown = JSON.parse(json);
  return parseScene(parsedJson);
}

/** Non-throwing JSON deserialization for untrusted input. */
export function safeDeserializeScene(json: string): DeserializeResult {
  try {
    return { ok: true, doc: deserializeScene(json) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Invalid scene JSON.",
    };
  }
}

/** Compress a SceneDocument into a URL-safe `#doc=` share token. */
export function encodeSceneToken(doc: SceneDocument): string {
  return compressToEncodedURIComponent(serializeScene(doc));
}

/** Decode and validate a URL-safe `#doc=` share token. Returns null if invalid. */
export function decodeSceneToken(token: string): SceneDocument | null {
  try {
    const json = decompressFromEncodedURIComponent(token);
    if (!json) return null;
    const result = safeDeserializeScene(json);
    return result.ok ? result.doc : null;
  } catch {
    return null;
  }
}

export const encodeScene = encodeSceneToken;
export const decodeScene = decodeSceneToken;
