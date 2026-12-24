import { z } from "zod";

/**
 * Trimmed and lowercased before it is checked, because every email in the
 * database is stored lowercase and " Me@Example.com " and "me@example.com"
 * have to be the same account.
 */
const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address."));

/**
 * The floor is the only rule: length beats composition rules, which mostly
 * teach people to write "Password1!". The ceiling is there because argon2
 * hashes whatever it is given and a megabyte-long password is a free way to
 * burn server memory.
 */
const newPassword = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(128, "Use at most 128 characters.");

/**
 * Login does not apply the policy. A password that is too short is simply
 * wrong, and answering 422 instead of 401 would confirm the rule to an
 * attacker and leak whether an old account predates it.
 */
const existingPassword = z.string().min(1).max(128);

/**
 * `strictObject` rejects any key the schema does not name. That is what makes
 * "role": "OWNER" in a register body an error rather than something to
 * silently drop — a client sending it is either confused or trying something,
 * and both are worth an honest answer.
 */
/**
 * An email and a password, and nothing else.
 *
 * A name used to be asked for here. It is not asked for now, because nothing
 * the site shows a student ever prints it — the account is an icon and an
 * address, everywhere — and a required field in front of the thing somebody
 * came for is a field that only loses people. An account that arrives through
 * Google brings a name with it and keeps it.
 *
 * `strictObject` still refuses any key it does not name, so a client that
 * kept sending `name` is told so rather than having it silently dropped.
 */
export const registerSchema = z.strictObject({
  email,
  password: newPassword,
});

export const loginSchema = z.strictObject({
  email,
  password: existingPassword,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

/**
 * The ID token the Google button hands back.
 *
 * Only a length check here: it is a JWT, and every claim inside it is checked
 * against Google's signing keys rather than by this schema. A real one is one
 * or two kilobytes; the ceiling keeps a megabyte of nonsense from reaching the
 * verifier at all.
 */
export const googleSchema = z.strictObject({
  credential: z.string().min(1, "A Google credential is required.").max(4096),
});

export type GoogleInput = z.infer<typeof googleSchema>;
