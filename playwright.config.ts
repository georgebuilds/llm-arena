import { defineConfig } from "@playwright/test";

const origin = "http://127.0.0.1:4173";

export default defineConfig({
  testDir: "tests/browser",
  timeout: 60_000,
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: `${origin}/llm-arena/`,
    serviceWorkers: "block",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node tests/browser/serve-pages.mjs",
    url: `${origin}/llm-arena/`,
  },
});
