import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Points DATABASE_URL at the test database before anything imports Prisma.
    setupFiles: ["./tests/setup/test-env.ts"],
    globalSetup: ["./tests/setup/global-setup.ts"],
    include: ["tests/**/*.test.ts"],
    // One database, truncated between tests: two files running at once would
    // pull the rows out from under each other.
    fileParallelism: false,
    // argon2 is deliberately slow, and several tests hash more than once.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
