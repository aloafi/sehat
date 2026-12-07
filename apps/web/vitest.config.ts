import { defineConfig } from "vitest/config";

// Unit tests only; the browser regression suite in e2e/ runs with Playwright.
export default defineConfig({ test: { include: ["lib/**/*.test.ts", "styles/**/*.test.ts"], exclude: ["e2e/**", "node_modules/**"] } });
