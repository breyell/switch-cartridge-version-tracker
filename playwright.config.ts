import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: "http://localhost:5173", channel: "chrome", headless: true },
  webServer: { command: "pnpm dev:5173", url: "http://localhost:5173/about", reuseExistingServer: true, timeout: 120_000 },
});
