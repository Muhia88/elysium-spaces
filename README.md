# Elysium Spaces

Walk through a property before it is built. Elysium Spaces turns a residence into a single serialisable `SceneDocument` that drives a browser-native 3D tour, a design studio, share links, and server-side AI tools.

## Local Setup

**Prerequisites:** Node.js 20+ (tested on Node 22) and npm.

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure any optional server keys:
   ```bash
   cp .env.example .env.local
   ```
3. Start the development server on port 3000:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000` for the overview or `http://localhost:3000/studio` for the 3D Studio.

## Scripts

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `next dev -p 3000 -H 0.0.0.0` | Start Next.js dev server on port 3000 |
| `npm run build` | `node scripts/build.mjs` | Clear stale `.next` dev artifacts, force `NODE_ENV=production`, and run `next build` |
| `npm start` | `next start` | Run production server |
| `npm run lint` | `eslint .` | Run ESLint 9 flat config (`eslint.config.mjs`) |
| `npm run typecheck` | `tsc --noEmit` | Run strict TypeScript typechecking |
| `npm test` | `vitest run` | Run Vitest unit tests |

> **Why `scripts/build.mjs`?** Shells or containers that export `NODE_ENV=development` (or leave partial `next dev` output inside `.next/`) cause Next.js 15 `next build` to fail with `Invariant: no direct app page entry found for /_not-found`. `scripts/build.mjs` logs when a non-production `NODE_ENV` is overridden, cleans `.next/`, and invokes `next build` with `NODE_ENV=production`.

## Preview Deployment (Vercel)

1. Connect the repository in Vercel (`vercel.json` pins `framework: "nextjs"`, `installCommand: "npm ci"`, `buildCommand: "npm run build"`, and security headers).
2. `next.config.ts` disables `output: "standalone"` automatically when `VERCEL` is set by the platform.
3. Never commit `.env*` files or `.vercel` (both are gitignored).
4. Once deployed, open `https://<your-preview-url>/studio?debug` on laptop and phone to capture real hardware baseline metrics.

## Environment Variables

See `.env.example` for the complete list:

- `GEMINI_API_KEY` *(server-only, optional)* — Used by `/api/reconstruct` (`gemini-2.5-flash`) for photograph-to-plan reading. Never shipped to the client bundle. Not required to run `/`, `/[slug]`, or `/studio?debug`.
- `NEXT_PUBLIC_APP_URL` *(public, optional)* — Canonical origin for `metadataBase` in `app/layout.tsx` (defaults to `https://elysiumspaces.com`). Set to the Vercel deployment URL on previews if OpenGraph tags should point to the preview host.

## Architecture Notes

- **Single Document (`lib/schema/scene.ts`):** `SceneDocument` (Zod-validated, units in metres, Y-up, plan in XZ) is the sole source of truth for rooms, openings, parametric features, objects, site, lighting, and camera stops.
- **Command Layer (`lib/scene/commands.ts` & `store/useSceneStore.ts`):** Every edit is validated via `parseCommand` and executed through `applyCommand`. The Zustand store holds up to 100 undo/redo history steps and supports atomic multi-command batches (`dispatchMany`).
- **Procedural 3D Compiler (`lib/engine/`):** `compileScene` converts a `SceneDocument` into merged, material-bucketed `THREE.BufferGeometry` buffers with world-space planar UVs (`lib/engine/mesh.ts`), parametric wall/opening extraction (`lib/engine/walls.ts`), and procedural furniture generators (`lib/engine/catalog.ts`).
- **Procedural PBR Materials (`lib/materials/`):** `lab.ts` generates seamless 512×512 colour, roughness, and normal maps on offscreen canvases from deterministic noise fields (`library.ts`).
- **Persistence (`lib/scene/persistence.ts`):** Scenes save locally in IndexedDB (`idb-keyval`) and encode into URL `#doc=` share fragments (`lz-string`).

## Assets & Licences

Every surface and object in the Studio is generated in the browser at runtime: geometry is produced from the scene document by `lib/engine/`, and colour, roughness, and normal maps are painted into offscreen canvases by `lib/materials/lab.ts`. No third-party 3D models, scans, or texture files are shipped.

Material names in `lib/materials/library.ts` (for example `"Calacatta gold marble"`) describe a finish, not a supplier. Any future third-party asset must have its commercial licence recorded here before being referenced. JavaScript dependency licences are recorded in `package-lock.json`.
