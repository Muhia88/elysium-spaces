<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/9a8c151a-06af-45e4-8883-de53b3df280e

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Assets and licences

Every surface in the Studio is generated in the browser at build time: geometry
is produced from the scene document by `lib/engine/`, and colour, roughness and
normal maps are painted into offscreen canvases by `lib/materials/lab.ts`. No
third-party furniture models, scans or texture files are shipped, and no brand
names or logos appear in scene data, catalogue labels or listing copy.

The material names in `lib/materials/library.ts` (for example "Calacatta gold
marble") describe a finish, not a supplier. If a real, licensed asset is ever
added, record it here with its source, licence and attribution requirement
before it is referenced from `lib/materials/library.ts` or `lib/engine/catalog.ts`.

JavaScript dependencies and their licences live in `package-lock.json`.
