import { Prisma, Role, type Session, SessionKind, type User, UserStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { type RequestOrigin, writeAuditLog } from "../../lib/audit.js";
import {
  activeSessions,
  DEVICE_LIMIT,
  DeviceLimitError,
  recordDeviceAttempt,
  toDeviceSummary,
} from "../../lib/devices.js";
import type { Device } from "../../lib/device.js";
import { hashPassword, verifyAgainstDummyHash, verifyPassword } from "../../lib/password.js";
import {
  createRefreshToken,
  hashRefreshToken,
  REFRESH_TOKEN_TTL_MS,
  signAccessToken,
} from "../../lib/tokens.js";
import {
  type GoogleIdentity,
  googleTokenInvalid,
  verifyGoogleCredential,
} from "../../lib/google.js";
import { AppError } from "../../utils/app-error.js";
import type { GoogleInput, LoginInput, RegisterInput } from "./auth.schema.js";
import { sendVerificationEmail } from "./email.service.js";

/** What every authenticated endpoint returns about the signed-in person. */
export type PublicUser = {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: Role;
  emailVerified: boolean;
};

export type AuthResult = {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
};

/**
 * Like AuthResult, but the refresh token is optional: a concurrent refresh
 * deliberately does not issue one, because the browser already holds the
 * current token from the request that won the race.
 */
export type RefreshResult = {
  user: PublicUser;
  accessToken: string;
  refreshToken?: string | undefined;
};

/**
 * How long a just-retired refresh token keeps working.
 *
 * Rotation plus strict replay detection logs real people out: two tabs that
 * refresh in the same moment both send the same cookie, one wins, and the
 * loser arrives holding a token that was retired microseconds earlier. The
 * same happens when a flaky network makes a client retry. Treating that as an
 * attack would end a session that nothing was wrong with.
 *
 * Thirty seconds is long enough to cover a racing tab or a retry over a slow
 * connection, and short enough that a stolen token is useless by the time
 * anyone could act on it.
 */
export const CONCURRENT_REFRESH_GRACE_MS = 30 * 1000;

/** Everything a sign-in needs to know about where the request came from. */
export type AuthContext = {
  device: Device;
  origin: RequestOrigin;
};

function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
  };
}

/**
 * One message for every way a sign-in can fail. Separate answers for "no such
 * email" and "wrong password" would turn this endpoint into a way to find out
 * who has an account.
 */
function invalidCredentials(): AppError {
  return new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
}

/** Shared by every refresh failure, and by the controller when no cookie came. */
export function sessionEnded(): AppError {
  return new AppError(401, "UNAUTHENTICATED", "Your session has ended. Please sign in again.");
}

/**
 * Takes a row lock on the user for the rest of the transaction.
 *
 * Counting sessions and then creating one is a read followed by a write, and
 * at READ COMMITTED two sign-ins can both read "one slot free" before either
 * writes — leaving three devices signed in on a two-device account. Every
 * sign-in for one user queues behind this lock, so the count the second one
 * reads already includes the first one's session.
 */
async function lockUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
}

/** Writes the session row and mints the pair of tokens that point at it. */
export async function createSessionRow(
  tx: Prisma.TransactionClient,
  user: User,
  device: Device,
): Promise<AuthResult> {
  const refresh = createRefreshToken();

  const session = await tx.session.create({
    data: {
      userId: user.id,
      deviceId: device.id,
      deviceLabel: device.label,
      refreshTokenHash: refresh.hash,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    },
  });

  return {
    user: toPublicUser(user),
    accessToken: await signAccessToken({ sub: user.id, sid: session.id }),
    refreshToken: refresh.token,
  };
}

/**
 * The other devices this account is signed in on right now.
 *
 * "Other" is the whole trick: a browser signing in again is the same device,
 * not a third one, so it never counts against itself.
 */
export async function otherActiveSessions(
  tx: Prisma.TransactionClient,
  userId: string,
  deviceId: string,
) {
  return tx.session.findMany({
    where: { ...activeSessions(userId), deviceId: { not: deviceId } },
    orderBy: { lastSeenAt: "desc" },
  });
}

/**
 * Mints a session, refusing when the account is already on two other devices.
 *
 * The owner is exempt: the limit exists to stop a bought course being shared,
 * and locking the owner out of their own admin on a third machine would serve
 * nobody.
 */
export async function startSession(
  user: User,
  device: Device,
  context: AuthContext,
): Promise<AuthResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      await lockUser(tx, user.id);

      if (user.role !== Role.OWNER) {
        const others = await otherActiveSessions(tx, user.id, device.id);
        // Checked before anything is written, so a refusal leaves the account
        // exactly as it was — including any session this device already had.
        if (others.length >= DEVICE_LIMIT) {
          throw new DeviceLimitError(user.id, others.slice(0, DEVICE_LIMIT).map(toDeviceSummary));
        }
      }

      // This browser signing in again takes its own slot back rather than a
      // second one.
      await tx.session.updateMany({
        where: { ...activeSessions(user.id), deviceId: device.id },
        data: { revokedAt: new Date(), revokeReason: "replaced" },
      });

      return createSessionRow(tx, user, device);
    });
  } catch (error) {
    // After the rollback, so the record of the refusal survives it.
    if (error instanceof DeviceLimitError) {
      await recordDeviceAttempt({
        userId: user.id,
        device,
        origin: context.origin,
        outcome: "REFUSED",
      });
      await writeAuditLog({
        action: "auth.device_limit",
        actorId: user.id,
        targetType: "User",
        targetId: user.id,
        meta: { deviceLabel: device.label, deviceCount: error.devices.length },
        origin: context.origin,
      });
    }
    throw error;
  }
}

/** True unless the owner has closed sign-ups. A missing row means the defaults. */
async function registrationIsOpen(): Promise<boolean> {
  const settings = await prisma.siteSettings.findUnique({ where: { id: "site" } });
  return settings?.isRegistrationOpen ?? true;
}

export async function register(input: RegisterInput, context: AuthContext): Promise<AuthResult> {
  if (!(await registrationIsOpen())) {
    throw new AppError(403, "REGISTRATION_CLOSED", "Sign-ups are closed at the moment.");
  }

  const passwordHash = await hashPassword(input.password);

  let user: User;
  try {
    user = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        // Not from the request, now or ever. The only OWNER is the one the
        // seed makes.
        role: Role.STUDENT,
        status: UserStatus.ACTIVE,
      },
    });
  } catch (error) {
    // Two requests can pass the same uniqueness check at the same time, so the
    // constraint is the real guard and this is the race landing.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists.");
    }
    throw error;
  }

  const result = await startSession(user, context.device, context);

  await writeAuditLog({
    action: "auth.register",
    actorId: user.id,
    targetType: "User",
    targetId: user.id,
    meta: { email: user.email, deviceLabel: context.device.label },
    origin: context.origin,
  });

  // After the answer is settled and never waited for: the account exists and
  // the session is live whatever the mail server does next. Only this path
  // sends one — an account created through Google arrives with the address
  // already proven, so there is nothing to confirm.
  sendVerificationEmail(user);

  return result;
}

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

export async function login(input: LoginInput, context: AuthContext): Promise<AuthResult> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  const failed = async (reason: string): Promise<never> => {
    await writeAuditLog({
      action: "auth.login_failed",
      // Never the password, and never whether the email matched anything
      // beyond this row's own actorId.
      actorId: user?.id,
      targetType: "User",
      targetId: user?.id,
      meta: { email: input.email, reason },
      origin: context.origin,
    });
    throw invalidCredentials();
  };

  // No account, or one that has only ever used Google: still spend the time a
  // real verify would, so the response time says nothing.
  if (!user || !user.passwordHash) {
    await verifyAgainstDummyHash(input.password);
    return failed(user ? "no_password" : "unknown_email");
  }

  if (!(await verifyPassword(user.passwordHash, input.password))) {
    return failed("wrong_password");
  }

  // Only now that the password is proven. The owner signs in at
  // /api/admin/auth with a code from their authenticator app, and never here.
  // This answers exactly as it would for a wrong password, so the owner's
  // email cannot be found by trying it on the student form.
  if (user.role === Role.OWNER) {
    return failed("owner_must_use_admin_login");
  }

  if (user.status === UserStatus.SUSPENDED) {
    await writeAuditLog({
      action: "auth.login_failed",
      actorId: user.id,
      targetType: "User",
      targetId: user.id,
      meta: { email: user.email, reason: "suspended" },
      origin: context.origin,
    });
    throw new AppError(403, "ACCOUNT_SUSPENDED", "This account has been suspended.");
  }

  const result = await startSession(user, context.device, context);

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  await writeAuditLog({
    action: "auth.login",
    actorId: user.id,
    targetType: "Session",
    meta: { deviceLabel: context.device.label },
    origin: context.origin,
  });

  return result;
}

function sessionIsUsable(session: Session): boolean {
  return session.revokedAt === null && session.expiresAt.getTime() > Date.now();
}

/**
 * Swaps a refresh token for a fresh pair, keeping the same session row.
 *
 * Rotation means a stolen token is only good until the real browser refreshes
 * — and the replay check below is what notices that it happened.
 */
/**
 * The user behind a session, if the session may still be used at all.
 * Throws the same opaque failure for every reason it cannot be.
 */
async function loadSessionUser(session: Session): Promise<User> {
  if (!sessionIsUsable(session)) throw sessionEnded();

  const user = await prisma.user.findUnique({ where: { id: session.userId } });
  if (!user) throw sessionEnded();

  if (user.status === UserStatus.SUSPENDED) {
    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date(), revokeReason: "suspended" },
    });
    throw new AppError(403, "ACCOUNT_SUSPENDED", "This account has been suspended.");
  }

  return user;
}

/**
 * Swaps a refresh token for a fresh pair, keeping the same session row.
 *
 * Rotation means a stolen token is only good until the real browser refreshes
 * — and the retired hash is what makes that visible afterwards.
 */
export type RotationResult = {
  session: Session;
  user: User;
  /**
   * Absent when a sibling request won the race inside the grace window: that
   * browser already holds the current token, and sending another would undo
   * the rotation it just did.
   */
  refreshToken?: string;
};

/**
 * The rotation itself, for either kind of session.
 *
 * Both front doors share this because both need the same three hard parts —
 * the compare-and-swap, the grace window, and the replay detection — and a
 * second implementation of them is a second place for a subtle difference to
 * hide. What the two doors do *not* share is what they hand back: a student
 * gets a `PublicUser` and a student access token, the owner gets neither.
 *
 * `kind` is in the lookup, not just checked afterwards, so an admin refresh
 * token presented at the student endpoint finds nothing at all rather than
 * finding a session it then has to be stopped from rotating.
 */
export async function rotateRefreshToken(
  presentedToken: string,
  kind: SessionKind,
  context: AuthContext,
): Promise<RotationResult> {
  const presentedHash = hashRefreshToken(presentedToken);

  const session = await prisma.session.findFirst({
    where: { refreshTokenHash: presentedHash, kind },
  });

  // Not the current token. Either a sibling request just rotated it, or it is
  // a replay; handleRetiredToken decides which.
  if (!session) return handleRetiredToken(presentedHash, kind, context);

  const user = await loadSessionUser(session);

  const next = createRefreshToken();
  const now = new Date();

  // A compare-and-swap, not a plain update: the presented hash is in the WHERE
  // clause, so of two requests arriving together exactly one can rotate. The
  // loser updates nothing and is sent down the retired-token path, instead of
  // both writing and leaving one of the two new tokens pointing at nothing.
  const rotated = await prisma.session.updateMany({
    where: { id: session.id, refreshTokenHash: presentedHash, revokedAt: null },
    data: {
      refreshTokenHash: next.hash,
      previousRefreshTokenHash: presentedHash,
      rotatedAt: now,
      lastSeenAt: now,
      // A student's window slides: a session in daily use stays alive, and one
      // left alone for thirty days dies. An admin session's does not — its
      // expiry is counted from the sign-in that created it, so the dashboard
      // asks for the password and a code again on a fixed schedule rather than
      // never.
      ...(kind === SessionKind.ADMIN
        ? {}
        : { expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS) }),
    },
  });

  if (rotated.count === 0) return handleRetiredToken(presentedHash, kind, context);

  return { session, user, refreshToken: next.token };
}

export async function refresh(
  presentedToken: string,
  context: AuthContext,
): Promise<RefreshResult> {
  const { session, user, refreshToken } = await rotateRefreshToken(
    presentedToken,
    SessionKind.STUDENT,
    context,
  );

  return {
    user: toPublicUser(user),
    accessToken: await signAccessToken({ sub: user.id, sid: session.id }),
    ...(refreshToken === undefined ? {} : { refreshToken }),
  };
}

/**
 * A token that is no longer the current one has been presented.
 *
 * Within the grace window this is two refreshes racing: the session is left
 * exactly as it is and only a new access token comes back, because the browser
 * already has the refresh token the winning request set.
 *
 * Outside it, there is no innocent explanation. Either the token was stolen
 * and the thief is a step behind the real browser, or it was stolen after use
 * and the real browser is — there is no way to tell which from here, so the
 * session ends and both sides have to sign in again.
 */
async function handleRetiredToken(
  presentedHash: string,
  kind: SessionKind,
  context: AuthContext,
): Promise<RotationResult> {
  const session = await prisma.session.findFirst({
    where: { previousRefreshTokenHash: presentedHash, kind },
  });
  if (!session) throw sessionEnded();

  if (withinGraceWindow(session)) {
    const user = await loadSessionUser(session);
    // No refresh token comes back: the browser holds the current one already,
    // and overwriting it here would undo the rotation that just happened.
    return { session, user };
  }

  await revokeForReplay(session, context);
  throw sessionEnded();
}

function withinGraceWindow(session: Session): boolean {
  if (!sessionIsUsable(session) || session.rotatedAt === null) return false;
  return Date.now() - session.rotatedAt.getTime() <= CONCURRENT_REFRESH_GRACE_MS;
}

async function revokeForReplay(session: Session, context: AuthContext): Promise<void> {
  if (session.revokedAt === null) {
    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date(), revokeReason: "refresh_reuse" },
    });
  }

  await writeAuditLog({
    action: "auth.refresh_reuse",
    actorId: session.userId,
    targetType: "Session",
    targetId: session.id,
    meta: { deviceLabel: session.deviceLabel },
    origin: context.origin,
  });
}

/**
 * Ends the session the refresh token names.
 *
 * Deliberately not behind `requireAuth`: signing out has to work when the
 * access token has already expired, which is exactly when someone reaches for
 * it. Nothing here depends on the access token at all.
 */
export async function endSessionByRefreshToken(
  presentedToken: string | undefined,
  kind: SessionKind,
  action: string,
  context: AuthContext,
): Promise<void> {
  if (!presentedToken) return;

  const session = await prisma.session.findFirst({
    where: { refreshTokenHash: hashRefreshToken(presentedToken), kind },
  });
  if (!session || session.revokedAt !== null) return;

  await prisma.session.update({
    where: { id: session.id },
    data: { revokedAt: new Date(), revokeReason: "logout" },
  });

  await writeAuditLog({
    action,
    actorId: session.userId,
    targetType: "Session",
    targetId: session.id,
    origin: context.origin,
  });
}

export async function logout(
  presentedToken: string | undefined,
  context: AuthContext,
): Promise<void> {
  await endSessionByRefreshToken(presentedToken, SessionKind.STUDENT, "auth.logout", context);
}

/** The signed-in user, read fresh. */
export async function currentUser(userId: string): Promise<PublicUser> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
  return toPublicUser(user);
}
