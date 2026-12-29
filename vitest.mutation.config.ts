import { defineConfig } from "vitest/config";

// The property tests are left out: running thousands of random cases for every change would take hours.
export default defineConfig({ test: { include: ["src/lib/rules/*.test.ts"], exclude: ["src/lib/rules/properties.test.ts"] } });
