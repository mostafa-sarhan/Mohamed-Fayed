/**
 * Runs before every test file, and before anything imports the Prisma client.
 *
 * It is what points the suite at the test database. The guard below is the
 * important part: the helpers in db.ts truncate every table, so pointing at
 * the development database by accident would quietly empty it.
 */
import "dotenv/config";

const developmentUrl = process.env.DATABASE_URL;
const testUrl = process.env.DATABASE_URL_TEST;

if (!testUrl) {
  throw new Error(
    "DATABASE_URL_TEST is not set. Copy it from .env.example and create the database:\n" +
      "  docker compose exec db createdb -U course course_platform_test",
  );
}

if (testUrl === developmentUrl) {
  throw new Error(
    "DATABASE_URL_TEST points at the same database as DATABASE_URL. " +
      "The test run truncates every table, so it must have its own database.",
  );
}

process.env.DATABASE_URL = testUrl;
process.env.NODE_ENV = "test";
