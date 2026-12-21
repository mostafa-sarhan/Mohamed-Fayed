import { createHash, randomBytes } from "node:crypto";
import { EmailTokenPurpose, type Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { AppError } from "../utils/app-error.js";

/**
 * The one-time links that go out by email.
 *
 * Same shape as a refresh token and for the same reasons: 32 bytes from the
 * CSPRNG, opaque, and only its SHA-256 hash is stored. A leaked database
 * therefore holds nothing anyone can click. Plain SHA-256 rather than argon2
 * because the input is already 32 random bytes — there is no dictionary for a
 * slow hash to slow anybody down in.
 */

/**
 * Long enough that an email read the next morning still works, which is the
 * common case — people sign up and go back to what they were doing.
 */
export const VERIFY_EMAIL_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Short, because this one is a key to the account. Thirty minutes covers
 * "check your inbox and come back"; anything longer is a link sitting in a
 * mailbox that may itself be compromised.
 */
export const RESET_PASSWORD_TTL_MS = 30 * 60 * 1000;

const TTL_MS: Record<EmailTokenPurpose, number> = {
  [EmailTokenPurpose.VERIFY_EMAIL]: VERIFY_EMAIL_TTL_MS,
  [EmailTokenPurpose.RESET_PASSWORD]: RESET_PASSWORD_TTL_MS,
};

export function hashEmailToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * One answer for a token that is forged, already used, expired, or for another
 * purpose.
 *
 * Telling them apart would be telling a stranger which: "already used" says an
 * account exists and someone got the mail, "expired" says when it was sent.
 * Both are answers to questions this endpoint is not here to answer, and
 * neither helps the person who simply needs a fresh link.
 */
export function tokenInvalid(): AppError {
  return new AppError(400, "TOKEN_INVALID", "This link is no longer valid. Ask for a new one.");
}

/**
 * Mints a token and invalidates the account's older unused ones.
 *
 * Pressing "resend" twice and then clicking the first link should not work:
 * the whole point of asking again is that the first one went astray. Marking
 * the old ones used is the same mechanism as spending one, so there is one
 * rule for "no longer valid" rather than two.
 *
 * Both writes are in one transaction, or a crash between them leaves either
 * two live tokens or none.
 */
export async function issueEmailToken(
  userId: string,
  purpose: EmailTokenPurpose,
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashEmailToken(token);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.emailToken.updateMany({
      where: { userId, purpose, usedAt: null },
      data: { usedAt: now },
    });

    await tx.emailToken.create({
      data: {
        userId,
        purpose,
        tokenHash,
        expiresAt: new Date(now.getTime() + TTL_MS[purpose]),
      },
    });
  });

  // The only time the plain token exists outside the message. It is never
  // stored, logged or audited.
  return token;
}

/** The user a spent token belonged to. */
export type ConsumedToken = {
  userId: string;
};

/**
 * Spends a token, or refuses.
 *
 * The lookup is by hash, so the plain token is never compared against anything
 * and never has to be: the hash is unique, and finding the row *is* the check
 * that the token is real.
 *
 * Marking it used is a compare-and-swap with `usedAt: null` in the `WHERE`
 * clause, so two requests arriving with the same token cannot both succeed —
 * a double-clicked link resets one password, not two.
 */
export async function consumeEmailToken(
  token: string,
  purpose: EmailTokenPurpose,
): Promise<ConsumedToken> {
  const row = await prisma.emailToken.findUnique({
    where: { tokenHash: hashEmailToken(token) },
  });

  // A token for another purpose is as wrong as a forged one: a verification
  // link must not be usable to set a password.
  if (!row || row.purpose !== purpose || row.usedAt !== null) throw tokenInvalid();
  if (row.expiresAt.getTime() <= Date.now()) throw tokenInvalid();

  const spent = await prisma.emailToken.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (spent.count === 0) throw tokenInvalid();

  return { userId: row.userId };
}

/** Clears an account's unused tokens of one purpose, without issuing one. */
export async function revokeEmailTokens(
  tx: Prisma.TransactionClient,
  userId: string,
  purpose: EmailTokenPurpose,
): Promise<void> {
  await tx.emailToken.updateMany({
    where: { userId, purpose, usedAt: null },
    data: { usedAt: new Date() },
  });
}
