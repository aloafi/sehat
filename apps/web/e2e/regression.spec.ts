/**
 * The five flows that must keep working after every phase (directive 2.4). Synthetic data only.
 * Runs in light and dark (see playwright.config.ts projects).
 */
import { expect, test } from "@playwright/test";
import path from "node:path";
import { mockBackend, SUPABASE_HOST } from "./mock";

test.describe.configure({ mode: "parallel" });

test("1. تسجيل الدخول مع «تذكرني»", async ({ page }) => {
  const { calls } = await mockBackend(page);
  await page.addInitScript(() => localStorage.clear());
  await page.goto("/login");
  await expect(page.getByText("تذكرني")).toBeVisible();
  await page.locator('input[type="email"]').fill("ceo@example.test");
  await page.locator('input[type="password"]').fill("synthetic-password");
  await page.getByRole("button", { name: /تسجيل الدخول|دخول/ }).first().click();
  await expect.poll(() => calls.some((c) => c.kind === "auth" && c.name === "token")).toBe(true);
  // remembered: the session is kept in localStorage (survives a browser restart)
  await expect.poll(() => page.evaluate((h) => !!localStorage.getItem(`sb-${h.split(".")[0]}-auth-token`), SUPABASE_HOST)).toBe(true);
});

test("2. المدير يفعّل حساباً جديداً ويسند صلاحياته", async ({ page }) => {
  const pending = { user_id: "u9", email: "new@example.test", name: "موظف", created_at: "2026-12-07T08:00:00Z", status: "pending", roles: [] };
  const { calls } = await mockBackend(page, { users: [pending] });
  await page.goto("/admin");
  await expect(page.getByText("new@example.test")).toBeVisible();
  await page.getByRole("button", { name: /تفعيل الحساب/ }).first().click();
  await expect.poll(() => calls.find((c) => c.name === "api_activate_user")?.body.p_user).toBe("u9");
});

test("3. رفع ملف ← إرساله ← نشر اللوحة ← عرضها للرئيس التنفيذي", async ({ page }) => {
  const { calls } = await mockBackend(page);
  await page.goto("/upload");
  await page.locator('input[type="file"]').first().setInputFiles(path.join(__dirname, "fixtures", "synthetic-visits.xlsx"));
  await page.locator("label", { hasText: "بيانات مجمّعة" }).locator('input[type="checkbox"]').check();
  await page.getByRole("button", { name: /للاعتماد/ }).click();
  await expect.poll(() => calls.some((c) => c.name === "api_submit_dataset")).toBe(true);

  await page.goto("/studio/edit?id=h1");
  await page.getByRole("button", { name: /^نشر/ }).first().click();
  await expect.poll(() => calls.some((c) => c.name === "api_publish_dashboard")).toBe(true);

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "لوحة الرئيس التنفيذي" })).toBeVisible();
  await expect(page.getByText("الزيارات حسب المنشأة")).toBeVisible();
  await expect(page.locator('[role="img"] svg').first()).toBeVisible();
});

test("4. المحلل الذكي والإحاطة التنفيذية ووضع العرض", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/assistant");
  await expect(page.getByText("ما أهم المؤشرات؟").first()).toBeVisible();

  await page.goto("/brief?id=d1");
  await expect(page.getByText("الطلب مستقر والانتظار متفاوت بين المنشآت").first()).toBeVisible();
  await page.getByRole("button", { name: "وضع العرض" }).click();
  await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
  await page.keyboard.press("Escape");
});

test("5. اللوحة والإحاطة تعملان والذكاء الاصطناعي معطّل", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mockBackend(page, { ai: false });
  await page.goto("/");
  await expect(page.getByText("الزيارات حسب المنشأة")).toBeVisible();
  await expect(page.locator('[role="img"] svg').first()).toBeVisible();
  await page.goto("/brief?id=d1");
  await expect(page.getByText("الاستنتاجات بالتفصيل")).toBeVisible();
  await expect(page.getByText(/تعذّرت القراءة الاستشارية/)).toBeVisible();
  expect(errors).toEqual([]);
});
