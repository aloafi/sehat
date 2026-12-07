/** Phase A.1 screenshots of /internal/brand-preview (SHOTS=1 only). One full-page shot per brand option. */
import { expect, test } from "@playwright/test";
import { mockBackend } from "./mock";

test.skip(!process.env.SHOTS, "screenshots only on demand");

test("brand preview", async ({ page }, info) => {
  test.skip(info.project.name !== "light", "the page shows both modes itself");
  await mockBackend(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/internal/brand-preview");
  for (const id of ["navy", "teal", "indigo"]) {
    const sec = page.locator(`section:has(#brand-${id})`);
    await expect(sec).toBeVisible();
    await sec.screenshot({ path: `../../docs/reports/phase-a-shots/brand-${id}.png` });
  }
  // every contrast table reports zero failures
  const summaries = await page.locator("details summary").allTextContents();
  expect(summaries.length).toBe(6);
  for (const s of summaries) expect(s).toMatch(/، 0 منها/);
});
