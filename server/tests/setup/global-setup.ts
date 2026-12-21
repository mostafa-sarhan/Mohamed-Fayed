import { execFileSync } from "node:child_process";
import "dotenv/config";

/**
 * Brings the test database up to the current migrations, once, before any
 * test file runs.
 *
 * `migrate deploy` rather than `migrate dev`: it only applies what is already
 * in prisma/migrations, so a test run can never invent a migration or prompt
 * for one.
 */
export default function setup(): void {
  const testUrl = process.env.DATABASE_URL_TEST;

  if (!testUrl) {
    throw new Error(
      "DATABASE_URL_TEST is not set. Copy it from .env.example and create the database:\n" +
        "  docker compose exec db createdb -U course course_platform_test",
    );
  }

  try {
    execFileSync("npx", ["prisma", "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: testUrl },
      stdio: "pipe",
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not migrate the test database.\n` +
        `Create it first with:\n` +
        `  docker compose exec db createdb -U course course_platform_test\n\n${detail}`,
    );
  }
}
