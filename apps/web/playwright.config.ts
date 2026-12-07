import { defineConfig, devices } from "@playwright/test";

/**
 * Regression suite (directive 2.4): the built app against a mocked backend (e2e/mock.ts), in light and dark.
 * The app must be built with NEXT_PUBLIC_SUPABASE_URL=https://e2e-mock.supabase.co (see .github/workflows/ci.yml).
 */
const chrome = process.env.PW_CHROME_PATH ? { launchOptions: { executablePath: process.env.PW_CHROME_PATH } } : {};
export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:3100", locale: "ar-SA", timezoneId: "Asia/Riyadh", trace: "retain-on-failure", ...chrome },
  projects: [
    { name: "light", use: { ...devices["Desktop Chrome"], colorScheme: "light", ...chrome } },
    { name: "dark", use: { ...devices["Desktop Chrome"], colorScheme: "dark", ...chrome } },
  ],
  webServer: { command: "npx next start -p 3100", url: "http://localhost:3100/login", reuseExistingServer: !process.env.CI, timeout: 60_000 },
});
