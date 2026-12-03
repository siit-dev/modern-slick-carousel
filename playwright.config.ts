import { defineConfig } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT || 4173);

export default defineConfig({
  testDir: "./test/playwright",
  fullyParallel: false,
  reporter: "list",
  timeout: 30_000,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: "**/touch.spec.ts",
      use: { browserName: "chromium" },
    },
    {
      name: "firefox",
      testIgnore: "**/touch.spec.ts",
      use: { browserName: "firefox" },
    },
    {
      name: "webkit",
      testIgnore: "**/touch.spec.ts",
      use: { browserName: "webkit" },
    },
    {
      name: "touch",
      testMatch: "**/touch.spec.ts",
      use: { browserName: "chromium", hasTouch: true, isMobile: true },
    },
  ],
  webServer: {
    command: `node test/playwright/serve-root.mjs ${port}`,
    url: `http://127.0.0.1:${port}/slick/slick.css`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
