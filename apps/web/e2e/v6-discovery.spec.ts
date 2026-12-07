/**
 * V6 phase 1 (discovery): screenshots of today's journeys for the three personas. SHOTS=1 only.
 * Names in the file list reproduce the patterns found in production (docs/v6/current-state.md); rows are synthetic.
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { datasetLike, mockBackend } from "./mock";

test.skip(!process.env.SHOTS, "screenshots only on demand");

const OUT = "../../docs/v6/shots";
const BP = "Business Plan 2026 V3.1";
const names: [string, string, string | null, number, string][] = [
  ["Business Plan 2026 V3.1 — Data_Entry — جدول 3", BP, null, 26, "submitted"],
  ["Data_Entry — جدول 3", BP, "Data_Entry", 26, "submitted"],
  ["Business Plan 2026 V3.1 — MasterSheet — جدول 2", BP, null, 73, "published"],
  ["Business Plan 2026 V3.1 — HCD — جدول 2", BP, null, 1, "submitted"],
  ["مدمج: HCD + HCD-Pf + HCD-Moc + HS + DTT + Finance + HR + Operation + Quality + GRC + PMO + CCCM + Internal Audit + Maste", BP, null, 297, "submitted"],
  ["BP_Backend_Data", BP, "BP_Backend_Data", 157, "submitted"],
  ["Numerator", BP, "HCD-Pf", 2, "submitted"],
  ["Business Plan 2026 V3.1 — KPI Name", BP, null, 2, "submitted"],
  ["‎⁨المؤشرات⁩", "‎⁨المؤشرات⁩", "ورقة1", 5, "submitted"],
  ["مؤشرات رضى المستفيدين والبوابة - نوفمبر", "‎⁨المؤشرات⁩", "ورقة1", 5, "submitted"],
];
const datasets = names.map(([name, folder, sheet, rows, status], i) => datasetLike({ id: `p${i}`, name, folder, sheet, rows, status, file: `${folder}.xlsx`, synthetic: false, has_viz: false }));

async function shot(page: Page, name: string, full = false) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
}

test("data manager: finding files", async ({ page }) => {
  await mockBackend(page, { datasets });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/data");
  await expect(page.getByText("BP_Backend_Data").first()).toBeVisible();
  await shot(page, "dm-1-data-page", true);
  await page.getByRole("button", { name: /السجل/ }).first().click();
  await shot(page, "dm-2-history");
});

test("editor: upload a 4-sheet workbook", async ({ page }) => {
  await mockBackend(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/upload");
  await shot(page, "ed-1-upload");
  await page.locator('input[type="file"]').first().setInputFiles(path.join(__dirname, "fixtures", "synthetic-oc-ticketing.xlsx"));
  await page.waitForTimeout(800);
  await shot(page, "ed-2-tables", true);
  const review = page.getByRole("button", { name: /راجع|مراجعة|اختيار/ }).first();
  if (await review.isVisible()) { await review.click(); await page.waitForTimeout(800); }
  await shot(page, "ed-3-review", true);
});

test("editor: dashboard editor and adding a chart", async ({ page }) => {
  await mockBackend(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/studio/edit?id=h1");
  await expect(page.getByRole("textbox", { name: "عنوان اللوحة" })).toBeVisible();
  await shot(page, "ed-4-editor");
  const add = page.getByRole("button", { name: /^إضافة/ }).first();
  await add.click({ timeout: 5000 }).then(() => shot(page, "ed-5-add")).catch(() => console.log("ADD not reachable"));
  await page.keyboard.press("Escape");
  await page.goto("/studio/edit?id=h1");
  const card = page.locator("text=الزيارات حسب المنشأة").first();
  await card.hover({ timeout: 5000 }).catch(() => {});
  await page.getByRole("button", { name: "تعديل", exact: true }).first().click({ timeout: 5000 })
    .then(() => shot(page, "ed-6-chart-editor")).catch(() => console.log("EDIT not reachable"));
});

for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]] as const) {
  test(`ceo: home at ${w}x${h}`, async ({ page }, info) => {
    await mockBackend(page);
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "لوحة الرئيس التنفيذي" })).toBeVisible();
    await page.waitForTimeout(1200);
    const scroll = await page.evaluate(() => ({ doc: document.documentElement.scrollHeight, vh: innerHeight }));
    test.info().annotations.push({ type: "scroll", description: `${info.project.name} ${w}x${h}: page ${scroll.doc}px vs viewport ${scroll.vh}px` });
    console.log(`SCROLL ${info.project.name} ${w}x${h} ${scroll.doc} ${scroll.vh}`);
    await shot(page, `ceo-${info.project.name}-${w}x${h}`);
  });
}
