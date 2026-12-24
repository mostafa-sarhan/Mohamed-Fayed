import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "node:crypto";
import { createHmac } from "node:crypto";
import { env } from "../config/env.js";

/**
 * Encrypting the one secret that cannot be hashed.
 *
 * Everything else this server keeps about an identity is a one-way hash:
 * passwords, refresh tokens, email links, recovery codes. A TOTP secret is
 * different in kind — the server has to reproduce codes from it, so it has to
 * be able to read it back. That makes it the one value where a database dump
 * is enough to impersonate the owner's phone, and the reason it is encrypted
 * rather than merely stored carefully.
 *
 * AES-256-GCM, because the secret needs to come back *and* be recognisably
 * untampered-with: GCM authenticates the ciphertext, so a row edited in the
 * database fails to open rather than decrypting to a secret of somebody
 * else's choosing.
 */

/**
 * `v1` so the format can change later without guessing at old rows.
 *
 * It is also what says *which key* a row was sealed with, which is why
 * `sealUnder` takes it rather than writing it in. A lesson video's key is
 * sealed with VIDEO_ENC_KEY and marked `vk1`; this one means TOTP_ENC_KEY.
 * See lib/video-key.ts.
 */
const VERSION = "v1";

/** 96 bits, the size GCM is specified for and fastest with. */
const IV_BYTES = 12;

function key(): Buffer {
  return Buffer.from(env.TOTP_ENC_KEY, "base64");
}

/**
 * Encrypts a secret for storage.
 *
 * A fresh random IV every time, which is what stops two enrolments of the same
 * secret producing the same ciphertext — and, far more important with GCM,
 * what stops a repeated IV destroying the authentication entirely.
 */
export function seal(plaintext: string): string {
  return sealUnder(key(), VERSION, plaintext);
}

/**
 * The same envelope, under a key and a marker the caller names.
 *
 * Two kinds of secret are kept here now, under two keys, and the marker in
 * front is what tells a stored row which one opened it — so a value sealed
 * with one key is refused by the other rather than failing obscurely on the
 * authentication tag.
 */
export function sealUnder(keyBytes: Buffer, version: string, plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", keyBytes, iv);

  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [version, iv.toString("base64"), tag.toString("base64"), ciphertext.toString("base64")].join(
    ".",
  );
}

/** Thrown when a stored secret cannot be read back. */
export class SealedValueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SealedValueError";
  }
}

/**
 * Reads a secret back.
 *
 * Throws rather than returning null for anything wrong — a bad version, a
 * missing part, a failed tag, the wrong key. None of those is a situation to
 * carry on from: either the key is not the one this row was written with, or
 * the row has been edited, and both mean the second factor cannot be trusted.
 */
export function open(sealed: string): string {
  return openUnder(key(), VERSION, sealed);
}

/** `open`, under the key and marker the caller names. See `sealUnder`. */
export function openUnder(keyBytes: Buffer, version: string, sealed: string): string {
  const parts = sealed.split(".");
  if (parts.length !== 4 || parts[0] !== version) {
    throw new SealedValueError("Stored secret is not in the expected format.");
  }

  const [, ivPart, tagPart, ciphertextPart] = parts as [string, string, string, string];

  try {
    const decipher = createDecipheriv("aes-256-gcm", keyBytes, Buffer.from(ivPart, "base64"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextPart, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    // Deliberately not the underlying message: it differs between a bad tag
    // and a malformed buffer, and neither is anything a caller should branch
    // on.
    throw new SealedValueError("Stored secret could not be decrypted.");
  }
}

/**
 * A keyed hash, for values short enough that an unkeyed one would not survive
 * a database leak.
 *
 * A recovery code is eight characters from a 31-letter alphabet — about forty
 * bits. Plain SHA-256 of forty bits is not a one-way function in any useful
 * sense: a leaked table is a few seconds of brute force on a laptop. Keying
 * the hash with a secret the database does not contain puts an attacker who
 * has only the rows back to guessing codes against a live server, where the
 * rate limits are.
 *
 * (Refresh tokens and email links are 32 random bytes, so plain SHA-256 is
 * right for those and this is not needed there.)
 */
export function keyedHash(value: string): string {
  return createHmac("sha256", key()).update(value).digest("hex");
}

/** Compares two hex digests without leaking where they first differ. */
export function hashesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  // timingSafeEqual throws on a length mismatch, which is itself a difference
  // — but a length difference is not secret here: every digest is 32 bytes.
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}
