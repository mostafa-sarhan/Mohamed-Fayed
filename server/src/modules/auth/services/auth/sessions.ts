/**
 * Sessions: starting one, refreshing it, ending it.
 *
 * Also the vocabulary the rest of the module speaks — `AuthContext` for where
 * a request came from, `AuthResult` for what a successful sign-in answers
 * with. They live here because an `AuthResult` is a user and a session, and
 * this is the file that makes sessions: registering, signing in and Google
 * all end by calling `startSession` and returning what it gives them.
 */
import { Prisma, Role, type Session, SessionKind, type User, UserStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { type RequestOrigin, writeAuditLog } from "../../../../lib/audit.js";
import {
  activeSessions,
  DEVICE_LIMIT,
  DeviceLimitError,
  recordDeviceAttempt,
  offerOrder,
} from "../../../../lib/auth/devices.js";
import type { Device } from "../../../../lib/auth/device.js";
import {
  createRefreshToken,
  hashRefreshToken,
  REFRESH_TOKEN_TTL_MS,
  signAccessToken,
} from "../../../../lib/auth/tokens.js";
import { hasLiveEnrollment } from "../../../../lib/enrolment.js";
import { AppError } from "../../../../utils/app-error.js";

/** What every authenticated endpoint returns about the signed-in person. */
export type PublicUser = {
  id: string;
  /**
   * Null for anyone who signed up with an email and a password, which is
   * everyone except an account that arrived through Google. No student-facing
   * screen prints it either way — the account is an icon and an address.
   */
  name: string | null;
  email: string;
  avatarUrl: string | null;
  role: Role;
  emailVerified: boolean;
  /**
   * Has access to the course right now: an enrolment that has not been
   * revoked. See `lib/enrolment.ts` for why that, and not "has paid".
   *
   * Sent with every sign-in answer and with `/auth/me`, because it is what
   * decides two things the browser has to get right on the first paint:
   * where to go after signing in, and whether the navbar offers to enrol or
   * to carry on learning.
   */
  isEnrolled: boolean;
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

function toPublicUser(user: User, isEnrolled: boolean): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
    isEnrolled,
  };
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
    // Read inside the transaction that made the session, so the answer that
    // tells the browser where to go is about the same moment the session
    // began rather than one a few milliseconds older.
    user: toPublicUser(user, await hasLiveEnrollment(user.id, tx)),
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
          /*
           * The likeliest one to sign out, first. See `offerOrder`: a cleared
           * cookie is the commonest way to reach this screen, and when it is,
           * one of the two devices in the way is this very browser.
           */
          throw new DeviceLimitError(
            user.id,
            offerOrder(others, device.label).slice(0, DEVICE_LIMIT),
          );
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
    user: toPublicUser(user, await hasLiveEnrollment(user.id)),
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
  return toPublicUser(user, await hasLiveEnrollment(user.id));
}
