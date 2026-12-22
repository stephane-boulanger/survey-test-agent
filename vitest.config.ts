import { defineConfig } from "vitest/config";

// Only test/: the tests exported for bugs, under out/, are run by Playwright.
export default defineConfig({ test: { include: ["test/**/*.test.ts"], testTimeout: 30_000 } });
