# Elysium Spaces — Project Status

**Last updated:** 2026-11-30  
**Current roadmap step:** Session 4 (Hygiene, deploy, baseline) complete — ready for hardware baseline measurements on `/studio?debug` before Step C, Part 2 (standalone viewer / Dollhouse / Floor plan / Compare).

## What Works
- **Landing & honest placeholders (`/` and `/[slug]`):** Marketing overview plus 6 static placeholder routes (`/listings`, `/tours`, `/pricing`, `/dashboard`, `/contact`, `/explore`) with explicit status messaging. `<main>` in `app/(site)/layout.tsx` is offset by `pt-[68px]` for the fixed `SiteHeader`, and starter stats (`name`, `rooms`, `openingsPlaced`, `objects`, `cameraStops`) are derived directly from `createStarterDocument()` via `lib/scene/showcase.ts`.
- **Canonical Scene Model (`lib/scene/schema.ts`, re-exported by `lib/schema/scene.ts`):** Zod-validated `SceneDocument` v1 covering `site`, `levels`/`floors`, `walls`, `rooms`, `openings`, `features`, `objects`, `materials`, `lighting`, `lightingSets`, `camera` (`CameraStop`/`CameraNode`), `variants`, `media`, and `metadata`.
- **Command Layer, Transactions & Undo (`lib/scene/commands.ts` & `store/useSceneStore.ts`):**
  - Typed Zod command union (`placeObject`, `moveObject`, `rotateObject`, `deleteObject`, `setMaterial`, `applyVariant`, `addWall`, `addRoom`, `addOpening`, `setLighting`, `transaction`, plus full `doc.*`/`site.*`/`level.*`/`wall.*`/`room.*`/`opening.*`/`feature.*`/`object.*`/`camera.*`/`material.*`/`variant.*`/`lightingSet.*`/`media.*`).
  - Pure `applyCommand(doc, cmd)` returning exact inverse commands for 100-step undo/redo and atomic transactions (`dispatchMany`, `beginTransaction`/`commitTransaction`/`rollbackTransaction`).
- **Architectural Validators, Persistence & Session Resolution (`lib/scene/validators.ts`, `lib/scene/serialize.ts`, `lib/scene/persistence.ts`, `lib/scene/session.ts`):**
  - Pure checks for wall/room closure, openings on walls, and objects inside rooms; JSON and `lz-string` `#doc=` share token round-trip serialization.
  - IndexedDB auto-check on `/studio` mount (`resolveInitialSession`) preserves `#doc=` share priority and presents an explicit **Restore last session** / **Start fresh** bar when a locally saved scene exists.
- **Walkable Viewer Upgrade (`components/studio/` & `lib/engine/`):**
  - **Walk mode (`WalkController.tsx`, `lib/engine/walk.ts`):** Desktop `WASD` (+ `ArrowUp`/`ArrowDown`) with mouse drag look; mobile one-finger drag look + tap-to-travel floor target; wall/balustrade collision sliding (passing cleanly through interior doors and terrace sliders); fixed `1.6 m` eye height.
  - **Hotspot rings (`HotspotRings.tsx`):** Architectural floor rings with **700 ms** `easeInOutCubic` glide (instant cut when `prefers-reduced-motion` is enabled) and camera proximity fade (`ringProximityOpacity`).
  - **Quality tiers (`lib/engine/quality.ts`):** `low`, `medium`, `high` auto-selected from device memory, hardware concurrency, mobile UA, and software-WebGL check, with a manual `Auto / Low / Medium / High` selector in `/studio`, DPR strictly capped at `<= 2`, and real-time shadows disabled on `low`.
  - **Progressive loading (`StudioCanvas.tsx`, `lib/materials/lab.ts`):** Blurred dusk poster -> fast untextured PBR geometry (`getMaterialBase`) -> frame-paced procedural texture hydration (`hydrateMaterialTextures`) with live stage indicator and clean GPU disposal (`disposeMaterials`, proxy geometry `.dispose()`).
  - **Furniture/material 400 ms cross-fade (`CrossfadeArchitecture.tsx`):** Smoothly cross-fades changed furniture/surface buckets over 400 ms on edits while keeping unchanged architecture opaque and disposing outgoing GPU buffers.
  - **Performance HUD (`?debug`, `DebugPanel.tsx`):** Displays rolling FPS/frame ms, `gl.info.render.calls` draw calls, triangles, `estimateTextureMemoryBytes()` + GPU textures, active quality tier, DPR, shadows, and load stage.
- **Reliable Builds, CI & Preview Deploy:**
  - `npm run build` runs `scripts/build.mjs`, which clears stale `.next` dev state and forces `NODE_ENV=production` even if the host shell exports `NODE_ENV=development`.
  - `.github/workflows/ci.yml` runs `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` on push and pull requests.
  - `vercel.json` + `next.config.ts` (`VERCEL`-aware `output`) prepare `/studio?debug` for Vercel preview deployments without secrets.

## Measured Baseline (`Penthouse VII`, 2026-11-30)
- **Scene compilation (Node/Vite server CPU):** `290.89 ms`
- **Compiled geometry:** `32` merged buffers, `27,064` triangles, `6` lights (`24` textured PBR materials = `72` procedural maps), `24` walk colliders, `9` hotspot rings
- **Estimated GPU texture memory (RGBA8 + mipmaps):** `6.00 MB` (`low`, 128 px), `24.00 MB` (medium, 256 px), `96.00 MB` (high, 512 px)

## Device Baseline
_Open `/studio?debug` on each target device over a real network connection and fill in the observed metrics:_

| Device | Tier | FPS | Draw calls | Texture MB | Time to interactive |
|---|---|---|---|---|---|
| | | | | | |
| | | | | | |
| | | | | | |

## What Is Stubbed / Incomplete
- **Viewer Modes (Step C, Part 2):** Standalone public buyer tour route (aerial-to-front-door opening glide), Dollhouse, Floor plan, and Compare modes are not implemented yet.
- **Hero Homes (Step D):** Only `Penthouse VII` exists in `lib/scene/defaults.ts`.
- **Design System & Landing Refresh (Step E):** Marketing site still uses `#060606` / rosegold / Space Grotesk tokens rather than Private Gallery at Dusk tokens (`#10141A` / porcelain / limestone / brass `#A9814C` / verdigris / Fraunces & Manrope), though new Studio viewer overlays use the dusk/brass accents.
- **AI Copilot (Step F), Photo-to-Tour UI (Step G), Accounts/Storage/Leads (Step H), Studio Builder Extensions (Step I), Billing/White-label (Step J):** Still stubbed/incomplete as before.

## Known Bugs & Limitations
1. **Live device FPS / 4G latency unmeasured in container:** Headless container has no browser/Chromium or physical Android device on 4G; fill in the **Device Baseline** table above using `/studio?debug`.
2. **Validators are diagnostic-only:** `validateScene` is tested in `lib/scene/validators.ts` but not yet surfaced in `StudioInspector`.
3. **Unused `openai` package in `package.json`:** Left installed after deleting `lib/llm.ts` and `/api/experiential` (no code imports it).

## What Is Next
- **Verify `/studio?debug` on laptop + mid-range Android over 4G** and fill in the **Device Baseline** table.
- **Roadmap Step C, Part 2:** Standalone Tour Viewer with aerial-to-front-door opening glide, Dollhouse, Floor plan, and Compare modes (after hardware measurements).
