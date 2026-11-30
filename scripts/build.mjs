import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Wrapper around `next build` so `npm run build` succeeds regardless of the
 * caller shell's NODE_ENV (e.g. containers that export NODE_ENV=development).
 *
 * Next.js 15 requires NODE_ENV=production during production builds; running
 * `next build` with NODE_ENV=development or over stale `next dev` artifacts
 * triggers `Invariant: no direct app page entry found for /_not-found`.
 */
const callerNodeEnv = process.env.NODE_ENV;
if (callerNodeEnv && callerNodeEnv !== "production") {
  console.warn(
    `[build] Shell NODE_ENV=${callerNodeEnv} detected. Forcing NODE_ENV=production for next build.`
  );
}

const nextDir = path.join(process.cwd(), ".next");
fs.rmSync(nextDir, { recursive: true, force: true });

const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const result = spawnSync(process.execPath, [nextBin, "build"], {
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: "production",
  },
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
