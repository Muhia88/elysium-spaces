import { get, set, del } from "idb-keyval";
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";
import { parseScene, SceneDocument } from "@/lib/schema/scene";

/**
 * Persistence.
 *
 * Scene documents live in the browser's IndexedDB (via idb-keyval) so a
 * workspace survives a refresh and works offline. Share links compress the same
 * document with lz-string into a URL fragment — no server round-trip, and no
 * secrets anywhere near the client.
 *
 * Everything here is client-only; the module guards itself so it can be
 * imported from server components without touching IndexedDB.
 */

const INDEX_KEY = "elysium:scenes:index";
const sceneKey = (id: string) => `elysium:scene:${id}`;

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export async function saveScene(doc: SceneDocument): Promise<void> {
  if (!isBrowser()) return;
  await set(sceneKey(doc.id), doc);
  const index = await listSceneIds();
  if (!index.includes(doc.id)) await set(INDEX_KEY, [...index, doc.id]);
}

export async function listSceneIds(): Promise<string[]> {
  if (!isBrowser()) return [];
  const index = await get<string[]>(INDEX_KEY);
  return index ?? [];
}

export async function loadScene(id: string): Promise<SceneDocument | null> {
  if (!isBrowser()) return null;
  const raw = await get<SceneDocument>(sceneKey(id));
  if (!raw) return null;
  try {
    return parseScene(raw);
  } catch {
    return null;
  }
}

export async function deleteScene(id: string): Promise<void> {
  if (!isBrowser()) return;
  await del(sceneKey(id));
  const index = await listSceneIds();
  await set(INDEX_KEY, index.filter((entry) => entry !== id));
}

/** Newest-first list of stored documents (broken entries are skipped). */
export async function listScenes(): Promise<SceneDocument[]> {
  const ids = await listSceneIds();
  const docs = await Promise.all(ids.map((id) => loadScene(id)));
  return docs
    .filter((doc): doc is SceneDocument => doc !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Compress a document into a URL-safe share token. */
export function encodeScene(doc: SceneDocument): string {
  return compressToEncodedURIComponent(JSON.stringify(doc));
}

/** Reverse `encodeScene`. Returns null for anything that is not a valid scene. */
export function decodeScene(token: string): SceneDocument | null {
  try {
    const json = decompressFromEncodedURIComponent(token);
    if (!json) return null;
    return parseScene(JSON.parse(json));
  } catch {
    return null;
  }
}
