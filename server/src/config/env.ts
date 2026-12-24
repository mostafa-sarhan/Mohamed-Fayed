import "dotenv/config";
import { resolve } from "node:path";
import { z } from "zod";

/**
 * Express's `trust proxy` setting, which decides what `req.ip` means and so
 * what the rate limiters count. Accepts the same values Express does:
 * "false", "true", a hop count, or a name/subnet such as "loopback".
 * Keep it false unless a proxy really does sit in front, or a client can
 * forge X-Forwarded-For and walk around the limits.
 */
const trustProxy = z
  .string()
  .default("false")
  .transform((raw) => {
    const value = raw.trim();
    if (value.toLowerCase() === "false") return false;
    if (value.toLowerCase() === "true") return true;
    if (/^\d+$/.test(value)) return Number(value);
    return value;
  });

/**
 * The key that signs access tokens. At least 32 bytes: HS256 keys shorter than
 * the 256-bit hash they feed add nothing, and a short one is usually a
 * memorable one. Generate with `openssl rand -base64 48`.
 */
const jwtSecret = z
  .string()
  .refine((value) => Buffer.byteLength(value, "utf8") >= 32, {
    message: "must be at least 32 bytes — generate one with `openssl rand -base64 48`",
  });

/**
 * The OAuth client ID the Google button is issued against, and the audience
 * every ID token must name.
 *
 * Public by design: it ships in the client bundle and identifies the app
 * rather than authenticating it. This flow has no client secret, and adding
 * one would mean a different flow.
 */
const googleClientId = z
  .string()
  .trim()
  .min(1)
  .refine((value) => value.endsWith(".apps.googleusercontent.com"), {
    message: 'must be a Google OAuth client ID, ending in ".apps.googleusercontent.com"',
  });

/**
 * How mail leaves the process.
 *
 * `console` prints the subject, the recipient and the link to the server log
 * instead of sending, so the whole flow can be walked through without an SMTP
 * account. It is honoured in development only: a production process that
 * quietly printed its password-reset links instead of sending them would look
 * exactly like one that works.
 */
const mailTransport = z.enum(["smtp", "console"]).default("smtp");

/**
 * The address messages are sent from. Either a bare address or the
 * `Name <address>` form, because that is what shows in an inbox.
 *
 * With Gmail this has to be the account SMTP_USER signs in as — Gmail
 * rewrites anything else, so a mismatch does not fail, it just silently sends
 * as somebody other than who the template says.
 */
const mailFrom = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) => {
      const match = /<([^>]+)>\s*$/.exec(value);
      const address = match?.[1]?.trim() ?? value;
      return z.email().safeParse(address).success;
    },
    { message: 'must be an email address, or the "Name <address>" form' },
  );

/**
 * The key the owner's TOTP secret is encrypted with, and the pepper the
 * recovery-code hashes are keyed with.
 *
 * 32 raw bytes, base64. It is not a password and must not be a memorable
 * string: generate one with `openssl rand -base64 32`. Losing it means the
 * owner has to enrol their authenticator app again and take a new set of
 * recovery codes; leaking it turns a database dump into a working second
 * factor, which is the whole thing this is here to prevent.
 */
const totpEncKey = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) => {
      try {
        return Buffer.from(value, "base64").length === 32;
      } catch {
        return false;
      }
    },
    { message: "must be 32 bytes, base64 — generate one with `openssl rand -base64 32`" },
  );

/**
 * Where uploaded bytes live.
 *
 * A path on disk, resolved absolute, created at startup. It must sit outside
 * anything the web server hands out directly: everything in it is reached
 * only through a guarded endpoint that checks who is asking, and a directory
 * served as static files would hand the same bytes to anybody who guessed a
 * key. Keep it out of the repository too — it is data, not code, and it is
 * the one directory a backup has to include that `git clone` will not give
 * you back.
 *
 * The default is `server/storage`, which .gitignore covers.
 */
const storageDir = z
  .string()
  .trim()
  .min(1)
  .default("storage")
  .transform((value) => resolve(value));

/**
 * The key every video's own encryption key is sealed with.
 *
 * Separate from TOTP_ENC_KEY on purpose, though both are 32 base64 bytes.
 * They protect different things for different lengths of time: the TOTP key
 * can be rotated in an afternoon by re-enrolling one authenticator app,
 * while this one is the only thing standing between a database dump and
 * every video on the site, and rotating it means re-sealing every asset.
 * Sharing one key would mean the cheap rotation could never happen without
 * the expensive one.
 *
 * Required, with no default. A default here would be a key in the
 * repository, which is not a key.
 */
const videoEncKey = z
  .string()
  .trim()
  .min(1, "VIDEO_ENC_KEY is required — generate one with `openssl rand -base64 32`")
  .refine(
    (value) => {
      try {
        return Buffer.from(value, "base64").length === 32;
      } catch {
        return false;
      }
    },
    { message: "must be 32 bytes, base64 — generate one with `openssl rand -base64 32`" },
  );

/**
 * Where ffmpeg and ffprobe are.
 *
 * The bare names by default, found on PATH, which is right for a developer
 * machine with Homebrew and for a container that installed them. A full path
 * is for the server where they live somewhere unusual, or where two versions
 * are installed and only one of them is the one that was tested.
 */
const toolPath = (fallback: string) => z.string().trim().min(1).default(fallback);

/**
 * The XPay secret key, which also says which world the server is in.
 *
 * The prefix is not decoration: `sk_test_` charges nobody and `sk_live_`
 * charges real cards, and they are one character apart in a file nobody reads
 * twice. Checking the shape here means a typo is a refusal at boot with a
 * sentence that names the problem, rather than a card button that takes real
 * money in a staging environment — or, worse, a production site that cheerfully
 * sells the course to everyone for nothing.
 *
 * Which of the two is allowed is decided further down, against NODE_ENV, where
 * both values can be seen at once.
 */
const xpaySecretKey = z
  .string()
  .trim()
  .min(1)
  .refine((value) => value.startsWith("sk_test_") || value.startsWith("sk_live_"), {
    message: 'must be an XPay secret key, starting with "sk_test_" or "sk_live_"',
  });

/** The signing secret of one webhook endpoint. Test and live differ. */
const xpayWebhookSecret = z
  .string()
  .trim()
  .min(1)
  .refine((value) => value.startsWith("whsec_"), {
    message: 'must be an XPay webhook signing secret, starting with "whsec_"',
  });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url(),
  /** Only used by the test run; see docs/testing.md. */
  DATABASE_URL_TEST: z.url().optional(),
  CLIENT_ORIGIN: z.url().default("http://localhost:5173"),
  // The one account the seed promotes to OWNER. Trimmed and lowercased before
  // it is checked, because every email in the database is stored lowercase.
  OWNER_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
  JWT_SECRET: jwtSecret,
  TRUST_PROXY: trustProxy,
  GOOGLE_CLIENT_ID: googleClientId,
  TOTP_ENC_KEY: totpEncKey,
  STORAGE_DIR: storageDir,
  VIDEO_ENC_KEY: videoEncKey,
  FFMPEG_PATH: toolPath("ffmpeg"),
  FFPROBE_PATH: toolPath("ffprobe"),
  /** The largest video the owner may upload, in gigabytes. */
  MAX_VIDEO_GB: z.coerce.number().positive().max(200).default(10),
  /**
   * Keep the uploaded original after a successful encode.
   *
   * Off by default, because the original is the biggest thing on the disk
   * and the encode is what the site serves. Turn it on if you would rather
   * be able to re-encode later — adding a quality, changing the segment
   * length, fixing a bad run — without asking for the file again.
   */
  KEEP_VIDEO_ORIGINALS: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),

  /** Shown in the emails: the brand line, and who the message is about. */
  APP_NAME: z.string().trim().min(1).max(80).default("Mohamed Fayed"),

  MAIL_TRANSPORT: mailTransport,
  // Optional in the schema and required by the refinement below, so the error
  // can say *why* they are needed instead of complaining about four fields
  // when all that is wrong is a missing MAIL_TRANSPORT=console.
  SMTP_HOST: z.string().trim().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().max(65535).optional(),
  SMTP_SECURE: z.enum(["true", "false"]).optional(),
  SMTP_USER: z.string().trim().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  MAIL_FROM: mailFrom.optional(),

  /*
   * ── Card payment ────────────────────────────────────────────────────────
   *
   * All three optional, and that is the feature switch: with no keys the
   * card option is simply off and InstaPay carries the site. A half-set
   * provider is the dangerous state, so the refinement below refuses two of
   * the three rather than guessing which was meant.
   */
  XPAY_SECRET_KEY: xpaySecretKey.optional(),
  XPAY_WEBHOOK_SECRET: xpayWebhookSecret.optional(),
  /**
   * Where the site answers, as the public internet sees it.
   *
   * XPay sends the student back here, so it cannot be inferred from the
   * request: the return address is written down when the session is created,
   * long before the browser that will be redirected has been seen. It must
   * also be a name XPay can resolve, which rules out localhost in production.
   */
  PUBLIC_SITE_URL: z.url().optional(),
});

/**
 * Whether this process prints its emails instead of sending them.
 *
 * Deliberately not a straight read of MAIL_TRANSPORT: `console` outside
 * development is ignored, so staging and production always need real SMTP
 * settings.
 */
function printsMailInstead(env: { NODE_ENV: string; MAIL_TRANSPORT: string }): boolean {
  return env.NODE_ENV === "development" && env.MAIL_TRANSPORT === "console";
}

/**
 * The SMTP settings, checked together rather than field by field.
 *
 * TLS is the whole reason this is a refinement. A mail server offers two ways
 * in and they are not interchangeable: 465 is TLS from the first byte
 * (`secure: true`), 587 starts in the clear and upgrades with STARTTLS
 * (`secure: false`, plus `requireTLS` so an upgrade that does not happen is a
 * failure rather than a plaintext send). Mixing the two either hangs or sends
 * the password in the open, and both are quiet, so the pairing is enforced
 * here instead of being left to whoever writes the .env.
 */
function checkSmtp(env: z.infer<typeof envSchema>, ctx: z.RefinementCtx): void {
  // Nothing to send with and nothing to send: tests never reach a real server
  // (see the mailer), and the console transport does not need an account.
  if (env.NODE_ENV === "test" || printsMailInstead(env)) return;

  const required = ["SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASS", "MAIL_FROM"] as const;

  let missing = false;
  for (const key of required) {
    if (env[key] === undefined) {
      missing = true;
      ctx.addIssue({
        code: "custom",
        path: [key],
        message:
          "required to send email. Set it, or in development set MAIL_TRANSPORT=console to print messages to the log instead.",
      });
    }
  }
  if (missing) return;

  if (env.SMTP_SECURE === "true" && env.SMTP_PORT !== 465) {
    ctx.addIssue({
      code: "custom",
      path: ["SMTP_PORT"],
      message: 'must be 465 when SMTP_SECURE is "true" (implicit TLS)',
    });
  }

  if (env.SMTP_SECURE === "false" && env.SMTP_PORT !== 587) {
    ctx.addIssue({
      code: "custom",
      path: ["SMTP_PORT"],
      message: 'must be 587 when SMTP_SECURE is "false" (STARTTLS)',
    });
  }
}

/**
 * The values .env.example ships, which are examples and not secrets.
 *
 * `cp .env.example .env` is the first step in the README, and a .env made
 * that way starts out holding every one of these. Most are harmless to run a
 * laptop on and catastrophic to run a business on: JWT_SECRET is the key that
 * signs every session, and a server deployed with this one in it can have
 * anybody's session forged by anybody who has read this repository — which is
 * everybody.
 *
 * Several of them already fail their own checks, which is a kind of luck
 * rather than a design: TOTP_ENC_KEY's placeholder happens not to be 32 bytes
 * of base64, and VIDEO_ENC_KEY ships empty. These are the ones that are
 * well-formed enough to start a server.
 *
 * Kept in step with the file by `tests/env.placeholders.test.ts`, which reads
 * .env.example and insists that every value in it is refused — so a
 * placeholder added or reworded later cannot quietly become allowed.
 */
const PLACEHOLDERS: Partial<Record<keyof z.infer<typeof envSchema>, string>> = {
  OWNER_EMAIL: "owner@example.com",
  JWT_SECRET: "replace-me-with-openssl-rand-base64-48-output-at-least-32-bytes",
  GOOGLE_CLIENT_ID: "your-client-id.apps.googleusercontent.com",
  TOTP_ENC_KEY: "replace-me-with-openssl-rand-base64-32-output",
  SMTP_PASS: "your-16-character-app-password",
};

/**
 * In production, a placeholder is a missing value.
 *
 * Only in production. A developer copies .env.example, sets OWNER_EMAIL and
 * DATABASE_URL, and gets on with it — refusing to start on a laptop because
 * the Google client ID is the example one would make the project harder to
 * pick up and protect nothing. What is dangerous is a *deployment* carrying
 * them, where every one of them is public knowledge.
 *
 * **The value is never printed, in either case.** The variable's name is
 * enough to act on, and a server that logs its own secrets on the way down
 * has leaked them to wherever the logs go — which, for the one case where
 * this fires and the value is *not* the known placeholder, could be a real
 * secret that merely resembles one.
 */
function checkPlaceholders(env: z.infer<typeof envSchema>, ctx: z.RefinementCtx): void {
  if (env.NODE_ENV !== "production") return;

  for (const [key, placeholder] of Object.entries(PLACEHOLDERS)) {
    const value = env[key as keyof typeof env];
    if (typeof value !== "string") continue;

    if (value.trim() === placeholder) {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message:
          "is still the example value from .env.example. Set a real one before starting in production.",
      });
    }
  }
}

/**
 * The schema and both cross-field rules, as one check.
 *
 * Exported so the rules can be asked questions without starting a server:
 * this module reads `process.env` once, at import, and exits the process if
 * it does not like what it finds, which is right for a server and impossible
 * to test. `tests/env.placeholders.test.ts` puts an environment in here
 * instead.
 */
/**
 * The card provider's three values, checked together.
 *
 * Three separate rules, each of which exists because the failure it prevents
 * is quiet:
 *
 * 1. **All three or none.** A secret key with no webhook secret is a server
 *    that can take money and cannot be told it was taken: the student pays,
 *    XPay's delivery is refused for a bad signature, and the course never
 *    opens. A webhook secret with no key is a dead endpoint. Neither looks
 *    broken from the outside, which is exactly why neither may start.
 *
 * 2. **The key's world must match the server's.** A `sk_test_` key in
 *    production is a shop that takes no money and opens the course anyway; a
 *    `sk_live_` key in development is a laptop that charges real cards from
 *    a test suite. Both have happened to people; both stop the server here,
 *    naming which way round it is.
 *
 * 3. **A public address XPay can reach.** The return URL is written into the
 *    session, so `localhost` in production means every paying student is
 *    sent to a machine that is not the server.
 *
 * The values themselves are never put in the message — only which variable
 * and which prefix, which is all anybody needs to fix it.
 */
function checkCardProvider(env: z.infer<typeof envSchema>, ctx: z.RefinementCtx): void {
  const given = [
    env.XPAY_SECRET_KEY === undefined ? null : "XPAY_SECRET_KEY",
    env.XPAY_WEBHOOK_SECRET === undefined ? null : "XPAY_WEBHOOK_SECRET",
    env.PUBLIC_SITE_URL === undefined ? null : "PUBLIC_SITE_URL",
  ].filter((name): name is string => name !== null);

  // None at all is the ordinary case: card payment is off, InstaPay carries
  // the site, and nothing anywhere draws a card button.
  if (given.length === 0) return;

  if (given.length < 3) {
    for (const key of ["XPAY_SECRET_KEY", "XPAY_WEBHOOK_SECRET", "PUBLIC_SITE_URL"] as const) {
      if (env[key] !== undefined) continue;
      ctx.addIssue({
        code: "custom",
        path: [key],
        message:
          `is needed once any of XPAY_SECRET_KEY, XPAY_WEBHOOK_SECRET or ` +
          `PUBLIC_SITE_URL is set. Set all three to take cards, or none to ` +
          `turn card payment off and take InstaPay only.`,
      });
    }
    return;
  }

  const live = env.XPAY_SECRET_KEY?.startsWith("sk_live_") === true;

  if (env.NODE_ENV === "production" && !live) {
    ctx.addIssue({
      code: "custom",
      path: ["XPAY_SECRET_KEY"],
      message:
        'is a test key ("sk_test_") and this is production. A test key takes ' +
        "no money, so the course would open for everyone without anybody " +
        'paying. Use the "sk_live_" key, with the live endpoint\'s webhook secret.',
    });
  }

  if (env.NODE_ENV !== "production" && live) {
    ctx.addIssue({
      code: "custom",
      path: ["XPAY_SECRET_KEY"],
      message:
        'is a live key ("sk_live_") and this is not production. A live key ' +
        "charges real cards, from the test suite included. Use the " +
        '"sk_test_" key here.',
    });
  }

  if (env.NODE_ENV === "production" && env.PUBLIC_SITE_URL !== undefined) {
    const host = new URL(env.PUBLIC_SITE_URL).hostname;
    const local = host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost");
    if (local || !env.PUBLIC_SITE_URL.startsWith("https://")) {
      ctx.addIssue({
        code: "custom",
        path: ["PUBLIC_SITE_URL"],
        message:
          "must be the site's public https address in production: XPay writes " +
          "it into the session and sends the student back to it, so a local " +
          "address sends every paying student to a machine that is not this one.",
      });
    }
  }
}

export const environmentSchema = envSchema
  .superRefine(checkSmtp)
  .superRefine(checkPlaceholders)
  .superRefine(checkCardProvider);

const parsed = environmentSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n");
  console.error(`Invalid environment. Check server/.env against .env.example:\n${issues}`);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;

/** True when email is printed to the log instead of sent. See the mailer. */
export const MAIL_TO_CONSOLE: boolean = printsMailInstead(env);
