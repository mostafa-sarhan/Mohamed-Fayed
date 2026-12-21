import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url(),
  CLIENT_ORIGIN: z.url().default("http://localhost:5173"),
  // The one account the seed promotes to OWNER. Trimmed and lowercased before
  // it is checked, because every email in the database is stored lowercase.
  OWNER_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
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
