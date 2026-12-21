import "dotenv/config";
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
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n");
  console.error(`Invalid environment. Check server/.env against .env.example:\n${issues}`);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
