import { describe, expect, it } from "vitest";
import { compileDocument } from "@/lib/engine/compile";
import { PALETTES, paletteCommands, unknownSlots } from "./palette";
import { applyCommand, parseCommand } from "./commands";
import { createEmptyDocument, createStarterDocument } from "./defaults";

/**
 * The command layer is the only way a document changes, so it gets direct
 * coverage: immutability, validation, cascades, duplicates and defaults.
 */

describe("scene commands", () => {
  it("starts from a valid document", () => {
    const doc = createStarterDocument();
    expect(doc.levels).toHaveLength(1);
    expect(doc.levels[0].rooms).toHaveLength(6);
    expect(doc.camera.stops.length).toBeGreaterThan(0);
  });

  it("applies a rename without mutating the input", () => {
    const doc = createStarterDocument();
    const result = applyCommand(doc, { type: "doc.rename", name: "Villa Nova" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.doc.name).toBe("Villa Nova");
    expect(doc.name).toBe("Penthouse VII");
  });

  it("moves an object", () => {
    const doc = createStarterDocument();
    const result = applyCommand(doc, { type: "object.update", id: "obj_sofa", patch: { position: [1, 0, 1] } });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const sofa = result.doc.objects.find((object) => object.id === "obj_sofa");
      expect(sofa?.position).toEqual([1, 0, 1]);
    }
  });

  it("duplicates an object and reports the new id", () => {
    const doc = createStarterDocument();
    const result = applyCommand(doc, { type: "object.duplicate", id: "obj_sofa" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.result).toEqual({ id: expect.any(String) });
      expect(result.doc.objects).toHaveLength(doc.objects.length + 1);
    }
  });

  it("rejects an unknown id instead of throwing", () => {
    const doc = createStarterDocument();
    const result = applyCommand(doc, { type: "object.update", id: "nope", patch: { name: "x" } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("nope");
  });

  it("cascades room removal to its contents", () => {
    const doc = createStarterDocument();
    const result = applyCommand(doc, { type: "room.remove", id: "r_living" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.doc.objects.some((object) => object.roomId === "r_living")).toBe(false);
      expect(result.doc.openings.some((opening) => opening.roomId === "r_living")).toBe(false);
    }
  });

  it("cascades level removal to the whole storey", () => {
    const doc = createStarterDocument();
    const result = applyCommand(doc, { type: "level.remove", id: "l00" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.doc.levels).toHaveLength(0);
      expect(result.doc.objects).toHaveLength(0);
      expect(result.doc.openings).toHaveLength(0);
      expect(result.doc.camera.stops).toHaveLength(0);
    }
  });

  it("parses untrusted JSON and rejects bad payloads", () => {
    const good = parseCommand({ type: "doc.style", patch: { mood: "cool" } });
    expect(good.ok).toBe(true);
    const bad = parseCommand({ type: "doc.rename", name: "" });
    expect(bad.ok).toBe(false);
  });

  it("deep-merges nested site patches instead of clobbering siblings", () => {
    const doc = createStarterDocument();
    const result = applyCommand(doc, { type: "site.update", patch: { pool: { coping: "stone.basalt" } } });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.doc.site.pool.coping).toBe("stone.basalt");
      // Untouched values on the same nested object survive.
      expect(result.doc.site.pool.size).toEqual(doc.site.pool.size);
      expect(result.doc.site.pool.deck).toBe(doc.site.pool.deck);
      // Sibling branches survive too.
      expect(result.doc.site.lot.size).toEqual(doc.site.lot.size);
      expect(result.doc.site.exterior.facade).toBe(doc.site.exterior.facade);
    }
  });

  it("resets an object size override", () => {
    const doc = createStarterDocument();
    const sized = applyCommand(doc, { type: "object.update", id: "obj_sofa", patch: { size: [3, 1, 1.2] } });
    expect(sized.ok).toBe(true);
    if (!sized.ok) return;
    const reset = applyCommand(sized.doc, { type: "object.resetSize", id: "obj_sofa" });
    expect(reset.ok).toBe(true);
    if (reset.ok) expect(reset.doc.objects.find((object) => object.id === "obj_sofa")?.size).toBeUndefined();
  });
});

describe("palette commands", () => {
  it("resolves every slot to a real material", () => {
    for (const palette of PALETTES) {
      expect(unknownSlots(palette)).toEqual([]);
    }
  });

  it("restyles rooms, site and style in one batch", () => {
    const doc = createStarterDocument();
    const commands = paletteCommands(doc, "modern-noir");
    expect(commands.length).toBeGreaterThan(doc.levels[0].rooms.length);

    let current = doc;
    for (const command of commands) {
      const result = applyCommand(current, command);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      current = result.doc;
    }

    expect(current.style.preset).toBe("modern-noir");
    const living = current.levels[0].rooms.find((room) => room.id === "r_living");
    expect(living?.floorMaterial).toBe("wood.smoked");
    expect(current.site.exterior.facade).toBe("concrete.grey");
    expect(current.site.pool.deck).toBe("wood.ipe");
  });
});

describe("starter document compiles", () => {
  const doc = createStarterDocument();
  const compiled = compileDocument(doc);

  it("places every authored opening", () => {
    expect(compiled.stats.placedOpenings).toBe(doc.openings.length);
    expect(compiled.notes).toEqual([]);
  });

  it("produces merged buffers and lights", () => {
    expect(compiled.geometries.length).toBeGreaterThan(5);
    expect(compiled.stats.triangles).toBeGreaterThan(1000);
    expect(compiled.lights.length).toBeGreaterThan(0);
  });

  it("compiles a blank document", () => {
    const result = compileDocument(createEmptyDocument());
    expect(result.stats.rooms).toBe(1);
  });
});
