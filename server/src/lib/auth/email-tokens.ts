import { createHash, randomBytes } from "node:crypto";
import { EmailTokenPurpose, type Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";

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

/**
 * Also short, and for a sharper version of the same reason: this link is the
 * only way to become the owner, and it is printed on a terminal rather than
 * sent anywhere. Half an hour is as long as a setup link should outlive the
 * person who asked for it.
 */
export const ADMIN_SETUP_TTL_MS = 30 * 60 * 1000;

const TTL_MS: Record<EmailTokenPurpose, number> = {
  [EmailTokenPurpose.VERIFY_EMAIL]: VERIFY_EMAIL_TTL_MS,
  [EmailTokenPurpose.RESET_PASSWORD]: RESET_PASSWORD_TTL_MS,
  [EmailTokenPurpose.ADMIN_SETUP]: ADMIN_SETUP_TTL_MS,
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
  return prisma.$transaction((tx) => mint(tx, userId, purpose));
}

/**
 * The same, for a letter that goes to an address: null if it is not the
 * account's address any more.
 *
 * Letters are written after the response, and an unconfirmed address can be
 * corrected in between. A link minted after that correction and posted to the
 * old inbox would confirm the new address for whoever reads the old one. The
 * row lock makes the two take turns: either this runs first and the
 * correction kills the link, or it runs second and there is no link.
 */
export async function issueEmailTokenTo(
  user: { id: string; email: string },
  purpose: EmailTokenPurpose,
): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ email: string }[]>`
      SELECT email::text AS email FROM "User" WHERE id = ${user.id} FOR SHARE
    `;
    if (row?.email !== user.email) return null;
    return mint(tx, user.id, purpose);
  });
}

async function mint(
  tx: Prisma.TransactionClient,
  userId: string,
  purpose: EmailTokenPurpose,
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();

  await tx.emailToken.updateMany({
    where: { userId, purpose, usedAt: null },
    data: { usedAt: now },
  });

  await tx.emailToken.create({
    data: {
      userId,
      purpose,
      tokenHash: hashEmailToken(token),
      expiresAt: new Date(now.getTime() + TTL_MS[purpose]),
    },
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

/** A live token: its row id, so it can be spent later, and whose it is. */
export type UsableToken = {
  id: string;
  userId: string;
};

/**
 * Checks a token without spending it.
 *
 * Admin setup is several requests under one link — check, password, show a QR
 * code, confirm a code — and the link has to survive all of them. So the
 * checks are separated from the spending: this is the check, and
 * `spendEmailToken` at the end of the last step is the spending.
 *
 * Every refusal is the same `tokenInvalid()` as a single-use link, so the
 * split changes nothing a caller can observe.
 */
export async function findUsableEmailToken(
  token: string,
  purpose: EmailTokenPurpose,
): Promise<UsableToken> {
  const row = await prisma.emailToken.findUnique({
    where: { tokenHash: hashEmailToken(token) },
  });

  if (!row || row.purpose !== purpose || row.usedAt !== null) throw tokenInvalid();
  if (row.expiresAt.getTime() <= Date.now()) throw tokenInvalid();

  return { id: row.id, userId: row.userId };
}

/**
 * Spends a token that `findUsableEmailToken` has already approved.
 *
 * Still a compare-and-swap on `usedAt: null`, because the gap between the
 * check and this call is exactly where a second request would slip in.
 */
export async function spendEmailToken(tx: Prisma.TransactionClient, id: string): Promise<void> {
  const spent = await tx.emailToken.updateMany({
    where: { id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (spent.count === 0) throw tokenInvalid();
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
