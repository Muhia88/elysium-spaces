import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { compileDocument, disposeCompiled } from "@/lib/engine/compile";
import { createStarterDocument } from "./defaults";
import { getStarterShowcaseStats } from "./showcase";

const mockStore = vi.hoisted(() => new Map<string, unknown>());

vi.mock("idb-keyval", () => ({
  get: vi.fn(async (key: string) => mockStore.get(key)),
  set: vi.fn(async (key: string, val: unknown) => {
    mockStore.set(key, val);
  }),
  del: vi.fn(async (key: string) => {
    mockStore.delete(key);
  }),
}));

import {
  deleteScene,
  encodeScene,
  listSceneIds,
  listScenes,
  loadScene,
  saveScene,
} from "./persistence";
import { resolveInitialSession } from "./session";

describe("IndexedDB persistence & Studio session load path", () => {
  beforeEach(() => {
    mockStore.clear();
    vi.stubGlobal("window", {});
  });

  it("saves, loads, lists newest-first, skips corrupt entries, and deletes scenes", async () => {
    const older = { ...createStarterDocument(), id: "scene-old", name: "Villa Old", updatedAt: 1000 };
    const newer = { ...createStarterDocument(), id: "scene-new", name: "Villa New", updatedAt: 2000 };

    await saveScene(older);
    await saveScene(newer);
    await saveScene(newer); // re-saving same id must not duplicate index entries

    expect(await listSceneIds()).toEqual(["scene-old", "scene-new"]);

    // Inject a corrupt entry in the index to verify graceful filtering.
    mockStore.set("elysium:scenes:index", ["scene-old", "scene-corrupt", "scene-new"]);
    mockStore.set("elysium:scene:scene-corrupt", { broken: true });

    const loaded = await listScenes();
    expect(loaded.map((doc) => doc.id)).toEqual(["scene-new", "scene-old"]);
    expect(await loadScene("scene-corrupt")).toBeNull();

    await deleteScene("scene-old");
    expect((await listScenes()).map((doc) => doc.id)).toEqual(["scene-new"]);
  });

  it("resolves a valid #doc= share link ahead of IndexedDB without overwriting saved scenes", async () => {
    const savedDoc = { ...createStarterDocument(), id: "saved-1", name: "Saved Villa", updatedAt: 5000 };
    await saveScene(savedDoc);

    const sharedDoc = { ...createStarterDocument(), id: "shared-1", name: "Shared Villa", updatedAt: 9000 };
    const token = encodeScene(sharedDoc);

    const loadSavedScenes = vi.fn(async () => [savedDoc]);
    const result = await resolveInitialSession({
      hash: `#doc=${token}`,
      loadSavedScenes,
    });

    expect(result.shareStatus).toBe("loaded");
    expect(result.sharedDoc?.id).toBe("shared-1");
    expect(result.sharedDoc?.name).toBe("Shared Villa");
    expect(result.restorable).toBeNull();
    expect(loadSavedScenes).not.toHaveBeenCalled();
  });

  it("surfaces the newest saved IndexedDB scene when no #doc= hash is present", async () => {
    const older = { ...createStarterDocument(), id: "old", name: "Older", updatedAt: 100 };
    const newest = { ...createStarterDocument(), id: "new", name: "Newest", updatedAt: 200 };
    await saveScene(older);
    await saveScene(newest);

    const result = await resolveInitialSession({ hash: "" });
    expect(result.shareStatus).toBe("none");
    expect(result.sharedDoc).toBeNull();
    expect(result.restorable?.id).toBe("new");
  });

  it("marks invalid #doc= tokens and still offers IndexedDB restore if available", async () => {
    const savedDoc = { ...createStarterDocument(), id: "saved-2", name: "Saved", updatedAt: 300 };
    await saveScene(savedDoc);

    const result = await resolveInitialSession({ hash: "#doc=not-a-valid-token" });
    expect(result.shareStatus).toBe("invalid");
    expect(result.sharedDoc).toBeNull();
    expect(result.restorable?.id).toBe("saved-2");
  });

  it("returns null restorable cleanly when IndexedDB throws or is empty", async () => {
    const emptyResult = await resolveInitialSession({ hash: "" });
    expect(emptyResult).toEqual({ sharedDoc: null, shareStatus: "none", restorable: null });

    const errorResult = await resolveInitialSession({
      hash: "",
      loadSavedScenes: async () => {
        throw new Error("IndexedDB blocked");
      },
    });
    expect(errorResult).toEqual({ sharedDoc: null, shareStatus: "none", restorable: null });
  });
});

describe("Landing page metrics stay synced with createStarterDocument()", () => {
  it("matches compiled starter scene counts exactly", () => {
    const doc = createStarterDocument();
    const compiled = compileDocument(doc);
    try {
      const stats = getStarterShowcaseStats();
      expect(stats).toEqual({
        name: doc.name,
        rooms: compiled.stats.rooms,
        openingsPlaced: compiled.stats.placedOpenings,
        objects: compiled.stats.objects,
        cameraStops: doc.camera.stops.length,
      });
    } finally {
      disposeCompiled(compiled);
    }
  });

  it("derives app/(site)/page.tsx copy from getStarterShowcaseStats without hardcoded stale counts", () => {
    const pageSource = fs.readFileSync(
      path.join(process.cwd(), "app", "(site)", "page.tsx"),
      "utf8"
    );
    expect(pageSource).toContain("getStarterShowcaseStats");
    expect(pageSource).not.toContain('"6 placed"');
    expect(pageSource).not.toContain('["Objects", "30"]');
  });

  it("offsets <main> in app/(site)/layout.tsx for the 68px fixed SiteHeader", () => {
    const layoutSource = fs.readFileSync(
      path.join(process.cwd(), "app", "(site)", "layout.tsx"),
      "utf8"
    );
    const headerSource = fs.readFileSync(
      path.join(process.cwd(), "components", "site", "Header.tsx"),
      "utf8"
    );
    expect(headerSource).toContain("h-[68px]");
    expect(layoutSource).toContain("pt-[68px]");
  });
});
