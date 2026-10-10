import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    testTimeout: 120_000,
    hookTimeout: 60_000,
    // Serial: ONE worker only — suites share rate-limit buckets + one test database,
    // so file-level parallelism would corrupt each other's state.
    pool: "forks",
    maxWorkers: 1,
    fileParallelism: false,
  },
});
