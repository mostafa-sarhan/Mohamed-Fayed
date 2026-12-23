import { randomInt } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { hashesMatch, keyedHash } from "../secret-box.js";

/**
 * The ten codes that get the owner back in when the phone is gone.
 *
 * They are the fallback for the second factor, so they are the second factor,
 * and they are stored and checked with the same care: hashed, single-use,
 * compared without leaking anything by timing.
 */

/** As the brief asks, and the number every service has settled on. */
export const RECOVERY_CODE_COUNT = 10;

/**
 * Lower-case letters and digits with the look-alikes taken out: no 0/o, no
 * 1/l/i. Someone reading a code off paper at a bad moment should not have to
 * guess, and `0` versus `o` is exactly the guess they would get wrong.
 */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** `xxxx-xxxx`, the shape the brief specifies. */
const GROUPS = 2;
const GROUP_LENGTH = 4;

/** Matches a recovery code, so a code field can tell one from six digits. */
export const RECOVERY_CODE_PATTERN = /^[a-z0-9]{4}-[a-z0-9]{4}$/;

function randomGroup(): string {
  let group = "";
  for (let index = 0; index < GROUP_LENGTH; index += 1) {
    // randomInt, not Math.random: these are credentials.
    group += ALPHABET[randomInt(ALPHABET.length)];
  }
  return group;
}

function makeCode(): string {
  return Array.from({ length: GROUPS }, randomGroup).join("-");
}

/** Tidies what the owner typed: spaces stripped, case ignored. */
export function normaliseRecoveryCode(input: string): string {
  return input.trim().toLowerCase().replaceAll(/\s+/g, "");
}

/**
 * Hashes a code.
 *
 * Keyed, not plain: see `keyedHash`. Eight characters of a 31-letter alphabet
 * is around forty bits, which a plain digest would not protect for long if the
 * table leaked.
 */
export function hashRecoveryCode(code: string): string {
  return keyedHash(normaliseRecoveryCode(code));
}

/**
 * Replaces the account's codes with ten new ones, and returns them.
 *
 * Replacing is the point: a new set has to make the old set useless, or
 * "regenerate because I think the old list was seen" would not do anything.
 * Deleting rather than marking used, because an unused code that no longer
 * works is not a used one, and the owner's "codes left" count should not drift.
 */
export async function replaceRecoveryCodes(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, makeCode);

  await tx.recoveryCode.deleteMany({ where: { userId } });
  await tx.recoveryCode.createMany({
    data: codes.map((code) => ({ userId, codeHash: hashRecoveryCode(code) })),
  });

  // The only time the plain codes exist. The caller shows them once.
  return codes;
}

/** How many of the account's codes are still unused. */
export function countRecoveryCodesLeft(userId: string): Promise<number> {
  return prisma.recoveryCode.count({ where: { userId, usedAt: null } });
}

/**
 * Spends a recovery code, or reports that it is not one.
 *
 * The account's unused codes are fetched and compared one by one in constant
 * time. A lookup by hash would be a line shorter and would also work; this way
 * the comparison is visibly timing-safe, and ten rows is nothing.
 *
 * Marking it used is a compare-and-swap, so the same code sent twice at once
 * is spent once.
 */
export async function spendRecoveryCode(userId: string, input: string): Promise<boolean> {
  const candidate = hashRecoveryCode(input);
  const rows = await prisma.recoveryCode.findMany({
    where: { userId, usedAt: null },
    select: { id: true, codeHash: true },
  });

  // Every row is compared even after a match, so the time taken says nothing
  // about which code it was.
  let matchedId: string | null = null;
  for (const row of rows) {
    if (hashesMatch(row.codeHash, candidate)) matchedId = row.id;
  }
  if (!matchedId) return false;

  const spent = await prisma.recoveryCode.updateMany({
    where: { id: matchedId, usedAt: null },
    data: { usedAt: new Date() },
  });
  return spent.count > 0;
}
