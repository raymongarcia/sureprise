import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./tests/e2e/settings";

// Tests the production build, because caching and static pages behave differently in development.
// Needs `npm run db:start`. Playwright starts and stops the other servers itself.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  workers: 3,
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: { baseURL: E2E.appUrl, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "mobile", use: devices["Pixel 7"], testMatch: /storefront/ },
  ],
  webServer: [
    { command: "tsx tests/e2e/mock-server.ts", url: `${E2E.mockUrl}/ready`, reuseExistingServer: false },
    {
      command: `npm run db:migrate && npm run db:seed && npm run build && npm run start -- --port ${E2E.appPort}`,
      url: `${E2E.appUrl}/login`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: E2E.appEnv,
    },
  ],
});
