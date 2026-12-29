import { defineConfig } from "vitest/config";

// "npm test" needs nothing but Node. "npm run test:db" also needs the local test database.
export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["src/**/*.test.ts"], exclude: ["src/**/*.db.test.ts"], testTimeout: 60_000 } },
      { test: { name: "db", include: ["src/**/*.db.test.ts"], testTimeout: 20_000, hookTimeout: 40_000, fileParallelism: false } },
    ],
  },
});
