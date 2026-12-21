/**
 * Prisma CLI configuration.
 *
 * This replaces the `prisma` key in package.json, which is deprecated and goes
 * away in Prisma 7. A config file also turns off Prisma's automatic .env
 * loading, so the dotenv import below is what puts DATABASE_URL in the
 * environment for `migrate`, `db seed` and `studio`.
 */
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // The seed lives under src/ with the rest of the TypeScript, so typecheck
    // and build cover it. `prisma db seed` and `prisma migrate reset` run this.
    seed: "tsx src/db/seed.ts",
  },
});
