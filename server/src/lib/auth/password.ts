import argon2 from "argon2";

/**
 * argon2id, with the parameters OWASP's password storage cheat sheet gives as
 * its second option: 19 MiB of memory, two passes, one lane.
 *
 * - **argon2id** rather than argon2i or argon2d: it is the hybrid, and the only
 *   variant resistant to both side-channel and GPU-cracking attacks.
 * - **19 MiB** is what makes a GPU or ASIC farm expensive: memory is the one
 *   resource an attacker cannot buy cheaply in parallel.
 * - **two passes** keeps a single hash around 50 ms on a normal server, which
 *   a login can afford and a cracker cannot.
 *
 * The salt is random per hash and the parameters are stored inside the digest
 * string, so these can be raised later without invalidating existing hashes.
 */
const HASH_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(plainPassword: string): Promise<string> {
  return argon2.hash(plainPassword, HASH_OPTIONS);
}

/** False rather than throwing when the stored digest is malformed. */
export async function verifyPassword(digest: string, plainPassword: string): Promise<boolean> {
  try {
    return await argon2.verify(digest, plainPassword);
  } catch {
    return false;
  }
}

let dummyDigest: Promise<string> | undefined;

/**
 * A hash of a value nobody knows, verified against when there is no real hash
 * to check — an unknown email, or an account that has only ever used Google.
 * Without it, those answer in a millisecond while a real account takes fifty,
 * and that gap alone tells an attacker which emails are registered.
 *
 * Computed once and reused; the point is to spend the same time, not to be
 * unpredictable.
 */
export async function verifyAgainstDummyHash(plainPassword: string): Promise<void> {
  dummyDigest ??= argon2.hash("not-a-real-password-placeholder", HASH_OPTIONS);
  await verifyPassword(await dummyDigest, plainPassword);
}
