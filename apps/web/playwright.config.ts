import { defineConfig } from "@playwright/test";
import { API_PORT, API_URL, MONGODB_URI, WEB_PORT, WEB_URL } from "./e2e/env";

/**
 * End to end tests: a real Chromium against the real web app (dev server) and
 * the real API, on their own ports and their own database (`smallweb_e2e`),
 * so they never meet a development server or the development data.
 * The global setup seeds that database; the teardown drops it.
 */
export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  // One browser at a time: the tests share one database and memory is tight.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  forbidOnly: true,
  reporter: [["list"]],
  // The dev server compiles a route the first time it is asked for.
  timeout: 120_000,
  expect: { timeout: 20_000 },
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL: WEB_URL,
    browserName: "chromium",
    viewport: { width: 1280, height: 800 },
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    trace: "off",
  },
  webServer: [
    {
      name: "api",
      command: "pnpm exec nest build && node dist/main.js",
      cwd: "../api",
      url: `${API_URL}/people`,
      env: { PORT: String(API_PORT), MONGODB_URI, WEB_ORIGIN: WEB_URL },
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      name: "web",
      command: `pnpm exec next dev --port ${WEB_PORT}`,
      url: `${WEB_URL}/publish`,
      env: { NEXT_PUBLIC_API_URL: API_URL },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
