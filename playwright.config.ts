import { defineConfig } from "@playwright/test";

// These journeys use the real app, database and AI, so they are run by hand and not in CI:
//   $env:LIVE_URL="https://..."; npm run test:live
export default defineConfig({
  testDir: "tests",
  timeout: 90_000,
  expect: { timeout: process.env.LIVE_URL?.includes("localhost") ? 10_000 : 45_000 }, // the AI may need several tries
  fullyParallel: true,
  workers: 2, // the free AI plan allows 15 requests a minute
  reporter: "list",
  use: { baseURL: process.env.LIVE_URL ?? "http://localhost:3000", channel: "msedge", screenshot: "only-on-failure" },
});
