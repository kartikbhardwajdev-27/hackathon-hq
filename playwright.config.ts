import { defineConfig } from "@playwright/test";

// Needs a running app and demo data on a test project. See docs/load-testing.md.
process.loadEnvFile(".env.local");

export default defineConfig({
  testDir: "tests/browser",
  workers: 1, // the tests share one demo event
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    baseURL: process.env.APP_URL ?? "http://localhost:3000",
    timezoneId: "Asia/Kolkata",
    locale: "en-IN",
    trace: "retain-on-failure",
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    },
  },
});
