import { describe, expect, it } from "vitest";
import { compileDocument } from "@/lib/engine/compile";
import { PALETTES, paletteCommands, unknownSlots } from "./palette";
import { applyCommand, parseCommand, type SceneCommand } from "./commands";
import { createEmptyDocument, createStarterDocument } from "./defaults";
import {
  deserializeScene,
  decodeSceneToken,
  encodeSceneToken,
  safeDeserializeScene,
  serializeScene,
} from "./serialize";
import {
  validateObjectsInRooms,
  validateOpeningsOnWalls,
  validateScene,
  validateWallClosure,
} from "./validators";
import { SceneDocument, type Wall } from "./schema";
import { useSceneStore } from "@/store/useSceneStore";

/** Strip `updatedAt` timestamps when comparing exact pre-edit vs undone documents. */
function canonical(doc: SceneDocument): Omit<SceneDocument, "updatedAt"> {
  const { updatedAt: _ignored, ...rest } = doc;
  void _ignored;
  return rest;
}

/** Execute a command, assert success, undo via its returned inverse, and assert exact restoration. */
function expectUndoExact(doc: SceneDocument, command: SceneCommand) {
  const parsed = parseCommand(command);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) throw new Error(parsed.error);

  const applied = applyCommand(doc, parsed.command);
  expect(applied.ok).toBe(true);
  if (!applied.ok) throw new Error(applied.error);

  const inverseParsed = parseCommand(applied.inverse);
  expect(inverseParsed.ok).toBe(true);
  if (!inverseParsed.ok) throw new Error(inverseParsed.error);

  const undone = applyCommand(applied.doc, inverseParsed.command);
  expect(undone.ok).toBe(true);
  if (!undone.ok) throw new Error(undone.error);

  expect(canonical(undone.doc)).toEqual(canonical(doc));
  return applied;
}

describe("scene schema & defaults", () => {
  it("parses starter document with walls, variants, lightingSets, and metadata defaults", () => {
    const doc = createStarterDocument();
    expect(doc.levels).toHaveLength(1);
    expect(doc.levels[0].rooms).toHaveLength(6);
    expect(doc.walls).toEqual([]);
    expect(doc.lightingSets).toEqual([]);
    expect(doc.variants).toEqual([]);
    expect(doc.metadata.unitSystem).toBe("metric");
    expect(doc.metadata.status).toBe("draft");
    expect(doc.camera.stops.length).toBeGreaterThan(0);
  });

  it("fills safe defaults on minimal SceneDocument input", () => {
    const doc = SceneDocument.parse({ id: "doc_min", name: "Minimal" });
    expect(doc.version).toBe(1);
    expect(doc.site.lot.size).toEqual([44, 40]);
    expect(doc.lighting.time).toBe("golden");
    expect(doc.metadata.source).toBe("studio");
  });
});

describe("document commands & undo", () => {
  it("applies and undoes doc.rename without mutating input", () => {
    const doc = createStarterDocument();
    const res = expectUndoExact(doc, { type: "doc.rename", name: "Villa Nova" });
    expect(res.doc.name).toBe("Villa Nova");
    expect(doc.name).toBe("Penthouse VII");
  });

  it("applies and undoes doc.setSlug including restoring undefined", () => {
    expectUndoExact(createEmptyDocument(), { type: "doc.setSlug", slug: "untitled" });
    expectUndoExact(createStarterDocument(), { type: "doc.setSlug", slug: "villa-nova" });
  });

  it("applies and undoes doc.style, doc.lighting, doc.seed, doc.metadata, and doc.replace", () => {
    const doc = createStarterDocument();
    expectUndoExact(doc, { type: "doc.style", patch: { mood: "cool", accent: "steel" } });
    expectUndoExact(doc, { type: "doc.lighting", patch: { time: "dusk", exposure: 0.85 } });
    expectUndoExact(doc, { type: "doc.seed", seed: 99 });
    expectUndoExact(doc, { type: "doc.metadata", patch: { author: "Ada", status: "published" } });
    expectUndoExact(doc, { type: "doc.replace", doc: createEmptyDocument() });
  });
});

describe("object commands & undo", () => {
  it("applies and undoes placeObject with generated id", () => {
    const doc = createStarterDocument();
    const res = expectUndoExact(doc, {
      type: "placeObject",
      object: {
        def: "armchair",
        kind: "furniture",
        position: [-3, 0, -2],
        rotation: 0.4,
        levelId: "l00",
        roomId: "r_living",
        materials: {},
        locked: false,
        hidden: false,
      },
    });
    expect(res.result).toEqual({ id: expect.any(String) });
    expect(res.doc.objects).toHaveLength(doc.objects.length + 1);
  });

  it("applies and undoes moveObject including roomId assignment and clearing", () => {
    const doc = createStarterDocument();
    const moved = expectUndoExact(doc, {
      type: "moveObject",
      id: "obj_sofa",
      position: [2.2, 0, -2.0],
      roomId: "r_kitchen",
    });
    expect(moved.doc.objects.find((o) => o.id === "obj_sofa")?.roomId).toBe("r_kitchen");

    const placed = applyCommand(doc, {
      type: "placeObject",
      object: {
        id: "obj_unassigned",
        def: "planter",
        kind: "plant",
        position: [10, 0, 10],
        rotation: 0,
        levelId: "l00",
        materials: {},
        locked: false,
        hidden: false,
      },
    });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expectUndoExact(placed.doc, {
      type: "moveObject",
      id: "obj_unassigned",
      position: [-3, 0, -1],
      roomId: "r_living",
    });
  });

  it("applies and undoes rotateObject", () => {
    const doc = createStarterDocument();
    const rotated = expectUndoExact(doc, { type: "rotateObject", id: "obj_sofa", rotation: Math.PI / 2 });
    expect(rotated.doc.objects.find((o) => o.id === "obj_sofa")?.rotation).toBeCloseTo(Math.PI / 2);
  });

  it("applies and undoes deleteObject at exact array index", () => {
    const doc = createStarterDocument();
    const deleted = expectUndoExact(doc, { type: "deleteObject", id: "obj_sofa" });
    expect(deleted.doc.objects).toHaveLength(doc.objects.length - 1);
    expect(deleted.doc.objects.some((o) => o.id === "obj_sofa")).toBe(false);
  });

  it("applies and undoes object.add, object.update, object.remove, object.duplicate, and object.resetSize", () => {
    const doc = createStarterDocument();
    expectUndoExact(doc, {
      type: "object.add",
      object: {
        id: "obj_extra",
        def: "stool",
        kind: "furniture",
        position: [-2, 0, -2],
        rotation: 0,
        levelId: "l00",
        roomId: "r_living",
        materials: {},
        locked: false,
        hidden: false,
      },
    });
    expectUndoExact(doc, { type: "object.update", id: "obj_sofa", patch: { size: [3, 0.9, 1.1], locked: true } });
    expectUndoExact(doc, { type: "object.remove", id: "obj_sofa" });
    const dup = expectUndoExact(doc, { type: "object.duplicate", id: "obj_sofa" });
    expect(dup.result).toEqual({ id: expect.any(String) });
    expectUndoExact(doc, { type: "object.resetSize", id: "obj_island" });
  });
});

describe("material, variant & lighting commands", () => {
  it("applies and undoes setMaterial on object slots", () => {
    const doc = createStarterDocument();
    const swapped = expectUndoExact(doc, {
      type: "setMaterial",
      target: { kind: "object", id: "obj_sofa", slot: "primary", materialId: "leather.cognac" },
    });
    expect(swapped.doc.objects.find((o) => o.id === "obj_sofa")?.materials.primary).toBe("leather.cognac");
    expectUndoExact(swapped.doc, {
      type: "setMaterial",
      target: { kind: "object", id: "obj_sofa", slot: "primary", materialId: "fabric.velvet.ink" },
    });
  });

  it("applies and undoes setMaterial on room floor, wall, and ceiling", () => {
    const doc = createStarterDocument();
    expectUndoExact(doc, {
      type: "setMaterial",
      target: { kind: "room", id: "r_living", surface: "floor", materialId: "wood.walnut" },
    });
    expectUndoExact(doc, {
      type: "setMaterial",
      target: { kind: "room", id: "r_living", surface: "wall", materialId: "clay.plaster" },
    });
    expectUndoExact(doc, {
      type: "setMaterial",
      target: { kind: "room", id: "r_living", surface: "ceiling", materialId: "wood.ash" },
    });
  });

  it("applies and undoes setMaterial on walls, openings, features, levels, and site", () => {
    const wallRes = applyCommand(createStarterDocument(), {
      type: "addWall",
      wall: {
        id: "w_mat",
        levelId: "l00",
        start: [-2, 0],
        end: [2, 0],
        thickness: 0.18,
        height: 3,
        material: "plaster.white",
        interior: true,
      },
    });
    expect(wallRes.ok).toBe(true);
    if (!wallRes.ok) return;
    const doc = wallRes.doc;

    expectUndoExact(doc, { type: "setMaterial", target: { kind: "wall", id: "w_mat", materialId: "stone.basalt" } });
    expectUndoExact(doc, { type: "setMaterial", target: { kind: "opening", id: "o_entry", part: "frame", materialId: "metal.brass" } });
    expectUndoExact(doc, { type: "setMaterial", target: { kind: "opening", id: "o_living_window", part: "glass", materialId: "glass.smoked" } });
    expectUndoExact(doc, { type: "setMaterial", target: { kind: "feature", id: "f_terrace_rail", slot: "accent", materialId: "metal.brass" } });
    expectUndoExact(doc, { type: "setMaterial", target: { kind: "level", id: "l00", surface: "roof", materialId: "stone.limestone" } });
    expectUndoExact(doc, { type: "setMaterial", target: { kind: "site", surface: "facade", materialId: "concrete.grey" } });
    expectUndoExact(doc, { type: "setMaterial", target: { kind: "site", surface: "poolWater", materialId: "tile.mosaic.deptun" } });
  });

  it("applies and undoes applyVariant for built-in palettes", () => {
    const doc = createStarterDocument();
    const noir = expectUndoExact(doc, { type: "applyVariant", variantId: "modern-noir" });
    expect(noir.doc.style.preset).toBe("modern-noir");
    expect(noir.doc.activeVariantId).toBe("modern-noir");
    expect(noir.doc.levels[0].rooms.find((r) => r.id === "r_living")?.floorMaterial).toBe("wood.smoked");
  });

  it("applies and undoes applyVariant for custom document variants and variant.upsert/remove", () => {
    const doc = createStarterDocument();
    const withVar = expectUndoExact(doc, {
      type: "variant.upsert",
      variant: {
        id: "var_custom",
        label: "Gallery Brass",
        style: { preset: "custom", palette: "warm", accent: "brass", mood: "evening" },
        lightingSetId: "gallery-dusk",
        objectMaterials: { obj_sofa: { primary: "fabric.velvet.ink" } },
        roomMaterials: { r_living: { floor: "wood.walnut" } },
      },
    });
    const applied = expectUndoExact(withVar.doc, { type: "applyVariant", variantId: "var_custom" });
    expect(applied.doc.lighting.time).toBe("dusk");
    expect(applied.doc.objects.find((o) => o.id === "obj_sofa")?.materials.primary).toBe("fabric.velvet.ink");
    expectUndoExact(withVar.doc, { type: "variant.remove", id: "var_custom" });
  });

  it("applies and undoes setLighting for lighting sets and patches", () => {
    const doc = createStarterDocument();
    const dusk = expectUndoExact(doc, { type: "setLighting", lightingSetId: "gallery-dusk" });
    expect(dusk.doc.lighting.time).toBe("dusk");
    expect(dusk.doc.activeLightingSetId).toBe("gallery-dusk");
    expectUndoExact(dusk.doc, { type: "setLighting", patch: { exposure: 1.35, fog: 0.05 } });

    const custom = expectUndoExact(doc, {
      type: "lightingSet.upsert",
      lightingSet: {
        id: "ls_sunset",
        label: "Sunset",
        lighting: { time: "golden", exposure: 1.2, interiorMix: 0.7, accent: true, shadows: true, bloom: 0.5, fog: 0.2, env: "coast" },
      },
    });
    expectUndoExact(custom.doc, { type: "setLighting", lightingSetId: "ls_sunset" });
    expectUndoExact(custom.doc, { type: "lightingSet.remove", id: "ls_sunset" });
  });
});

describe("architecture, site, camera, materials & media commands", () => {
  it("applies and undoes addWall, wall.update, and wall.remove", () => {
    const doc = createStarterDocument();
    const added = expectUndoExact(doc, {
      type: "addWall",
      wall: {
        id: "w_part",
        levelId: "l00",
        start: [-2, -2],
        end: [-2, 1],
        thickness: 0.16,
        height: 3,
        material: "plaster.warm",
        interior: true,
      },
    });
    expectUndoExact(added.doc, { type: "wall.update", id: "w_part", patch: { thickness: 0.22, roomId: "r_living" } });
    expectUndoExact(added.doc, { type: "wall.remove", id: "w_part" });
  });

  it("applies and undoes addRoom and room.update", () => {
    const doc = createStarterDocument();
    const added = expectUndoExact(doc, {
      type: "addRoom",
      levelId: "l00",
      room: {
        id: "r_study",
        name: "Study",
        kind: "study",
        shape: { kind: "rect", rect: { x: -8, z: -1, w: 3, d: 3, rot: 0 } },
        floorMaterial: "wood.walnut",
        wallMaterial: "plaster.warm",
        ceilingMaterial: "plaster.white",
        ceilingHeight: 3,
        wallThickness: 0.18,
        interior: true,
        openToSky: false,
      },
    });
    expect(added.doc.levels[0].rooms).toHaveLength(doc.levels[0].rooms.length + 1);
    expectUndoExact(doc, { type: "room.update", id: "r_living", patch: { ceilingHeight: 3.6 } });
  });

  it("applies and undoes cascading room.remove", () => {
    const doc = createStarterDocument();
    const removed = expectUndoExact(doc, { type: "room.remove", id: "r_living" });
    expect(removed.doc.objects.some((o) => o.roomId === "r_living")).toBe(false);
    expect(removed.doc.openings.some((o) => o.roomId === "r_living")).toBe(false);
  });

  it("applies and undoes addOpening, opening.update, and opening.remove", () => {
    const doc = createStarterDocument();
    expectUndoExact(doc, {
      type: "addOpening",
      opening: {
        kind: "window",
        position: [-4.5, 0, -4],
        normal: [0, -1],
        width: 1.2,
        height: 1.4,
        sill: 0.8,
        frameMaterial: "metal.anodised",
        glassMaterial: "glass.clear",
        mullionEvery: 0,
        levelId: "l00",
        roomId: "r_living",
      },
    });
    expectUndoExact(doc, { type: "opening.update", id: "o_entry", patch: { width: 1.4, wallId: "w_missing" } });
    expectUndoExact(doc, { type: "opening.remove", id: "o_entry" });
  });

  it("applies and undoes site.update, paths, and planting commands", () => {
    const doc = createStarterDocument();
    const updated = expectUndoExact(doc, {
      type: "site.update",
      patch: { pool: { enabled: true, coping: "stone.basalt" } },
    });
    expect(updated.doc.site.pool.size).toEqual(doc.site.pool.size);

    const withPath = expectUndoExact(doc, {
      type: "site.path.add",
      path: { from: [0, 8], to: [0, 14], width: 1.4, material: "stone.limestone", slabs: 6 },
    });
    expectUndoExact(withPath.doc, { type: "site.path.update", index: 0, patch: { width: 2.0 } });
    expectUndoExact(withPath.doc, { type: "site.path.remove", index: 0 });

    expectUndoExact(doc, {
      type: "site.planting.add",
      planting: { id: "pl_palm", kind: "palm", position: [8, 8], scale: 1.2, rotation: 0, scatter: 1, radius: 0, seed: 3 },
    });
    expectUndoExact(doc, { type: "site.planting.update", id: "pl_olive", patch: { scale: 1.5 } });
    expectUndoExact(doc, { type: "site.planting.remove", id: "pl_olive" });
  });

  it("applies and undoes level.add, level.update, and cascading level.remove", () => {
    const doc = createStarterDocument();
    expectUndoExact(doc, {
      type: "level.add",
      level: {
        id: "l01",
        name: "Upper",
        elevation: 3.2,
        slabMaterial: "stone.limestone",
        ceilingMaterial: "plaster.white",
        rooms: [],
        roof: { kind: "flat", pitch: 0, overhang: 0.5, material: "concrete.grey", ridgeLift: 0 },
      },
    });
    expectUndoExact(doc, { type: "level.update", id: "l00", patch: { elevation: 0.2 } });
    const removed = expectUndoExact(doc, { type: "level.remove", id: "l00" });
    expect(removed.doc.levels).toHaveLength(0);
    expect(removed.doc.objects).toHaveLength(0);
    expect(removed.doc.camera.stops).toHaveLength(0);
  });

  it("applies and undoes feature.add, feature.update, and feature.remove", () => {
    const doc = createStarterDocument();
    expectUndoExact(doc, {
      type: "feature.add",
      feature: {
        id: "f_col",
        kind: "column",
        levelId: "l00",
        position: [-1, 0, 0],
        rotation: 0,
        w: 0.4,
        d: 0.4,
        h: 3,
        materials: {},
        params: {},
      },
    });
    expectUndoExact(doc, { type: "feature.update", id: "f_terrace_rail", patch: { h: 1.15, params: { spacing: 0.12 } } });
    expectUndoExact(doc, { type: "feature.remove", id: "f_terrace_rail" });
  });

  it("applies and undoes camera.update, camera.stop.*, and camera.setStart", () => {
    const doc = createStarterDocument();
    expectUndoExact(doc, { type: "camera.update", patch: { fov: 60, eyeHeight: 1.7 } });
    expectUndoExact(doc, {
      type: "camera.stop.add",
      stop: { id: "c_new", label: "Garden", position: [0, 1.6, 12], look: [0, 1, 0], kind: "exterior", levelId: "l00", dwell: 5 },
    });
    expectUndoExact(doc, { type: "camera.stop.update", id: "c_entry", patch: { dwell: 9, transition: "glide" } });
    expectUndoExact(doc, { type: "camera.stop.remove", id: "c_entry" });
    expectUndoExact(doc, { type: "camera.setStart", id: "c_living" });
  });

  it("applies and undoes material.upsert, material.remove, media.add, and media.remove", () => {
    const doc = createStarterDocument();
    const withMat = expectUndoExact(doc, {
      type: "material.upsert",
      material: {
        id: "custom.plaster",
        label: "Custom Plaster",
        surface: "plaster.troweled",
        color: "#dcd6cc",
        accent: "#b8b0a2",
        roughness: 0.9,
        metalness: 0,
        clearcoat: 0,
        transmission: 0,
        ior: 1.45,
        opacity: 1,
        scale: 3,
        seed: 1,
        grain: 0.5,
        veining: 0.5,
        weave: 0.5,
        sheen: 0,
        emissive: "#000000",
        emissiveIntensity: 0,
        group: "Plaster",
      },
    });
    expectUndoExact(withMat.doc, { type: "material.remove", id: "custom.plaster" });

    const withMedia = expectUndoExact(doc, {
      type: "media.add",
      asset: {
        id: "m_1",
        name: "Living.jpg",
        kind: "photo",
        mime: "image/jpeg",
        size: 1024,
        createdAt: 100,
        blobKey: "blob_1",
        meta: {},
      },
    });
    expectUndoExact(withMedia.doc, { type: "media.remove", id: "m_1" });
  });

  it("rejects invalid commands and unknown ids without throwing", () => {
    const doc = createStarterDocument();
    expect(parseCommand({ type: "doc.rename", name: "" }).ok).toBe(false);
    expect(applyCommand(doc, { type: "moveObject", id: "missing", position: [0, 0, 0] }).ok).toBe(false);
    expect(applyCommand(doc, { type: "applyVariant", variantId: "nope" }).ok).toBe(false);
    expect(applyCommand(doc, { type: "setLighting", lightingSetId: "nope" }).ok).toBe(false);
  });
});

describe("transactions & store undo/redo", () => {
  it("executes a multi-command transaction and undoes all edits in one step", () => {
    const doc = createStarterDocument();
    const res = expectUndoExact(doc, {
      type: "transaction",
      label: "Furnish and style living room",
      commands: [
        {
          type: "placeObject",
          object: {
            id: "obj_tx_chair",
            def: "armchair",
            kind: "furniture",
            position: [-3.5, 0, -2.5],
            rotation: 0.5,
            levelId: "l00",
            roomId: "r_living",
            materials: {},
            locked: false,
            hidden: false,
          },
        },
        {
          type: "setMaterial",
          target: { kind: "object", id: "obj_tx_chair", slot: "primary", materialId: "fabric.boucle.sand" },
        },
        { type: "rotateObject", id: "obj_tx_chair", rotation: 1.2 },
        { type: "setLighting", lightingSetId: "gallery-dusk" },
      ],
    });
    expect(res.doc.objects.find((o) => o.id === "obj_tx_chair")?.rotation).toBeCloseTo(1.2);
    expect(res.doc.lighting.time).toBe("dusk");
  });

  it("rolls back whole transaction atomically if any subcommand fails", () => {
    const store = useSceneStore.getState();
    const initial = createStarterDocument();
    store.load(initial);

    const ok = store.dispatchMany([
      { type: "doc.rename", name: "Should Rollback" },
      { type: "moveObject", id: "non_existent", position: [0, 0, 0] },
    ]);
    expect(ok).toBe(false);
    expect(canonical(useSceneStore.getState().doc)).toEqual(canonical(initial));
    expect(useSceneStore.getState().past).toHaveLength(0);
    expect(useSceneStore.getState().lastError).toContain("non_existent");
  });

  it("undoes and redoes dispatchMany as a single history step", () => {
    const store = useSceneStore.getState();
    const initial = createStarterDocument();
    store.load(initial);

    const ok = store.dispatchMany(
      [
        { type: "doc.rename", name: "Batch House" },
        { type: "moveObject", id: "obj_sofa", position: [-4.2, 0, -1.2] },
      ],
      "Batch edit"
    );
    expect(ok).toBe(true);
    expect(useSceneStore.getState().past).toHaveLength(1);
    expect(useSceneStore.getState().doc.name).toBe("Batch House");

    useSceneStore.getState().undo();
    expect(canonical(useSceneStore.getState().doc)).toEqual(canonical(initial));
    expect(useSceneStore.getState().past).toHaveLength(0);
    expect(useSceneStore.getState().future).toHaveLength(1);

    useSceneStore.getState().redo();
    expect(useSceneStore.getState().doc.name).toBe("Batch House");
    expect(useSceneStore.getState().past).toHaveLength(1);
  });

  it("groups beginTransaction/commitTransaction dispatches into one undo step", () => {
    const store = useSceneStore.getState();
    const initial = createStarterDocument();
    store.load(initial);

    store.beginTransaction("Multi-swap");
    store.dispatch({
      type: "setMaterial",
      target: { kind: "room", id: "r_living", surface: "floor", materialId: "wood.walnut" },
    });
    store.dispatch({
      type: "setMaterial",
      target: { kind: "object", id: "obj_sofa", slot: "primary", materialId: "leather.cognac" },
    });
    expect(useSceneStore.getState().past).toHaveLength(0);

    store.commitTransaction();
    expect(useSceneStore.getState().past).toHaveLength(1);

    useSceneStore.getState().undo();
    expect(canonical(useSceneStore.getState().doc)).toEqual(canonical(initial));
  });

  it("rolls back an uncommitted transaction cleanly without polluting history", () => {
    const store = useSceneStore.getState();
    const initial = createStarterDocument();
    store.load(initial);

    store.beginTransaction("Aborted");
    store.dispatch({ type: "doc.rename", name: "Temporary" });
    store.dispatch({ type: "rotateObject", id: "obj_sofa", rotation: 2.0 });
    expect(useSceneStore.getState().doc.name).toBe("Temporary");

    store.rollbackTransaction();
    expect(canonical(useSceneStore.getState().doc)).toEqual(canonical(initial));
    expect(useSceneStore.getState().past).toHaveLength(0);
  });
});

describe("architectural validators", () => {
  it("validates the starter document with zero errors", () => {
    const report = validateScene(createStarterDocument());
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
  });

  it("flags unclosed explicit wall loops and passes closed loops", () => {
    const doc = createEmptyDocument();
    const openLoopWalls: Wall[] = [
      { id: "w1", levelId: "l00", start: [10, 0], end: [14, 0], thickness: 0.18, height: 3, material: "plaster.white", interior: false, loopId: "loop_a" },
      { id: "w2", levelId: "l00", start: [14, 0], end: [14, 4], thickness: 0.18, height: 3, material: "plaster.white", interior: false, loopId: "loop_a" },
      { id: "w3", levelId: "l00", start: [14, 4], end: [10, 4], thickness: 0.18, height: 3, material: "plaster.white", interior: false, loopId: "loop_a" },
    ];
    expect(validateWallClosure({ ...doc, walls: openLoopWalls }).some((i) => i.code === "WALL_LOOP_OPEN")).toBe(true);

    const closedLoopWalls: Wall[] = [
      ...openLoopWalls,
      { id: "w4", levelId: "l00", start: [10, 4], end: [10, 0], thickness: 0.18, height: 3, material: "plaster.white", interior: false, loopId: "loop_a" },
    ];
    expect(validateWallClosure({ ...doc, walls: closedLoopWalls })).toEqual([]);
  });

  it("flags self-intersecting room polygons", () => {
    const doc = createEmptyDocument();
    const bowtie = applyCommand(doc, {
      type: "addRoom",
      levelId: "l00",
      room: {
        id: "r_bowtie",
        name: "Bowtie",
        kind: "other",
        shape: { kind: "poly", points: [[10, 10], [14, 14], [14, 10], [10, 14]] },
        floorMaterial: "wood.oak.wide",
        wallMaterial: "plaster.white",
        ceilingMaterial: "plaster.white",
        ceilingHeight: 3,
        wallThickness: 0.18,
        interior: true,
        openToSky: false,
      },
    });
    expect(bowtie.ok).toBe(true);
    if (!bowtie.ok) return;
    expect(validateWallClosure(bowtie.doc).some((i) => i.code === "ROOM_SELF_INTERSECTING")).toBe(true);
  });

  it("ensures doors and openings sit on walls", () => {
    const doc = createStarterDocument();
    const floatingDoor = applyCommand(doc, {
      type: "addOpening",
      opening: {
        id: "o_floating",
        kind: "door",
        position: [12, 0, 12],
        normal: [0, 1],
        width: 0.9,
        height: 2.2,
        sill: 0,
        frameMaterial: "metal.anodised",
        glassMaterial: "glass.clear",
        mullionEvery: 0,
        levelId: "l00",
      },
    });
    expect(floatingDoor.ok).toBe(true);
    if (!floatingDoor.ok) return;
    expect(validateOpeningsOnWalls(floatingDoor.doc).some((i) => i.code === "OPENING_OFF_WALL" && i.entityId === "o_floating")).toBe(true);

    const withWall = applyCommand(doc, {
      type: "addWall",
      wall: {
        id: "w_door_host",
        levelId: "l00",
        start: [10, -2],
        end: [14, -2],
        thickness: 0.18,
        height: 3,
        material: "plaster.white",
        interior: true,
      },
    });
    expect(withWall.ok).toBe(true);
    if (!withWall.ok) return;
    const withDoorOnWall = applyCommand(withWall.doc, {
      type: "addOpening",
      opening: {
        id: "o_on_explicit_wall",
        kind: "door",
        position: [12, 0, -2],
        normal: [0, 1],
        width: 1.0,
        height: 2.2,
        sill: 0,
        frameMaterial: "metal.anodised",
        glassMaterial: "glass.clear",
        mullionEvery: 0,
        levelId: "l00",
        wallId: "w_door_host",
      },
    });
    expect(withDoorOnWall.ok).toBe(true);
    if (!withDoorOnWall.ok) return;
    expect(validateOpeningsOnWalls(withDoorOnWall.doc)).toEqual([]);
  });

  it("ensures objects fit horizontally and vertically inside their assigned room", () => {
    const doc = createStarterDocument();
    const outside = applyCommand(doc, {
      type: "moveObject",
      id: "obj_sofa",
      position: [15, 0, 15],
    });
    expect(outside.ok).toBe(true);
    if (!outside.ok) return;
    expect(validateObjectsInRooms(outside.doc).some((i) => i.code === "OBJECT_OUTSIDE_ROOM" && i.entityId === "obj_sofa")).toBe(true);

    const tooTall = applyCommand(doc, {
      type: "object.update",
      id: "obj_sofa",
      patch: { size: [2, 4.5, 1] },
    });
    expect(tooTall.ok).toBe(true);
    if (!tooTall.ok) return;
    expect(validateObjectsInRooms(tooTall.doc).some((i) => i.code === "OBJECT_EXCEEDS_CEILING" && i.entityId === "obj_sofa")).toBe(true);
  });
});

describe("round-trip serialization", () => {
  it("round-trips a full SceneDocument through JSON without data loss", () => {
    const base = createStarterDocument();
    const withEdits = applyCommand(base, {
      type: "transaction",
      commands: [
        {
          type: "addWall",
          wall: {
            id: "w_roundtrip",
            levelId: "l00",
            start: [-4, -2],
            end: [-4, 1],
            thickness: 0.18,
            height: 3,
            material: "stone.travertine",
            interior: true,
          },
        },
        {
          type: "variant.upsert",
          variant: {
            id: "v_rt",
            label: "Roundtrip Variant",
            style: { preset: "japandi", palette: "japandi", accent: "black", mood: "calm" },
          },
        },
        {
          type: "doc.metadata",
          patch: { author: "Studio", address: "12 Ridge Road", status: "published" },
        },
      ],
    });
    expect(withEdits.ok).toBe(true);
    if (!withEdits.ok) return;

    const json = serializeScene(withEdits.doc);
    expect(deserializeScene(json)).toEqual(withEdits.doc);
  });

  it("round-trips a SceneDocument through compressed share tokens", () => {
    const doc = createStarterDocument();
    const token = encodeSceneToken(doc);
    expect(decodeSceneToken(token)).toEqual(doc);
  });

  it("rejects corrupted JSON and invalid share tokens safely", () => {
    expect(safeDeserializeScene("{not json").ok).toBe(false);
    expect(safeDeserializeScene(JSON.stringify({ id: "only_id" })).ok).toBe(false);
    expect(decodeSceneToken("corrupt-token-$$$")).toBeNull();
  });
});

describe("palette commands & compiler integration", () => {
  it("resolves every palette slot to a real material", () => {
    for (const palette of PALETTES) {
      expect(unknownSlots(palette)).toEqual([]);
    }
  });

  it("restyles rooms, site and style via paletteCommands", () => {
    const doc = createStarterDocument();
    const commands = paletteCommands(doc, "modern-noir");
    let current = doc;
    for (const command of commands) {
      const result = applyCommand(current, command);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      current = result.doc;
    }
    expect(current.style.preset).toBe("modern-noir");
    expect(current.levels[0].rooms.find((r) => r.id === "r_living")?.floorMaterial).toBe("wood.smoked");
  });

  it("compiles starter document, blank document, and explicit walls", () => {
    const doc = createStarterDocument();
    const compiled = compileDocument(doc);
    expect(compiled.stats.placedOpenings).toBe(doc.openings.length);
    expect(compiled.notes).toEqual([]);
    expect(compiled.stats.triangles).toBeGreaterThan(1000);

    const blank = compileDocument(createEmptyDocument());
    expect(blank.stats.rooms).toBe(1);

    const withWall = applyCommand(createEmptyDocument(), {
      type: "addWall",
      wall: {
        id: "w_comp",
        levelId: "l00",
        start: [-2, 0],
        end: [2, 0],
        thickness: 0.18,
        height: 3,
        material: "plaster.white",
        interior: true,
      },
    });
    expect(withWall.ok).toBe(true);
    if (!withWall.ok) return;
    const compiledWithWall = compileDocument(withWall.doc);
    expect(compiledWithWall.stats.wallRuns).toBeGreaterThan(blank.stats.wallRuns);
  });
});
