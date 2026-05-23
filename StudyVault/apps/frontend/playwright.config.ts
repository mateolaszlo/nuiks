import { defineConfig } from "@playwright/test";

const jsonReportPath = process.env.PLAYWRIGHT_JSON_REPORT_PATH;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120_000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:8080",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "chromium",
      dependencies: ["setup"],
      testIgnore: /auth\.setup\.ts/,
    },
  ],
  reporter: jsonReportPath
    ? [["list"], ["json", { outputFile: jsonReportPath }], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
});
