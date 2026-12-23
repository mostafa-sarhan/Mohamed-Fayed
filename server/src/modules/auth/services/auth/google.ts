/**
 * Signing in with Google.
 */
import { Prisma, Role, type User, UserStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import {
  type GoogleIdentity,
  googleTokenInvalid,
  verifyGoogleCredential,
} from "../../../../lib/auth/google.js";
import { AppError } from "../../../../utils/app-error.js";
import { startSession } from "./sessions.js";
import type { AuthContext, AuthResult } from "./sessions.js";
import type { GoogleInput } from "../../schemas/auth.schema.js";

/* -- signing in with Google ---------------------------------------------- */

/** What resolving a Google identity did, so the right audit rows follow. */
type GoogleResolution = {
  user: User;
  outcome: "signed_in" | "linked" | "created";
  /**
   * True when an unproven password account was taken over: see
   * resolveGoogleAccount for why that is the right word for it.
   */
  tookOver: boolean;
};

/** Any Prisma client, so one function works inside a transaction and outside. */
type Db = Prisma.TransactionClient;

/**
 * The checks that are nothing to do with Google.
 *
 * Both answers are the ones the email routes give, and both happen only after
 * the token has been verified — so neither can be used to ask whether an
 * address belongs to the owner or to a suspended account.
 */
function guardGoogleUser(user: User): void {
  // The owner signs in through the admin route with two-factor. Answering
  // exactly as an unusable token does means trying the owner's Google account
  // here reveals nothing about it.
  if (user.role === Role.OWNER) throw googleTokenInvalid();

  if (user.status === UserStatus.SUSPENDED) {
    throw new AppError(403, "ACCOUNT_SUSPENDED", "This account has been suspended.");
  }
}

/** Google's name for them, or the part of the address before the @. */
function googleDisplayName(identity: GoogleIdentity, email: string): string {
  const fromGoogle = identity.name?.trim() ?? "";
  const localPart = email.split("@")[0] ?? "";
  const chosen = fromGoogle || localPart || "Student";
  return chosen.slice(0, 80);
}

/**
 * Finds, links, or creates the account behind a verified Google identity.
 *
 * Runs in one transaction because the link step writes to two tables and a
 * half-done link is worse than none: an account carrying googleSub but still
 * holding a password nobody proved, or sessions revoked for a link that never
 * landed.
 */
async function resolveGoogleAccount(db: Db, identity: GoogleIdentity): Promise<GoogleResolution> {
  const byGoogle = await db.user.findUnique({ where: { googleSub: identity.sub } });
  if (byGoogle) {
    guardGoogleUser(byGoogle);
    return { user: byGoogle, outcome: "signed_in", tookOver: false };
  }

  const email = identity.email.trim().toLowerCase();
  const byEmail = await db.user.findUnique({ where: { email } });

  if (byEmail) {
    guardGoogleUser(byEmail);

    /**
     * An account with a password on an address nobody ever proved they own.
     *
     * The honest reading is that someone signed up with a stranger's email and
     * has been waiting for them to arrive — at which point the squatter's
     * password would still open the account that now belongs to the real
     * owner. Google has just proven who the address belongs to, so the
     * unproven password goes, and anything it opened is closed.
     */
    const tookOver = byEmail.emailVerifiedAt === null && byEmail.passwordHash !== null;

    if (tookOver) {
      await db.session.updateMany({
        where: { userId: byEmail.id, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: "google_takeover" },
      });
    }

    const user = await db.user.update({
      where: { id: byEmail.id },
      data: {
        googleSub: identity.sub,
        emailVerifiedAt: new Date(),
        ...(tookOver ? { passwordHash: null } : {}),
        // Never over an avatar they chose; only into an empty slot.
        ...(byEmail.avatarUrl === null && identity.picture !== null
          ? { avatarUrl: identity.picture }
          : {}),
      },
    });

    return { user, outcome: "linked", tookOver };
  }

  // A new account, and the only branch sign-ups being closed applies to:
  // someone who already has an account is signing in, not signing up.
  const settings = await db.siteSettings.findUnique({ where: { id: "site" } });
  if (!(settings?.isRegistrationOpen ?? true)) {
    throw new AppError(403, "REGISTRATION_CLOSED", "Sign-ups are closed at the moment.");
  }

  const user = await db.user.create({
    data: {
      email,
      name: googleDisplayName(identity, email),
      avatarUrl: identity.picture,
      googleSub: identity.sub,
      emailVerifiedAt: new Date(),
      // Not from the request, now or ever.
      role: Role.STUDENT,
      status: UserStatus.ACTIVE,
    },
  });

  return { user, outcome: "created", tookOver: false };
}

/**
 * Resolves the account, retrying once if a concurrent request got there first.
 *
 * Two requests for an account that does not exist yet — a double-clicked
 * button — both reach the create and one loses on the unique constraint. The
 * second attempt finds the row the winner wrote. Answering 409 here would be
 * wrong: it is the same person, and they did nothing wrong.
 */
async function resolveWithRetry(identity: GoogleIdentity): Promise<GoogleResolution> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await prisma.$transaction((tx) => resolveGoogleAccount(tx, identity));
    } catch (error) {
      const raced = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      if (!raced || attempt === 1) throw error;
    }
  }

  // Unreachable: the loop either returns or throws.
  throw googleTokenInvalid();
}

/**
 * Signs in with a Google ID token.
 *
 * Verification comes first and on its own: nothing about any account is read,
 * let alone written, until Google's signature says who this is.
 */
export async function signInWithGoogle(
  input: GoogleInput,
  context: AuthContext,
): Promise<AuthResult> {
  const identity = await verifyGoogleCredential(input.credential);

  const { user, outcome, tookOver } = await resolveWithRetry(identity);

  const result = await startSession(user, context.device, context);

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  // After the commit, so nothing is recorded that was rolled back.
  const target = { targetType: "User", targetId: user.id } as const;

  if (tookOver) {
    await writeAuditLog({
      action: "auth.google_takeover",
      actorId: user.id,
      ...target,
      meta: { email: user.email, reason: "unverified_password_account" },
      origin: context.origin,
    });
  }

  if (outcome === "linked") {
    await writeAuditLog({
      action: "auth.google_link",
      actorId: user.id,
      ...target,
      meta: { email: user.email },
      origin: context.origin,
    });
  }

  if (outcome === "created") {
    await writeAuditLog({
      action: "auth.register",
      actorId: user.id,
      ...target,
      meta: { email: user.email, method: "google", deviceLabel: context.device.label },
      origin: context.origin,
    });
  }

  await writeAuditLog({
    action: "auth.google_login",
    actorId: user.id,
    ...target,
    meta: { email: user.email, deviceLabel: context.device.label },
    origin: context.origin,
  });

  return result;
}
