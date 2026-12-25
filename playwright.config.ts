import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "test",
  testMatch: "**/*.spec.ts",
  timeout: 120_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  forbidOnly: !!process.env.CI,
  // A retry would hide exactly the races these tests look for
  retries: 0,
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  use: { browserName: "chromium", trace: "off" },
});
