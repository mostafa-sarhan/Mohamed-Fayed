import { Prisma, Role, type Session, type User, UserStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { type RequestOrigin, writeAuditLog } from "../../lib/audit.js";
import type { Device } from "../../lib/device.js";
import { hashPassword, verifyAgainstDummyHash, verifyPassword } from "../../lib/password.js";
import {
  createRefreshToken,
  hashRefreshToken,
  REFRESH_TOKEN_TTL_MS,
  signAccessToken,
} from "../../lib/tokens.js";
import { AppError } from "../../utils/app-error.js";
import type { LoginInput, RegisterInput } from "./auth.schema.js";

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

/** Mints a session row and the pair of tokens that point at it. */
async function startSession(user: User, device: Device): Promise<AuthResult> {
  const refresh = createRefreshToken();

  const session = await prisma.session.create({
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

  const result = await startSession(user, context.device);

  await writeAuditLog({
    action: "auth.register",
    actorId: user.id,
    targetType: "User",
    targetId: user.id,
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

  // Only now that the password is proven. The owner signs in through the admin
  // route with two-factor, which does not exist yet; until it does, this
  // answers exactly as it would for a wrong password, so the owner's email
  // cannot be found by trying it here.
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

  const result = await startSession(user, context.device);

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
export async function refresh(
  presentedToken: string,
  context: AuthContext,
): Promise<RefreshResult> {
  const presentedHash = hashRefreshToken(presentedToken);

  const session = await prisma.session.findUnique({
    where: { refreshTokenHash: presentedHash },
  });

  // Not the current token. Either a sibling request just rotated it, or it is
  // a replay; handleRetiredToken decides which.
  if (!session) return handleRetiredToken(presentedHash, context);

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
      // A sliding window: a session in daily use stays alive, and one left
      // alone for thirty days dies.
      expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
    },
  });

  if (rotated.count === 0) return handleRetiredToken(presentedHash, context);

  return {
    user: toPublicUser(user),
    accessToken: await signAccessToken({ sub: user.id, sid: session.id }),
    refreshToken: next.token,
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
  context: AuthContext,
): Promise<RefreshResult> {
  const session = await prisma.session.findUnique({
    where: { previousRefreshTokenHash: presentedHash },
  });
  if (!session) throw sessionEnded();

  if (withinGraceWindow(session)) {
    const user = await loadSessionUser(session);
    return {
      user: toPublicUser(user),
      accessToken: await signAccessToken({ sub: user.id, sid: session.id }),
      // Deliberately none: the browser holds the current one already, and
      // overwriting it here would undo the rotation that just happened.
    };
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
export async function logout(
  presentedToken: string | undefined,
  context: AuthContext,
): Promise<void> {
  if (!presentedToken) return;

  const session = await prisma.session.findUnique({
    where: { refreshTokenHash: hashRefreshToken(presentedToken) },
  });
  if (!session || session.revokedAt !== null) return;

  await prisma.session.update({
    where: { id: session.id },
    data: { revokedAt: new Date(), revokeReason: "logout" },
  });

  await writeAuditLog({
    action: "auth.logout",
    actorId: session.userId,
    targetType: "Session",
    targetId: session.id,
    origin: context.origin,
  });
}

/** The signed-in user, read fresh. */
export async function currentUser(userId: string): Promise<PublicUser> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
  return toPublicUser(user);
}
