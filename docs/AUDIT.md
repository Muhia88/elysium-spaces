# Elysium Spaces — Codebase Audit

**Date:** 2026-11-30  
**Scope:** Full read-only audit of `app/`, `components/`, `hooks/`, `lib/`, `store/`, `package.json`, build/lint/test configs, `.env.example`, `metadata.json`, and `README.md`.

---

## 1. Routes & What They Render

| Route | File | Type | What It Renders |
|---|---|---|---|
| `/` | `app/(site)/page.tsx` | Static (`○`) | Marketing landing page inside `SiteLayout`: Hero ("Walk through it *before* it's built"), Starter residence summary card ("Penthouse VII" — hardcoded metrics), "Three ways in" grid (`Instant tours` Soon, `The Studio` Live, `The Copilot` Soon), "Shipping honestly" feature checklist, and closing CTA to `/studio`. |
| `/[slug]` | `app/(site)/[slug]/page.tsx` | SSG (`●`) | Honest placeholder page for 6 static slugs (`listings`, `tours`, `pricing`, `dashboard`, `contact`, `explore`) with `noindex, nofollow` metadata and a CTA card linking to `/studio`. Unknown slugs call `notFound()`. |
| `/studio` | `app/studio/page.tsx` | Static (`○`) | Renders `<Studio />` (`noindex, nofollow`). Full-viewport (`100dvh`) 3D property design and tour workspace. |
| `/api/reconstruct` | `app/api/reconstruct/route.ts` | Dynamic (`ƒ`) | `GET` returns server `GEMINI_API_KEY` config status, model (`gemini-2.5-flash`), and photo limits. `POST` validates base64 photos via Zod (`lib/vision/request.ts`), calls Gemini server-side with `buildReconstructionPrompt()`, and validates JSON output via `reconstructionFromModelJson()`. Currently unreferenced by any UI. |
| `/api/experiential` | `app/api/experiential/route.ts` | Dynamic (`ƒ`) | `POST` test endpoint calling `https://api.experientiallabs.ai/v1` (`claude-fable-5.2`) via `openai` SDK using `EXPLABS_API_KEY`. Currently unreferenced by any UI. |
| Root Layout | `app/layout.tsx` | Layout | Loads `Space_Grotesk`, `Instrument_Serif`, and `JetBrains_Mono` via `next/font/google`, applies `.grain` body styling, sets global metadata (`metadataBase`, OG/Twitter, SVG favicon), and mounts `<Toaster />`. |
| Site Layout | `app/(site)/layout.tsx` | Layout | Wraps marketing/placeholder pages with `<SiteHeader />`, `<main>`, and `<SiteFooter />`. |
| `/_not-found` | Next.js default | Static (`○`) | Default Next.js 404 page (no custom `app/not-found.tsx` file exists). |

---

## 2. Components & Their Jobs

### `components/site/`
- **`Header.tsx`** (`SiteHeader`, `Wordmark`): Fixed 68px top navigation bar with scroll blur state, brand wordmark, links to `/listings`, `/studio`, `/tours`, `/pricing`, `/dashboard`, CTA to `/studio`, and responsive mobile menu drawer.
- **`Footer.tsx`** (`SiteFooter`): Three-column footer (`Product`, `For`, `Studio`), brand summary, city list (`Nairobi · London · Dubai`), copyright, `contact@elysiumspaces.com`, and Terms/Privacy links (pointing to `/pricing`).

### `components/studio/`
- **`Studio.tsx`** (`Studio`): Main client orchestrator for `/studio`. Loads `StudioCanvas` with `ssr: false`, reads `#doc=` share tokens from URL hash on mount, detects low/high device memory tier, binds keyboard shortcuts (`Cmd/Ctrl+Z`, `Shift+Cmd/Ctrl+Z`, `Cmd/Ctrl+Y`, `Delete/Backspace`, `Escape`, `ArrowLeft/Right` in `tour` mode), handles furniture placement, IndexedDB save (`saveScene`), share link encoding (`encodeScene`), palette application (`paletteCommands`), and mobile drawers (`catalog`, `inspect`, `copilot` coming-soon drawer).
- **`TopBar.tsx`** (`StudioTopBar`): 56px studio header with home link, editable project name input, Saved/Unsaved indicator, Undo/Redo buttons, `Design` / `Walk` mode toggle, `Copilot (Soon)` trigger, Save button, and Share link button.
- **`CatalogPanel.tsx`** (`StudioCatalogPanel`): Left rail (or mobile drawer) with three tabs: `Catalog` (searchable procedural furniture/fixture catalogue grouped by category), `Rooms` (level/room list with floor area), and `Style` (6 preset palettes + site toggles for pool, terrace, and driveway).
- **`Inspector.tsx`** (`StudioInspector`): Right rail (or mobile drawer) inspecting the resolved `StudioTarget` (`none`, `object`, `room`, `stop`, `feature`) with commit-on-blur/Enter fields, material dropdowns, duplicate/lock/reset-size actions, and two-click destructive delete confirmation.
- **`Fields.tsx`** (`NumberField`, `TextField`, `SelectField`, `ToggleField`): Studio-specific controlled inputs that keep local draft state and only dispatch commands on `Enter`, `blur`, or `select` change so typing does not spam undo history.
- **`CameraBar.tsx`** (`StudioCameraBar`): Bottom glass overlay listing camera stops (`01`..`N`), previous/next stop steppers, stop counter, and mobile `Design mode` / `Walk the tour` toggle.
- **`StudioCanvas.tsx`** (`StudioCanvas`): React Three Fiber `<Canvas>` renderer. Compiles `SceneDocument` via `compileScene(doc)`, generates procedural `RoomEnvironment` PMREM reflections, configures directional + hemisphere + ambient + capped point lights (`5` low / `10` high), renders merged material buffers (hiding `roof` layer in `design` mode), renders invisible picking proxies (`ObjectProxy`, `RoomPad`, placement plane), and smoothly lerps `OrbitControls` / camera between stops via `CameraDirector`.

### `components/ui/`
- **`Button.tsx`** (`buttonClass`, `Button`, `ButtonLink`, `ToolButton`): CVA-styled hairline/rosegold button variants, Next `Link` button wrapper, and square icon `ToolButton` with hover tooltip.
- **`Field.tsx`** (`Label`, `Field`, `TextInput`, `TextArea`, `Select`, `Slider`, `NumberField`, `Toggle`, `Segmented`, `SearchInput`): Generic form primitives. **Unused anywhere in the app.**
- **`Overlay.tsx`** (`Modal`, `Drawer`): Portal-based animated overlays using `motion/react` with Escape/backdrop dismissal and scroll locking. `Drawer` is used in `Studio.tsx`; `Modal` is unused.
- **`Primitives.tsx`** (`Eyebrow`, `Hairline`, `Panel`, `Badge`, `Stat`, `Spinner`, `Skeleton`, `Empty`, `Plate`): Core design-system display primitives. `Skeleton`, `Empty`, and `Plate` are unused.
- **`Reveal.tsx`** (`Reveal`, `RevealLine`, `Marquee`): `motion/react` scroll-reveal wrappers honoring `prefers-reduced-motion`, plus an unused CSS `Marquee`.
- **`Toaster.tsx`** (`Toaster`): Fixed toast stack reading `useToastStore` (replaces `window.alert`).

---

## 3. Stores & State Management

| Store | File | State & Actions | Persistence |
|---|---|---|---|
| `useSceneStore` | `store/useSceneStore.ts` | `doc: SceneDocument` (initialized via `createStarterDocument()`), `selectedId: string \| null`, `past: SceneDocument[]` (max 100 snapshots), `future: SceneDocument[]`, `lastError: string \| null`. Actions: `load`, `dispatch`, `dispatchMany` (atomic batch), `undo`, `redo`, `select`, `clearError`. Every mutation passes through `parseCommand` + `applyCommand` (`lib/scene/commands.ts`). | None in store directly; `Studio.tsx` manually saves via `saveScene()` (IndexedDB) and loads from URL `#doc=` hash. |
| `useToastStore` | `lib/ui/toast.ts` | `toasts: Toast[]` (capped to last 4 visible). Actions: `push` (auto-dismisses after `ttl` ms), `dismiss`, `clear`. Also exports imperative `toast()` helper (unused). | Ephemeral in-memory. |

---

## 4. AI / Gemini Usage, Prompts & Gateway Calls

1. **Photo-to-Plan Reconstruction (`/api/reconstruct` — Server-side only)**
   - **SDK & Model:** Dynamically imports `@google/genai` (`GoogleGenAI`) inside `app/api/reconstruct/route.ts`, calling `ai.models.generateContent` with model `RECONSTRUCT_MODEL = "gemini-2.5-flash"` (`lib/vision/prompt.ts`), `responseMimeType: "application/json"`, `temperature: 0.2`, `maxOutputTokens: 8192`, and a 90 s `Promise.race` timeout.
   - **API Key:** Reads `process.env.GEMINI_API_KEY` on the server only; never bundled to the client.
   - **Prompt (`buildReconstructionPrompt` in `lib/vision/prompt.ts`):** Instructs Gemini to read 1–12 photographs (`image/jpeg`, `image/png`, `image/webp`) and output strict JSON (`name`, `confidence`, `notes`, `rooms` with `name`, `kind` from `ROOM_KIND_VOCABULARY`, axis-aligned `rect` in metres `[0.6..24]`, optional `floor`/`wall` from `FLOOR_VOCABULARY`/`WALL_VOCABULARY`, and `stops` 1–12 camera viewpoints). Explicitly forbids inventing doors/windows/furniture.
   - **Validation & Conversion:** Request validated by `normalisePhotos()` (`lib/vision/request.ts`); response validated by `reconstructionFromModelJson()` (`lib/vision/plan.ts`). Downstream `buildSceneFromReconstruction()` is implemented in `lib/vision/plan.ts` but **nothing in the UI calls `/api/reconstruct` yet**.

2. **Experiential Gateway (`/api/experiential` & `lib/llm.ts` — Server-side only)**
   - **SDK & Model:** Uses `openai` SDK pointed at `https://api.experientiallabs.ai/v1` with model `"claude-fable-5.2"` and `process.env.EXPLABS_API_KEY`.
   - **Prompt:** Hardcoded test prompt `"Say hello in a single sentence and mention Experiential."`
   - **Status:** Dead/test endpoint unused by any UI, and conflicts with the Gemini-only `app/api/ai` architecture rule.

3. **AI Copilot (Studio UI)**
   - **Status:** Placeholder drawer only in `components/studio/Studio.tsx` (`"Coming soon"`). No `/api/ai` route exists yet.

---

## 5. Hard-coded Values & Placeholders

- **All non-home marketing routes (`/listings`, `/tours`, `/pricing`, `/dashboard`, `/contact`, `/explore`):** Honest static placeholder pages in `app/(site)/[slug]/page.tsx` stating features are not yet open/built.
- **Home page (`app/(site)/page.tsx`):** Hardcoded "Penthouse VII" starter residence stats (`6` rooms, `6 placed` openings, `30` objects, `7` camera stops — note: actual `createStarterDocument()` has **10 openings** and **29 objects**, so the landing page copy is out of sync with `lib/scene/defaults.ts`), plus hardcoded colour swatches and status badges.
- **Header & Footer (`components/site/`):** Footer lists `Nairobi · London · Dubai` and `contact@elysiumspaces.com`; `Terms` and `Privacy` links both route to `/pricing`.
- **Copilot (`components/studio/Studio.tsx`):** Drawer explicitly marked `Coming soon`, not wired to any backend.
- **Commercial Plans (`lib/product/plans.ts`):** Full tier matrix (`atelier`, `studio`, `agency`, `enterprise`) with prices and entitlements, not connected to any UI, auth, or billing.
- **GLB / Imported Assets (`lib/engine/compile.ts`):** `SceneObject.glb` is supported in the schema, but `buildObject()` logs a compiler note and falls back to the procedural generator stand-in.
- **Roof & Relief Limitations (`lib/engine/compile.ts`):** `hip` roofs fall back to `gable`; lot `relief > 0.35` stays flat with a compiler note; `stair-u` and `stair-spiral` build as straight flights.
- **Visual Design Tokens (`app/globals.css`, `app/layout.tsx`):** Currently uses the prototype "Stealth Luxury" theme (`#060606` void, `#b76e79` rosegold, `Space Grotesk` / `Instrument Serif`), rather than the target "Private gallery at dusk" tokens (`#10141A` ink, `#F6F3EC` porcelain, `#E7E0D2` limestone, `#A9814C` brass, `#2F4C46` verdigris, `Fraunces` / `Manrope`).

---

## 6. What Is Broken or Incomplete

1. **`npm run build` fails when `NODE_ENV=development` is set in the shell:** Next.js 15.5.29 emits `⚠ You are using a non-standard "NODE_ENV" value` and throws `[Error: Invariant: no direct app page entry found for /_not-found]`. Running `NODE_ENV=production npm run build` succeeds.
2. **Duplicate ESLint configs:** Both `.eslintrc.json` (legacy Next 14-style) and `eslint.config.mjs` (ESLint 9 flat config via `FlatCompat`) exist at the repo root.
3. **ESLint bypassed during `next build`:** `next.config.ts` sets `eslint: { ignoreDuringBuilds: true }`, so `next build` reports `Skipping linting`.
4. **`package.json` metadata & missing scripts:** `name` is `"ai-studio-applet"`; missing `"typecheck": "tsc --noEmit"` script; `next` specifier is `^15.4.9` (resolves to `15.5.29`) while `eslint-config-next` is `^15.5.15` (also resolves to `15.5.29`).
5. **Local persistence is write-only:** `Studio.tsx` saves to IndexedDB via `saveScene(doc)`, but never calls `loadScene` or `listScenes` on mount — refreshing `/studio` always resets to `createStarterDocument()` unless a `#doc=` hash is present.
6. **Undo uses full document snapshots, not inverse commands:** `useSceneStore` pushes whole `SceneDocument` objects onto `past`/`future`; `applyCommand` in `lib/scene/commands.ts` does not return an inverse command yet.
7. **Landing page stats drift:** `app/(site)/page.tsx` advertises `6 placed` openings and `30` objects for Penthouse VII, whereas `createStarterDocument()` defines `10` openings and `29` objects.
8. **Fixed header overlaps site content:** `SiteHeader` is `fixed h-[68px]`, while `app/(site)/layout.tsx` does not pad `<main>` (`pt-[68px]`), causing tight clearance above hero/placeholder headings.
9. **GPU geometry/material leak on edits & unmount in `StudioCanvas.tsx`:** `ObjectProxy` (`EdgesGeometry`/`BoxGeometry`) and `RoomPad` (`ShapeGeometry`) allocate Three.js geometries in `useMemo` without `.dispose()` cleanup, and `disposeMaterials()` (`lib/materials/lab.ts`) is never called.
10. **No `.git` metadata in imported workspace & no CI workflow:** `.github/workflows/` does not exist yet.

---

## 7. Dead Code & Unused Dependencies

### Unused Packages in `package.json`
- `@hookform/resolvers` (`react-hook-form` is not installed; unused anywhere)
- `@react-three/postprocessing` (unused anywhere)
- `postprocessing` (unused anywhere)
- `@tailwindcss/typography` (unused in `globals.css` or TSX)
- `tw-animate-css` (unused in `globals.css`)
- `firebase-tools` (no Firebase SDK, config, or scripts in repo)

### Unused Files & Unreferenced Exports
- **Unused files:**
  - `hooks/use-mobile.ts` (`useIsMobile`) — never imported
  - `components/ui/Field.tsx` (`Label`, `Field`, `TextInput`, `TextArea`, `Select`, `Slider`, `NumberField`, `Toggle`, `Segmented`, `SearchInput`) — never imported (`Studio` uses `components/studio/Fields.tsx`)
  - `lib/product/plans.ts` — never imported
  - `lib/llm.ts` + `app/api/experiential/route.ts` — prototype OpenAI/Experiential test route, never called by app
- **Unreferenced exports in active modules:**
  - `components/ui/Overlay.tsx`: `Modal`
  - `components/ui/Primitives.tsx`: `Skeleton`, `Empty`, `Plate`
  - `components/ui/Reveal.tsx`: `Marquee`
  - `lib/materials/lab.ts`: `disposeMaterials`, `materialCacheSize`
  - `lib/scene/palette.ts`: `matchPalette`, `RESTYLE_SLOTS`
  - `lib/scene/persistence.ts`: `loadScene`, `deleteScene`, `listScenes`
  - `lib/schema/scene.ts`: `LIVING_KINDS`, `BED_KINDS`, `BATH_KINDS`, `WET_KINDS`, `grossArea`, `bedCount`, `bathCount`, `roomCount`
  - `lib/engine/compile.ts`: `compileStage`
  - `lib/ui/toast.ts`: `toast`
  - `lib/vision/plan.ts`: `buildSceneFromReconstruction`, `summariseReconstruction` (and `/api/reconstruct` itself has no UI caller yet)

---

## 8. Keep / Change / Delete Matrix

| Item | Decision | Reason |
|---|---|---|
| `lib/schema/*`, `lib/scene/commands.ts`, `commands.test.ts`, `defaults.ts`, `palette.ts`, `persistence.ts`, `id.ts` | **Keep** | Core typed document schema, Zod command layer, presets, and test suite. |
| `lib/engine/*`, `lib/geo/polygon.ts`, `lib/materials/*`, `lib/studio/target.ts` | **Keep** | Deterministic procedural 3D compiler, geometry utilities, and PBR texture lab. |
| `store/useSceneStore.ts`, `lib/ui/toast.ts`, `lib/utils.ts` | **Keep** | Single scene command store, toast store, and `cn` utility. |
| `app/(site)/*`, `app/studio/page.tsx`, `components/site/*`, `components/studio/*`, `components/ui/*` | **Keep** | Working landing/placeholder pages, studio editor, and UI kit (to be restyled/wired in later steps). |
| `lib/vision/*`, `app/api/reconstruct/route.ts` | **Keep** | Validated server-side Gemini photo-to-plan pipeline ready for Step G. |
| `lib/product/plans.ts` | **Keep** | Typed entitlements model needed for Step H/J; keep out of dead-code deletion until wired. |
| `package.json` | **Change** | Rename to `"elysium-spaces"`, align `next` & `eslint-config-next` (`15.5.15` / `15.5.29`), add `typecheck` script, remove unused deps. |
| `eslint.config.mjs` | **Keep** | Primary ESLint 9 flat config used by `eslint .`. |
| `.eslintrc.json` | **Delete** | Redundant legacy ESLint config conflicting with ESLint 9 flat config. |
| Unused deps (`@hookform/resolvers`, `@react-three/postprocessing`, `postprocessing`, `@tailwindcss/typography`, `tw-animate-css`, `firebase-tools`) | **Delete** | Installed in `package.json` with zero imports or config usage. |
| `README.md` | **Change** | Replace AI Studio template banner/text with real setup, scripts, env vars, and architecture notes. |
| `.env.example` | **Change** | Document all server/public env vars (`GEMINI_API_KEY`, `NEXT_PUBLIC_APP_URL`, `EXPLABS_API_KEY`) with clear comments. |
| `docs/STATUS.md` | **Change** (Create) | Track working features, stubbed surfaces, next roadmap step, and known bugs. |
| `.github/workflows/ci.yml` | **Change** (Create) | Run `lint`, `typecheck`, `test`, and `build` on every push and PR. |
| `app/api/experiential/route.ts`, `lib/llm.ts`, `hooks/use-mobile.ts`, `components/ui/Field.tsx` | **Keep (flag for Step F/cleanup)** | Either remove once confirmed unwanted (`experiential`/`llm.ts`, `use-mobile.ts`, `ui/Field.tsx`) or repurpose in Step E/F. |

---

## 9. Verification Command Output

### `npm run lint`
- **Command:** `eslint .`
- **Exit code:** `0`
- **Errors / Warnings:** None (0 errors, 0 warnings).

### `npx tsc --noEmit`
- **Exit code:** `0`
- **Errors / Warnings:** None (0 errors, 0 warnings).

### `npm test` (`vitest run`)
- **Exit code:** `0`
- **Output:** `Test Files 1 passed (1)`, `Tests 15 passed (15)` (`lib/scene/commands.test.ts`, 7.71s).

### `npm install`
- **Exit code:** `0`
- **Output:** `added 6 packages, removed 9 packages, changed 6 packages, and audited 1009 packages in 10s`
- **Warnings:** `20 vulnerabilities (17 moderate, 1 high, 2 critical)`

### `npm run build` (default container env `NODE_ENV=development`)
- **Exit code:** `1` (Failed)
- **Warnings & Errors:**
  ```text
  ⚠ You are using a non-standard "NODE_ENV" value in your environment. This creates inconsistencies in the project and is strongly advised against. Read more: https://nextjs.org/docs/messages/non-standard-node-env
  ⚠ Found lockfile missing swc dependencies, patching...
  ⚠ Lockfile was successfully patched, please run "npm install" to ensure @next/swc dependencies are downloaded
  ✓ Compiled successfully in 14.9s
  Skipping linting
  Checking validity of types ...
  Collecting page data ...
  > Build error occurred
  [Error: Invariant: no direct app page entry found for /_not-found]
  ```

### `NODE_ENV=production npm run build`
- **Exit code:** `0` (Succeeded)
- **Warnings:** None (`Skipping linting` due to `eslint: { ignoreDuringBuilds: true }` in `next.config.ts`).
- **Route summary:** `/` (2.02 kB / 158 kB), `/_not-found` (995 B / 104 kB), `/[slug]` (6 SSG paths, 1.75 kB / 118 kB), `/api/experiential` (126 B / 103 kB), `/api/reconstruct` (126 B / 103 kB), `/studio` (178 kB / 334 kB).
