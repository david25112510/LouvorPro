import { defineConfig, devices } from "@playwright/test";

/**
 * E2E (Saneamento P1-9): fluxos completos no navegador real.
 * Sobe o build de produção local (webServer) — no CI com PostgreSQL
 * de teste; local, `npm run build && npm run test:e2e`.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["html", { open: "never" }], ["list"]] : "list",
  use: {
    baseURL: process.env.LOUVORPRO_E2E_BASE_URL ?? "http://localhost:3100",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "chromium-720p",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 720 } },
    },
  ],
  webServer: process.env.LOUVORPRO_E2E_BASE_URL
    ? undefined
    : {
        command: "npm run start -- --port 3100",
        url: "http://localhost:3100/api/health",
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
