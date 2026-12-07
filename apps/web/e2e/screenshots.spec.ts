/** Report screenshots for phase 0 (light and dark). Runs only with SHOTS=1; not part of the regression gate. */
import { test } from "@playwright/test";
import { mockBackend } from "./mock";

test.skip(!process.env.SHOTS, "screenshots only on demand");

test("phase 0 screens", async ({ page }, info) => {
  const dir = `../../docs/reports/phase-0-shots/${info.project.name}`;
  await mockBackend(page);
  await page.goto("/data");
  await page.getByText("زيارات الطوارئ (اصطناعية)").first().waitFor();
  await page.screenshot({ path: `${dir}/data.png`, fullPage: true });
  await page.getByRole("button", { name: "الأرشيف" }).click();
  await page.getByText("مجموعة مؤرشفة (اصطناعية)").waitFor();
  await page.screenshot({ path: `${dir}/archive.png` });
  await page.keyboard.press("Escape");
  await page.goto("/data");
  await page.getByRole("button", { name: /السجل/ }).first().click();
  await page.getByText("الإصدارات").waitFor();
  await page.screenshot({ path: `${dir}/versions.png` });
});
