/**
 * Runs before every test file, and before anything imports the Prisma client.
 *
 * It is what points the suite at the test database. The guard below is the
 * important part: the helpers in db.ts truncate every table, so pointing at
 * the development database by accident would quietly empty it.
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

/*
 * Uploads go to a throwaway directory, never to the one in .env.
 *
 * The file tests write real bytes and delete them again, so pointing them at
 * a developer's own STORAGE_DIR would mean a test run quietly removing files
 * belonging to real lessons. A fresh directory under the OS temporary folder,
 * named for this process, is impossible to confuse with anything real and is
 * cleaned up by the suite's teardown.
 */
process.env.STORAGE_DIR = join(tmpdir(), `course-platform-test-storage-${String(process.pid)}`);

/*
 * A video key for the run, generated here rather than read from .env.
 *
 * VIDEO_ENC_KEY is required and has no default, so the suite needs one. It
 * must not be the developer's: a test that happened to write a sealed key
 * would be sealed with the real key, and a fixture encrypted with production
 * secrets is a secret in the repository waiting to happen. A fresh random
 * one per run also proves the sealing round-trips rather than that a
 * particular key does.
 */
process.env.VIDEO_ENC_KEY ??= randomBytes(32).toString("base64");

/*
 * Card payment, switched on for the run with values of the suite's own.
 *
 * Invented here, never read from .env. The real file holds a genuine XPay
 * **test** key and the real webhook secret for the owner's endpoint, and a
 * test suite that signed its fixtures with those would be putting a live
 * secret into everything it wrote — and would pass or fail depending on whose
 * laptop it ran on. These are the right shape (`sk_test_`, `whsec_`) so the
 * environment's own checks are exercised, and they are good for nothing else.
 *
 * `??=` so a test that needs card payment *off* can set them aside first.
 */
process.env.XPAY_SECRET_KEY ??= `sk_test_${randomBytes(16).toString("hex")}`;
process.env.XPAY_WEBHOOK_SECRET ??= `whsec_${randomBytes(16).toString("hex")}`;
process.env.PUBLIC_SITE_URL ??= "http://localhost:5173";
