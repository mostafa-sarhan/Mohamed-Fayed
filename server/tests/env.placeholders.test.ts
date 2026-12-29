/**
 * The example values in .env.example, and a production server that refuses
 * to start on them.
 *
 * `cp .env.example .env` is the first line of the README, so a .env begins
 * life holding every placeholder in that file. On a laptop that is the point
 * of them. In production it is a disaster with a specific shape: JWT_SECRET
 * is the key that signs every session, and the example one is printed in a
 * repository, so a server deployed with it can have the owner's session
 * forged by anybody who has read the file.
 *
 * Two things are checked, and the second matters as much as the first:
 *
 * 1. **Production refuses, and names the variable.** A refusal that said
 *    only "invalid environment" would send somebody reading twenty lines of
 *    .env by eye.
 * 2. **The value is never in the message.** A server that prints its own
 *    secrets on the way down has published them to wherever the logs go —
 *    and this check also fires on a *real* secret that happens to match, so
 *    the message must be safe in that case too.
 *
 * And development keeps working, which is the whole reason the rule is
 * production-only.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { environmentSchema } from "../src/config/env.js";

const here = dirname(fileURLToPath(import.meta.url));
const exampleFile = join(here, "..", ".env.example");

/** Every `KEY=value` in .env.example, comments and blank lines dropped. */
function exampleValues(): Map<string, string> {
  const values = new Map<string, string>();

  for (const raw of readFileSync(exampleFile, "utf8").split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;

    const at = line.indexOf("=");
    if (at <= 0) continue;

    const key = line.slice(0, at).trim();
    const value = line.slice(at + 1).trim();
    if (value !== "") values.set(key, value);
  }

  return values;
}

/**
 * A production environment that is otherwise complete and correct.
 *
 * Real-looking values everywhere, so that when a test puts one placeholder
 * back the only reason to refuse is the placeholder.
 */
function productionEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://course:course@db:5432/course_platform?schema=public",
    CLIENT_ORIGIN: "https://example.org",
    OWNER_EMAIL: "someone@a-real-domain.test",
    JWT_SECRET: "Zf8rUq2m4T7vKx1bNp9sWc3dYh6jLg0aQe5tRi8oUy2w",
    GOOGLE_CLIENT_ID: "1234567890-abcdefghijklmnop.apps.googleusercontent.com",
    TOTP_ENC_KEY: Buffer.alloc(32, 7).toString("base64"),
    VIDEO_ENC_KEY: Buffer.alloc(32, 9).toString("base64"),
    MAIL_TRANSPORT: "smtp",
    SMTP_HOST: "smtp.example.org",
    SMTP_PORT: "587",
    SMTP_SECURE: "false",
    SMTP_USER: "postbox@example.org",
    SMTP_PASS: "a real application password",
    MAIL_FROM: "Mohamed Fayed <postbox@example.org>",
    ...overrides,
  };
}

/** The variables this guard is about, with the value .env.example ships. */
function guardedPlaceholders(): [string, string][] {
  const example = exampleValues();
  const guarded = ["OWNER_EMAIL", "JWT_SECRET", "GOOGLE_CLIENT_ID", "TOTP_ENC_KEY", "SMTP_PASS"];

  return guarded.map((key) => {
    const value = example.get(key);
    if (value === undefined) {
      throw new Error(`.env.example no longer sets ${key}. Update the guard in config/env.ts.`);
    }
    return [key, value];
  });
}

describe("a production server started on the example .env", () => {
  it("is refused, and the variable is named", () => {
    for (const [key, placeholder] of guardedPlaceholders()) {
      const result = environmentSchema.safeParse(productionEnv({ [key]: placeholder }));

      expect(result.success, `${key} was accepted in production`).toBe(false);
      if (result.success) continue;

      const paths = result.error.issues.map((issue) => issue.path.join("."));
      expect(paths, `${key} was not named`).toContain(key);
    }
  });

  it("never puts the value in the message", () => {
    for (const [key, placeholder] of guardedPlaceholders()) {
      const result = environmentSchema.safeParse(productionEnv({ [key]: placeholder }));
      expect(result.success).toBe(false);
      if (result.success) continue;

      /* Every line the server would print, assembled exactly as config/env.ts
         assembles it. The secret must not be anywhere in it — this check
         fires on a real value that happens to match a placeholder too. */
      const printed = result.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("\n");

      expect(printed).not.toContain(placeholder);
    }
  });

  /**
   * Every value in .env.example, not only the five the guard names.
   *
   * This is what keeps the two files in step: a placeholder added or reworded
   * later either fails its own format check or is caught here, rather than
   * quietly becoming a value a production server will start on.
   */
  it("refuses every example value, one at a time", () => {
    const skip = new Set([
      // Not secrets, and correct in production as they stand.
      "NODE_ENV",
      "PORT",
      "STORAGE_DIR",
      "FFMPEG_PATH",
      "FFPROBE_PATH",
      "MAX_VIDEO_GB",
      "KEEP_VIDEO_ORIGINALS",
      "APP_NAME",
      "TRUST_PROXY",
      "MAIL_TRANSPORT",
      "SMTP_PORT",
      "SMTP_SECURE",
      // A local address, refused by nothing here. A production deploy that
      // leaves these is talking to a database and a site that are not there,
      // which fails loudly on the first request rather than quietly.
      "DATABASE_URL",
      "DATABASE_URL_TEST",
      "CLIENT_ORIGIN",
      "SMTP_HOST",
      "SMTP_USER",
      "MAIL_FROM",
    ]);

    for (const [key, value] of exampleValues()) {
      if (skip.has(key)) continue;

      const result = environmentSchema.safeParse(productionEnv({ [key]: value }));
      expect(result.success, `${key}'s example value starts a production server`).toBe(false);
    }
  });
});

describe("the same .env on a laptop", () => {
  it("still starts, placeholders and all", () => {
    const development: NodeJS.ProcessEnv = { ...productionEnv(), NODE_ENV: "development" };
    for (const [key, placeholder] of guardedPlaceholders()) {
      development[key] = placeholder;
    }
    // TOTP_ENC_KEY's placeholder is not 32 bytes of base64, so it fails its
    // own format check in every environment — that one is left real.
    development["TOTP_ENC_KEY"] = Buffer.alloc(32, 7).toString("base64");

    const result = environmentSchema.safeParse(development);

    expect(result.success).toBe(true);
  });

  it("is only production that minds", () => {
    const [[key, placeholder]] = guardedPlaceholders() as [[string, string]];

    expect(environmentSchema.safeParse({ ...productionEnv({ [key]: placeholder }) }).success).toBe(
      false,
    );
    expect(
      environmentSchema.safeParse({
        ...productionEnv({ [key]: placeholder }),
        NODE_ENV: "development",
      }).success,
    ).toBe(true);
  });
});
