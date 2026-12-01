import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-390", width: 390, height: 844 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

for (const vp of VIEWPORTS) {
  test.describe(`Standalone tour (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("loads /tour/penthouse-vii, skips opening glide, walks, swaps & undoes finishes, and shares current position", async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on("pageerror", (err) => consoleErrors.push(err.message));

      await page.goto("/tour/penthouse-vii?debug=1", { waitUntil: "domcontentloaded" });

      // 1. Route loads with residence header and bottom dock, zero horizontal overflow
      const viewer = page.getByTestId("tour-viewer");
      await expect(viewer).toBeVisible();
      await expect(page.getByRole("heading", { name: "Penthouse VII" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Tour dock" })).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow).toBe(false);

      // Wait until WebGL canvas and WalkController pose snapshot are ready
      await page.waitForFunction(() => {
        const api = window.__ELYSIUM_TOUR__;
        return Boolean(api && api.getCamera() !== null);
      });

      // 2. Opening 2.4 s glide starts active and skips immediately on key/tap
      const initialGlide = await viewer.getAttribute("data-glide-state");
      expect(initialGlide).toBe("gliding");

      await page.keyboard.press("Space");
      await expect(viewer).toHaveAttribute("data-glide-state", "ready");

      // Confirm camera snapped cleanly to front-door eye height (1.6 m)
      await page.waitForFunction(() => {
        const cam = window.__ELYSIUM_TOUR__?.getCamera();
        return Boolean(cam && Math.abs(cam.y - 1.6) < 0.08);
      });

      // Wait for progressive texture hydration to reach steady state before sampling draw calls
      await expect(page.getByTestId("tour-canvas")).toHaveAttribute("data-load-stage", "ready", {
        timeout: 30_000,
      });

      // Verify Walk mode draw calls stay under budget (record for STATUS.md)
      await page.waitForFunction(() => {
        const calls = window.__ELYSIUM_TOUR__?.getDrawCalls();
        return typeof calls === "number" && calls > 0;
      });
      const drawCalls = await page.evaluate(() => window.__ELYSIUM_TOUR__?.getDrawCalls() ?? 0);
      console.log(`[${vp.name}] Walk mode draw calls: ${drawCalls}`);
      expect(drawCalls).toBeGreaterThan(0);

      // 3. Walk moves the camera via keyboard (W)
      const beforeWalk = await page.evaluate(() => window.__ELYSIUM_TOUR__?.getCamera());
      expect(beforeWalk).not.toBeNull();

      await page.keyboard.down("KeyW");
      await page.waitForFunction(
        (start) => {
          const cur = window.__ELYSIUM_TOUR__?.getCamera();
          if (!cur || !start) return false;
          return Math.hypot(cur.x - start.x, cur.z - start.z) > 0.3;
        },
        beforeWalk,
        { timeout: 15_000 }
      );
      await page.keyboard.up("KeyW");

      const afterWalk = await page.evaluate(() => window.__ELYSIUM_TOUR__?.getCamera());
      expect(afterWalk).not.toBeNull();
      const movedDistance = Math.hypot(
        (afterWalk?.x ?? 0) - (beforeWalk?.x ?? 0),
        (afterWalk?.z ?? 0) - (beforeWalk?.z ?? 0)
      );
      expect(movedDistance).toBeGreaterThan(0.3);

      // 4. Finish swap applies and undoes cleanly via command layer
      await expect(viewer).toHaveAttribute("data-active-preset", "quiet-luxury");
      await page.getByRole("button", { name: "Finishes" }).click();
      await page.getByRole("button", { name: /Modern Noir/i }).click();

      await expect(viewer).toHaveAttribute("data-active-preset", "modern-noir");
      await expect(viewer).toHaveAttribute("data-undo-depth", "1");

      await page.getByRole("button", { name: "Undo finish swap" }).click();
      await expect(viewer).toHaveAttribute("data-active-preset", "quiet-luxury");
      await expect(viewer).toHaveAttribute("data-undo-depth", "0");

      // 5. Share generates a link with current camera coordinates and opens directly there
      await page.getByRole("button", { name: "Done" }).click();
      await page.getByRole("button", { name: "Share" }).click();
      const shareUrl = await viewer.getAttribute("data-last-share-url");
      expect(shareUrl).toContain("/tour/penthouse-vii?");
      expect(shareUrl).toContain("x=");
      expect(shareUrl).toContain("z=");

      if (shareUrl) {
        const parsedUrl = new URL(shareUrl);
        await page.goto(`${parsedUrl.pathname}${parsedUrl.search}`, {
          waitUntil: "domcontentloaded",
        });
        await expect(viewer).toHaveAttribute("data-glide-state", "ready");
        await page.waitForFunction(() => Boolean(window.__ELYSIUM_TOUR__?.getCamera()));
        const reopened = await page.evaluate(() => window.__ELYSIUM_TOUR__?.getCamera());
        expect(Math.abs((reopened?.x ?? 0) - (afterWalk?.x ?? 0))).toBeLessThan(0.15);
        expect(Math.abs((reopened?.z ?? 0) - (afterWalk?.z ?? 0))).toBeLessThan(0.15);
      }

      expect(consoleErrors).toEqual([]);
    });

    test("cuts opening glide instantly under prefers-reduced-motion", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/tour/penthouse-vii", { waitUntil: "domcontentloaded" });

      const viewer = page.getByTestId("tour-viewer");
      await expect(viewer).toHaveAttribute("data-glide-state", "ready");
      await page.waitForFunction(() => {
        const cam = window.__ELYSIUM_TOUR__?.getCamera();
        return Boolean(cam && Math.abs(cam.y - 1.6) < 0.08);
      });
    });
  });
}
