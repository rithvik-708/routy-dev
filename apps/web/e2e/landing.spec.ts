import { expect, test, type Page } from "@playwright/test";

/**
 * The landing must look exactly as it did before the monorepo move (DB-0).
 * A deliberate landing change updates the baseline in the same PR, with the reason.
 *
 * Determinism: the fake clock freezes timers and animation frames, so the cycling
 * routing diagram stays on its first scenario and Motion springs only advance when
 * the test runs the clock. The viewport at `vp` decides the responsive layout; the
 * capture then uses a viewport as tall as the page.
 */

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "375", width: 375, height: 812 },
] as const;
const SCHEMES = ["light", "dark"] as const;

async function collectCspViolations(page: Page): Promise<string[]> {
  const violations: string[] = [];
  page.on("console", (msg) => {
    const text = msg.text();
    if (/Content Security Policy|Refused to (load|execute|apply|connect|frame)/i.test(text)) {
      violations.push(text);
    }
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      console.error(`Content Security Policy violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return violations;
}

/**
 * Render the whole page in one viewport as tall as the page, so every whileInView reveal
 * and in-view state fires at once and nothing re-triggers during capture (a fullPage
 * screenshot resizes the viewport mid-capture). The fake clock then finishes the springs.
 * The page has no viewport-height layout besides `body { min-height: 100dvh }`.
 */
async function renderFullHeight(page: Page, width: number) {
  await page.clock.runFor(500);
  for (let i = 0; i < 3; i++) {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    if (page.viewportSize()?.height === height) break;
    await page.setViewportSize({ width, height });
    // IntersectionObserver callbacks run on real time, not the fake clock: let them fire
    // before running the springs, then once more for anything that starts late.
    await page.waitForTimeout(400);
    await page.clock.runFor(3000);
    await page.waitForTimeout(200);
    await page.clock.runFor(3000);
  }
  await page.evaluate(() => document.fonts.ready);
}

for (const scheme of SCHEMES) {
  for (const vp of VIEWPORTS) {
    test(`landing matches baseline at ${vp.name}px (${scheme})`, async ({ page }) => {
      const violations = await collectCspViolations(page);
      // install() alone keeps time running; pauseAt freezes it so only runFor moves it.
      await page.clock.install({ time: new Date("2026-12-17T00:00:00Z") });
      await page.clock.pauseAt(new Date("2026-12-17T00:00:01Z"));
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });

      await page.goto("/");
      await renderFullHeight(page, vp.width);
      expect(violations, "CSP violations on the landing").toEqual([]);

      await expect(page).toHaveScreenshot(`landing-${vp.name}-${scheme}.png`, {
        animations: "disabled",
        caret: "hide",
      });
    });
  }
}
