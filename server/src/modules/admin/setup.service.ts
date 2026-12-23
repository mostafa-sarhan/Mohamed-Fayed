import { EmailTokenPurpose, type User } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { writeAuditLog } from "../../lib/audit.js";
import { findUsableEmailToken, spendEmailToken, tokenInvalid } from "../../lib/email-tokens.js";
import { hashPassword } from "../../lib/password.js";
import { replaceRecoveryCodes } from "../../lib/recovery-codes.js";
import { open } from "../../lib/secret-box.js";
import { checkTotp, createTotpSecret, otpauthUrl, qrDataUrl } from "../../lib/totp.js";
import type { AdminRequestContext } from "./admin.service.js";
import { invalidCode, noPendingTotp, storePendingSecret, twoFactorRow } from "./admin.service.js";
import { AppError } from "../../utils/app-error.js";

/** The setup steps are in an order, and this is what says so. */
function passwordFirst(): AppError {
  return new AppError(409, "PASSWORD_REQUIRED", "Set a password first.");
}

/**
 * Becoming the owner.
 *
 * Every endpoint here is reached with the token `npm run admin:setup` printed
 * and nothing else — no session, no password, no account. That makes the link
 * the single thing standing between a stranger and the dashboard, so it is
 * treated like one: hashed at rest, thirty minutes long, invalidated by the
 * next one, and spent the moment setup finishes.
 *
 * The token is checked on every call but only spent at the end, because the
 * flow is four requests and the person is reading a QR code in the middle of
 * it.
 */

/** The owner behind a setup link, or the one generic refusal. */
async function ownerFor(token: string): Promise<{ tokenId: string; user: User }> {
  const usable = await findUsableEmailToken(token, EmailTokenPurpose.ADMIN_SETUP);

  const user = await prisma.user.findUnique({ where: { id: usable.userId } });
  // A token whose account has gone is as dead as a forged one, and says as
  // little.
  if (!user) throw tokenInvalid();

  return { tokenId: usable.id, user };
}

export type SetupCheckResult = {
  ok: true;
  email: string;
  /** What the page should ask for next, so it can be reopened mid-flow. */
  passwordSet: boolean;
};

export async function checkSetupToken(token: string): Promise<SetupCheckResult> {
  const { user } = await ownerFor(token);
  return { ok: true, email: user.email, passwordSet: user.passwordHash !== null };
}

/**
 * Sets the owner's password.
 *
 * Does not spend the token: the authenticator app still has to be enrolled,
 * and a link that died here would leave an account with a password and no
 * second factor — which `setupIsComplete` refuses to sign in anyway, so the
 * only thing it would achieve is needing a new link.
 */
export async function setSetupPassword(token: string, password: string): Promise<{ ok: true }> {
  const { user } = await ownerFor(token);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(password),
      passwordChangedAt: new Date(),
      // Whoever holds this link has proved nothing about the address — but
      // the address came from OWNER_EMAIL, which is configuration, not a
      // claim. There is no one to send a confirmation to but themselves.
      emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
    },
  });

  return { ok: true };
}

export type TotpEnrolment = {
  otpauthUrl: string;
  qrDataUrl: string;
  /** The same secret in text, for typing in when a camera is not an option. */
  secret: string;
};

/**
 * Starts enrolling an authenticator app.
 *
 * The new secret is stored as *pending*. Nothing can be signed in with it
 * until a code proves the app actually has it — which is what stops a
 * mis-scanned QR code from locking the owner out of the account it was
 * supposed to protect.
 *
 * Calling again replaces the pending secret, so scanning the wrong thing is
 * fixed by pressing the button again.
 */
export async function startSetupTotp(token: string): Promise<TotpEnrolment> {
  const { user } = await ownerFor(token);

  // Deliberately before the secret is minted: a password is the first factor,
  // and enrolling a second one for an account that has no first is backwards.
  if (user.passwordHash === null) throw passwordFirst();

  const secret = createTotpSecret();
  await storePendingSecret(user.id, secret);

  const url = otpauthUrl(user.email, secret);
  return { otpauthUrl: url, qrDataUrl: await qrDataUrl(url), secret };
}

export type SetupFinished = {
  ok: true;
  recoveryCodes: string[];
};

/**
 * Confirms the app has the secret, and finishes setup.
 *
 * This is the only step that spends the token, and it does so in the same
 * transaction that turns the pending secret into the live one and writes the
 * recovery codes. Either the owner is set up and the link is dead, or neither.
 */
export async function confirmSetupTotp(
  token: string,
  code: string,
  context: AdminRequestContext,
): Promise<SetupFinished> {
  const { tokenId, user } = await ownerFor(token);

  if (user.passwordHash === null) throw passwordFirst();

  const row = await twoFactorRow(user.id);
  if (!row.pendingSecretEncrypted) throw noPendingTotp();

  // A wrong code leaves the link alone. Mistyping six digits is the most
  // ordinary thing that can happen here, and it should cost one more try, not
  // a trip back to the command line for a new link.
  //
  // No step filter: this secret has never been used, so there is no window of
  // its own to be after. `--reset` deletes the row and with it any step from
  // the previous app, but relying on that would make this line correct by
  // accident. The step is written below, which is what spends this code.
  const result = checkTotp(open(row.pendingSecretEncrypted), code, null);
  if (!result.valid) throw invalidCode();

  const now = new Date();
  const recoveryCodes = await prisma.$transaction(async (tx) => {
    await spendEmailToken(tx, tokenId);

    await tx.adminTwoFactor.update({
      where: { userId: user.id },
      data: {
        secretEncrypted: row.pendingSecretEncrypted,
        pendingSecretEncrypted: null,
        pendingStartedAt: null,
        lastUsedStep: result.timeStep,
        enabledAt: now,
      },
    });

    return replaceRecoveryCodes(tx, user.id);
  });

  await writeAuditLog({
    action: "admin.setup_completed",
    actorId: user.id,
    targetType: "User",
    targetId: user.id,
    meta: { email: user.email, deviceLabel: context.device.label },
    origin: context.origin,
  });

  // Shown once. They are not stored in a form anyone can read back, here or
  // anywhere else.
  return { ok: true, recoveryCodes };
}
