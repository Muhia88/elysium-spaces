# Elysium Spaces — Project Status

**Last updated:** 2026-11-30  
**Current roadmap step:** B. Scene model and command layer (complete; ready for C. Tour Viewer).

## What Works
- **Landing & honest placeholders (`/` and `/[slug]`):** Marketing overview plus 6 static placeholder routes (`/listings`, `/tours`, `/pricing`, `/dashboard`, `/contact`, `/explore`) with explicit status messaging.
- **Canonical Scene Model (`lib/scene/schema.ts`, re-exported by `lib/schema/scene.ts`):** Zod-validated `SceneDocument` v1 covering `site`, `levels`/`floors`, `walls`, `rooms`, `openings`, `features`, `objects`, `materials`, `lighting`, `lightingSets`, `camera` (`CameraStop`/`CameraNode`), `variants`, `media`, and `metadata`.
- **Command Layer, Transactions & Undo (`lib/scene/commands.ts` & `store/useSceneStore.ts`):**
  - Typed Zod command union including `placeObject`, `moveObject`, `rotateObject`, `deleteObject`, `setMaterial`, `applyVariant`, `addWall`, `addRoom`, `addOpening`, `setLighting`, `transaction`, plus full `doc.*`/`site.*`/`level.*`/`wall.*`/`room.*`/`opening.*`/`feature.*`/`object.*`/`camera.*`/`material.*`/`variant.*`/`lightingSet.*`/`media.*` commands.
  - Pure `applyCommand(doc, cmd)` returns an exact inverse command (or `transaction` inverse) for command-based 100-step undo/redo.
  - `useSceneStore` supports atomic `dispatchMany` and `beginTransaction`/`commitTransaction`/`rollbackTransaction` so multi-command edits undo as a single step.
- **Architectural Validators & Serialization (`lib/scene/validators.ts`, `lib/scene/serialize.ts`):**
  - Pure checks for wall/room closure (`validateWallClosure`), doors/openings sitting on walls (`validateOpeningsOnWalls`), and objects fitting room footprints/heights (`validateObjectsInRooms`).
  - Pure JSON and `lz-string` `#doc=` share token round-trip serialization (`serializeScene`, `deserializeScene`, `encodeSceneToken`, `decodeSceneToken`).
- **Studio 3D editor (`/studio`):**
  - Renders starter residence (`Penthouse VII`) and explicit `doc.walls` via `compileScene` and React Three Fiber (`StudioCanvas.tsx`).
  - Furniture placement, movement, rotation, deletion, object/room material swaps, and style/palette variants all route through the typed command layer with inverse-command undo/redo.
  - Procedural PBR materials (`lib/materials/lab.ts`, `library.ts`), Design and Walk camera modes (`StudioCameraBar`) with `prefers-reduced-motion` support and low/high quality tiers, IndexedDB save (`saveScene`), and `#doc=` share links.
- **Verification:** `npm run lint`, `npm run typecheck`, `npm test` (42 tests in `lib/scene/commands.test.ts`), and `NODE_ENV=production npm run build` all pass.

## What Is Stubbed / Incomplete
- **Tour Viewer (Step C):** Standalone public buyer tour mode with aerial-to-front-door opening glide is not built yet (`Walk` mode exists only inside `/studio`).
- **Hero Homes (Step D):** Only `Penthouse VII` exists in `lib/scene/defaults.ts` (no 3-residence gallery yet).
- **Design System & Landing Refresh (Step E):** App currently uses Stealth Luxury tokens (`#060606` / rose-gold / Space Grotesk & Instrument Serif) rather than Private Gallery at Dusk (`#10141A` / porcelain `#F6F3EC` / limestone `#E7E0D2` / brass `#A9814C` / verdigris `#2F4C46` / Fraunces & Manrope).
- **AI Copilot (Step F):** Studio Copilot drawer is a `"Coming soon"` placeholder; no `app/api/ai` route exists yet.
- **Photo-to-Tour UI (Step G):** `POST /api/reconstruct` (`gemini-2.5-flash`) and `buildSceneFromReconstruction` exist server-side/in `lib/vision/`, but `/tours` is a placeholder with no upload UI.
- **Accounts, Storage, Leads (Step H), Studio Builder Extensions (Step I), Billing & White-label (Step J):** Plan matrix exists in `lib/product/plans.ts`, but no auth, database, storage, GLB/PDF export, or payments exist.
- **Legacy test route:** `/api/experiential` + `lib/llm.ts` remain unused in the repo.

## Known Bugs & Limitations
1. **`NODE_ENV=development` breaks `next build`:** Running `npm run build` in a shell with `NODE_ENV=development` fails on `/_not-found` collection; run with `NODE_ENV=production` in production/CI builds.
2. **IndexedDB scenes are never auto-loaded:** `Studio.tsx` writes via `saveScene`, but never calls `loadScene` or `listScenes` on mount.
3. **Landing copy mismatch:** `app/(site)/page.tsx` advertises `6 placed` openings and `30` objects for Penthouse VII; `createStarterDocument()` actually defines `10` openings and `29` objects.
4. **Fixed header clearance:** `app/(site)/layout.tsx` does not offset `<main>` for the `68px` fixed `SiteHeader`.
5. **Three.js proxy disposal:** `ObjectProxy` and `RoomPad` in `StudioCanvas.tsx` allocate geometries in `useMemo` without `.dispose()` cleanup, and `disposeMaterials()` is not wired on unmount.
6. **Validators are diagnostic-only:** `validateScene` is implemented and tested in `lib/scene/validators.ts` but not yet surfaced as warnings in `StudioInspector`.

## What Is Next
- **Roadmap Step C — Tour Viewer:**
  - Build the public walkable Tour Viewer route/experience with the aerial-to-front-door opening glide, mobile touch/keyboard controls, reduced-motion cut support, and room/stop navigation.
