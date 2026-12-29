import { type AdminTwoFactor, Role, SessionKind, type User, UserStatus } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { afterResponse } from "../../../lib/after-response.js";
import { type RequestOrigin, writeAuditLog } from "../../../lib/audit.js";
import { adminCodeLockMessage } from "../../../lib/mail/mail-templates.js";
import { sendQuietly } from "../../../lib/mail/mailer.js";
import type { Device } from "../../../lib/auth/device.js";
import { activeAdminSessions } from "../../../lib/auth/devices.js";
import {
  normaliseRecoveryCode,
  RECOVERY_CODE_PATTERN,
  spendRecoveryCode,
} from "../../../lib/auth/recovery-codes.js";
import { open, seal } from "../../../lib/secret-box.js";
import {
  ADMIN_SESSION_TTL_MS,
  createRefreshToken,
  signAdminAccessToken,
} from "../../../lib/auth/tokens.js";
import { checkTotp } from "../../../lib/auth/totp.js";
import { AppError } from "../../../utils/app-error.js";
import { displayName } from "../../../lib/display-name.js";
import { sqlTime } from "../../../lib/time/sql.js";

/**
 * The pieces the three admin route groups share: who the owner is, what
 * "finished setting up" means, how a code is checked, and how an admin
 * session is minted.
 */

/** Everything a sign-in needs to know about the caller. */
export type AdminRequestContext = {
  device: Device;
  origin: RequestOrigin;
};

/**
 * The same, for a caller who is already signed in.
 *
 * The session id is here because several account actions are defined against
 * it — revoke the others, but not this one — and taking it from the guard
 * rather than from the request is what stops "the others" being chosen by
 * the client.
 */
export type AdminActionContext = AdminRequestContext & {
  userId: string;
  sessionId: string;
};

/**
 * One answer for every way the first step of signing in can fail: no such
 * address, the wrong password, a student's account, the owner's account
 * before setup has been finished, a suspended one.
 *
 * Telling them apart would turn this endpoint into a way to find out the
 * owner's email address, and then into a way to find out whether the
 * dashboard has been set up yet — which is to say, whether the setup link is
 * still worth stealing.
 */
export function adminSignInFailed(): AppError {
  return new AppError(401, "INVALID_CREDENTIALS", "Invalid email, password or code.");
}

/**
 * The account the dashboard belongs to, or null.
 *
 * Two conditions, not one. `OWNER_EMAIL` is the configured answer to "whose
 * site is this"; the role is the database's answer. Requiring both means that
 * neither a stray OWNER row nor an edited environment variable is enough on
 * its own to become the owner.
 */
export async function findOwner(): Promise<User | null> {
  const user = await prisma.user.findUnique({ where: { email: env.OWNER_EMAIL } });
  if (!user || user.role !== Role.OWNER) return null;
  return user;
}

/** The owner's two-factor row, creating an empty one if there is none yet. */
export async function twoFactorRow(userId: string): Promise<AdminTwoFactor> {
  return prisma.adminTwoFactor.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
}

/**
 * Can this account sign in to the dashboard at all?
 *
 * A password *and* a confirmed authenticator app. Half-finished setup is not
 * a weaker sign-in, it is no sign-in: letting the password alone through
 * while the second factor was still pending would make the gap between the
 * two setup steps the easiest moment to attack the account.
 */
export function setupIsComplete(user: User, twoFactor: AdminTwoFactor | null): boolean {
  return (
    user.passwordHash !== null &&
    twoFactor !== null &&
    twoFactor.secretEncrypted !== null &&
    twoFactor.enabledAt !== null
  );
}

/**
 * Is this the owner, and able to sign in?
 *
 * The same two conditions `findOwner` applies, plus the status. Both halves
 * matter and neither is enough alone. The role is the database's answer to
 * "who runs this site"; `OWNER_EMAIL` is the configuration's. Checking only
 * the role meant that pointing `OWNER_EMAIL` at a new address left the
 * previous one a fully working owner — same password, same authenticator
 * app, same recovery codes — which is the exact account that changing the
 * setting was meant to retire. `admin:setup --transfer` is the way to move
 * it, and it takes those credentials away.
 */
export function isOwnerUsable(user: User): boolean {
  return (
    user.role === Role.OWNER &&
    user.status === UserStatus.ACTIVE &&
    user.email === env.OWNER_EMAIL
  );
}

/**
 * A code that is simply wrong.
 *
 * Deliberately not the same answer as a dead setup link. The two failures
 * need different things from the person: one means "try the next code", the
 * other means "ask for a new link", and a single generic error would send
 * someone who mistyped six digits off to the command line. Nothing is
 * revealed either way — the caller already holds the link or the session.
 */
export function invalidCode(): AppError {
  return new AppError(401, "INVALID_CODE", "That code is not right. Try the next one.");
}

/** Asked to confirm an authenticator app that was never started. */
export function noPendingTotp(): AppError {
  return new AppError(409, "NO_PENDING_TOTP", "Start setting up the app first.");
}

/**
 * How long a scanned-but-unconfirmed secret stays good.
 *
 * `pendingStartedAt` was written from the start and never read. Ten minutes
 * is well past the slowest honest scan — open the app, point the camera,
 * read six digits — and short enough that a QR code left on a screen, in a
 * screenshot, or in a browser tab somebody walks back to is no longer worth
 * anything. The owner can always press the button again; nothing is lost but
 * the stale secret.
 */
export const PENDING_TOTP_TTL_MS = 10 * 60 * 1000;

/** The pending secret on this row, or null if there is none or it is stale. */
export function usablePendingSecret(row: AdminTwoFactor): string | null {
  if (!row.pendingSecretEncrypted) return null;
  if (row.pendingStartedAt === null) return null;
  if (Date.now() - row.pendingStartedAt.getTime() > PENDING_TOTP_TTL_MS) return null;
  return row.pendingSecretEncrypted;
}

/* -- how many codes may be got wrong ------------------------------------- */

/**
 * The limit on wrong codes across the signed-in account routes.
 *
 * Without it, an admin session is a licence to guess six digits forever. A
 * session is easier to come by than it should be — a laptop left open, a
 * cookie lifted — and every route behind it exists to change a credential, so
 * the code is the last thing standing and it is worth a million guesses.
 *
 * Five, counted per account rather than per session or per address: it is the
 * account being attacked, the attacker holds the session, and there is only
 * one owner. Opening a second session does not buy a second allowance.
 */
export const ACCOUNT_CODE_ATTEMPTS = 5;

/** The window the five are counted in, and how long the lock then lasts. */
export const ACCOUNT_CODE_WINDOW_MS = 15 * 60 * 1000;
export const ACCOUNT_CODE_LOCK_MS = 15 * 60 * 1000;

/**
 * The answer while the account routes are locked.
 *
 * Its own code rather than the generic `RATE_LIMITED`, because the page has
 * something specific to say — the owner has been signed out of this session
 * and told by email — and `retryAt` so it can say when, like `DEVICE_COOLDOWN`
 * does.
 */
export function codeLocked(retryAt: Date): AppError {
  return new AppError(
    429,
    "CODE_LOCKED",
    "Too many wrong codes. These actions are locked for a while.",
    { retryAt: retryAt.toISOString() },
  );
}

type Claim = { allowed: false } | { allowed: true; count: number };

/**
 * Claims one attempt at a code, atomically.
 *
 * This is the whole defence against a burst. A check that reads the count,
 * decides, and only writes when the code turns out to be wrong leaves a
 * window between the read and the write that is as wide as an argon2 hash —
 * long enough for a hundred simultaneous requests to each read zero and each
 * get a guess.
 *
 * So the attempt is *spent when it starts*. One `UPDATE` both tests the
 * allowance and consumes it, and Postgres serialises concurrent updates to
 * the row, so the hundredth request sees what the ninety-ninth did. A code
 * that turns out to be right clears the count again, which is what keeps this
 * invisible to the owner.
 */
async function claimCodeAttempt(userId: string): Promise<Claim> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - ACCOUNT_CODE_WINDOW_MS);

  // Raw SQL because this has to be one statement. Prisma cannot express
  // "increment, but only if the current value is under a limit".
  //
  // Every moment goes in through `sqlTime`. A bare `${date}` here arrives
  // as a `timestamptz` in the machine's own offset while the columns hold
  // naive UTC, and the mismatch unlocked this lock on any server not set
  // to UTC — see lib/time/sql.ts, which is where that is explained.
  //
  // `starting` is the condition for a clean slate: no window yet, the window
  // has run out, or a lock has expired. That last one matters — a lock that
  // lifted while the count was still spent would leave the account refusing
  // until the *window* ended too, which is not what "locked for fifteen
  // minutes" says.
  const rows = await prisma.$queryRaw<{ codeFailureCount: number }[]>`
    UPDATE "AdminTwoFactor"
       SET "codeFailureCount" =
             CASE
               WHEN "codeFailureFirstAt" IS NULL
                 OR "codeFailureFirstAt" <= ${sqlTime(windowStart)}
                 OR "codeLockedUntil" IS NOT NULL
               THEN 1
               ELSE "codeFailureCount" + 1
             END,
           "codeFailureFirstAt" =
             CASE
               WHEN "codeFailureFirstAt" IS NULL
                 OR "codeFailureFirstAt" <= ${sqlTime(windowStart)}
                 OR "codeLockedUntil" IS NOT NULL
               THEN ${sqlTime(now)}
               ELSE "codeFailureFirstAt"
             END,
           -- Safe to clear unconditionally: the WHERE below only lets this
           -- statement run when the lock is absent or already past.
           "codeLockedUntil" = NULL
     WHERE "userId" = ${userId}
       AND ("codeLockedUntil" IS NULL OR "codeLockedUntil" <= ${sqlTime(now)})
       AND (
         "codeFailureFirstAt" IS NULL
         OR "codeFailureFirstAt" <= ${sqlTime(windowStart)}
         OR "codeLockedUntil" IS NOT NULL
         OR "codeFailureCount" < ${ACCOUNT_CODE_ATTEMPTS}
       )
    RETURNING "codeFailureCount"
  `;

  const row = rows[0];
  return row === undefined ? { allowed: false } : { allowed: true, count: row.codeFailureCount };
}

/** A code worked: the allowance goes back to full. */
async function clearCodeFailures(userId: string): Promise<void> {
  await prisma.adminTwoFactor.update({
    where: { userId },
    data: { codeFailureCount: 0, codeFailureFirstAt: null, codeLockedUntil: null },
  });
}

/** When the lock lifts, for the `retryAt` the client shows. */
async function lockEndsAt(userId: string): Promise<Date> {
  const row = await prisma.adminTwoFactor.findUnique({
    where: { userId },
    select: { codeLockedUntil: true },
  });
  return row?.codeLockedUntil ?? new Date(Date.now() + ACCOUNT_CODE_LOCK_MS);
}

/* -- codes ---------------------------------------------------------------- */

/** How a code was accepted, so the caller can report codes left. */
export type CodeCheck =
  | { ok: true; usedRecoveryCode: false; timeStep: number }
  | { ok: true; usedRecoveryCode: true }
  | { ok: false };

/**
 * Checks six digits from the authenticator app, or one recovery code.
 *
 * Which one it is is decided by shape, not by which field the client filled
 * in: `xxxx-xxxx` is a recovery code, six digits are a TOTP code. That way a
 * single `code` field works everywhere and the client cannot steer the server
 * towards the check it would rather face.
 *
 * A successful TOTP check writes the time step back, which is what makes a
 * code single-use.
 */
export async function checkSecondFactor(
  userId: string,
  input: string,
  options: { pendingSecret?: string | null; allowRecoveryCode?: boolean } = {},
): Promise<CodeCheck> {
  const allowRecoveryCode = options.allowRecoveryCode ?? true;
  const candidate = normaliseRecoveryCode(input);

  if (allowRecoveryCode && RECOVERY_CODE_PATTERN.test(candidate)) {
    return (await spendRecoveryCode(userId, candidate))
      ? { ok: true, usedRecoveryCode: true }
      : { ok: false };
  }

  const row = await prisma.adminTwoFactor.findUnique({ where: { userId } });
  if (!row) return { ok: false };

  // `pendingSecret` means "check against the app being enrolled, not the one
  // in use". Absent means the live secret; null means there is no secret to
  // check against at all.
  const pending = options.pendingSecret !== undefined;
  const sealed = pending ? options.pendingSecret : row.secretEncrypted;
  if (!sealed) return { ok: false };

  // `lastUsedStep` is a fact about the *live* secret: the window of the last
  // code that secret spent. A pending secret has no history, and applying
  // the live one's to it refuses the new app's first code whenever the owner
  // scans inside the same thirty seconds as the code that authorised the
  // move — which is the normal speed of doing it, not an edge case. The step
  // is still written on success below, so the code that moves the phone is
  // spent and cannot be replayed afterwards.
  // Each secret carries its own window of spent steps. A pending secret has
  // no history of its own, and applying the live one's would refuse the new
  // app's first code whenever the owner scans inside the same thirty seconds
  // as the code that authorised the move — the normal speed of doing it, not
  // an edge case.
  const lastStep = pending ? row.pendingLastUsedStep : row.lastUsedStep;
  const result = checkTotp(open(sealed), input.trim(), lastStep);
  if (!result.valid) return { ok: false };

  // The step is claimed, not merely recorded.
  //
  // Reading the step, deciding, and then writing unconditionally leaves a
  // window as wide as the whole check: two requests carrying one code both
  // read the old step, both find the code valid, and both write the same new
  // one — so a single six-digit code opens two doors. Here the update must
  // match a row whose step is still behind this one *and* whose secret is
  // still the one that was checked, so Postgres settles it: exactly one
  // update finds a row, and a code that changed hands in between is refused.
  const claimed = await prisma.adminTwoFactor.updateMany({
    where: {
      userId,
      ...(pending
        ? {
            pendingSecretEncrypted: sealed,
            OR: [{ pendingLastUsedStep: null }, { pendingLastUsedStep: { lt: result.timeStep } }],
          }
        : {
            secretEncrypted: sealed,
            OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: result.timeStep } }],
          }),
    },
    data: pending
      ? { pendingLastUsedStep: result.timeStep }
      : { lastUsedStep: result.timeStep },
  });

  // Somebody else spent this code between the read and the write.
  if (claimed.count === 0) return { ok: false };

  return { ok: true, usedRecoveryCode: false, timeStep: result.timeStep };
}

/**
 * Demands a code from the authenticator app, or a recovery code — and keeps
 * count of the ones that are wrong.
 *
 * Every signed-in action that changes a credential goes through here, so the
 * five attempts are five across all of them: a guesser cannot get five at the
 * password route and five more at the recovery-codes route.
 *
 * The last wrong one does three things beyond refusing: it locks the routes,
 * it ends the session that was guessing, and it writes to the owner. A lock
 * on its own would leave whoever is at the keyboard signed in and waiting for
 * fifteen minutes, and would tell the owner nothing.
 */
export async function requireFreshCode(
  context: AdminActionContext,
  code: string,
  options: { pendingSecret?: string | null; allowRecoveryCode?: boolean } = {},
): Promise<CodeCheck & { ok: true }> {
  const claim = await claimCodeAttempt(context.userId);
  if (!claim.allowed) throw codeLocked(await lockEndsAt(context.userId));

  const check = await checkSecondFactor(context.userId, code, options);
  if (check.ok) {
    await clearCodeFailures(context.userId);
    return check;
  }

  // Claims are serialised and the count only rises, so exactly one request
  // sees the last of the five. That one does the locking.
  if (claim.count >= ACCOUNT_CODE_ATTEMPTS) {
    throw await lockAccountCodes(context);
  }

  throw invalidCode();
}

/** Shuts the account routes, ends this session, and tells the owner. */
async function lockAccountCodes(context: AdminActionContext): Promise<AppError> {
  const until = new Date(Date.now() + ACCOUNT_CODE_LOCK_MS);
  const now = new Date();

  await prisma.adminTwoFactor.update({
    where: { userId: context.userId },
    data: { codeLockedUntil: until },
  });

  // Only this one. Signing every session out would turn five wrong codes into
  // a way for anyone holding one session to sign the owner out of the others.
  await prisma.session.updateMany({
    where: { id: context.sessionId, revokedAt: null },
    data: { revokedAt: now, revokeReason: "too_many_codes" },
  });

  const user = await prisma.user.findUnique({ where: { id: context.userId } });

  await writeAuditLog({
    action: "admin.code_lock",
    actorId: context.userId,
    targetType: "Session",
    targetId: context.sessionId,
    meta: { deviceLabel: context.device.label, lockedUntil: until.toISOString() },
    origin: context.origin,
  });

  if (user) {
    afterResponse("admin-code-lock-email", () =>
      sendQuietly(
        "admin code lock",
        adminCodeLockMessage(user.email, {
          name: displayName(user),
          device: context.device.label,
          when: now,
        }),
      ),
    );
  }

  return codeLocked(until);
}

/**
 * Puts a freshly generated secret away as pending.
 *
 * `pendingLastUsedStep` is cleared with it. That column records the thirty-
 * second step a pending secret has already spent, so the same code cannot be
 * replayed; a new secret has spent nothing. Left behind, the step belonging to
 * the secret this one replaces would carry over, and the first code the owner
 * typed from a freshly scanned QR could be refused as already used — for a
 * reason nothing on the screen could explain.
 */
export async function storePendingSecret(userId: string, secret: string): Promise<void> {
  const pending = {
    pendingSecretEncrypted: seal(secret),
    pendingStartedAt: new Date(),
    pendingLastUsedStep: null,
  };

  await prisma.adminTwoFactor.upsert({
    where: { userId },
    create: { userId, ...pending },
    update: pending,
  });
}

/* -- sessions ------------------------------------------------------------- */

export type AdminSessionTokens = {
  sessionId: string;
  accessToken: string;
  refreshToken: string;
};

/**
 * Mints an admin session.
 *
 * No device limit and no lock on the user row: the limit exists to stop a
 * course being shared between people, and the owner signing in from the
 * office and the sofa is not that. The expiry is absolute — see
 * ADMIN_SESSION_TTL_MS.
 *
 * A second sign-in from the same browser replaces that browser's session
 * rather than adding one, so the sessions screen lists devices rather than
 * visits.
 */
export async function createAdminSession(
  user: User,
  device: Device,
): Promise<AdminSessionTokens> {
  const refresh = createRefreshToken();

  const session = await prisma.$transaction(async (tx) => {
    await tx.session.updateMany({
      where: { ...activeAdminSessions(user.id), deviceId: device.id },
      data: { revokedAt: new Date(), revokeReason: "replaced" },
    });

    return tx.session.create({
      data: {
        userId: user.id,
        kind: SessionKind.ADMIN,
        deviceId: device.id,
        deviceLabel: device.label,
        refreshTokenHash: refresh.hash,
        expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS),
      },
    });
  });

  return {
    sessionId: session.id,
    accessToken: await signAdminAccessToken({ sub: user.id, sid: session.id }),
    refreshToken: refresh.token,
  };
}
