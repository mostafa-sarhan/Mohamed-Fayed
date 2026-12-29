import { EmailTokenPurpose, Prisma, Role, type User, UserStatus } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { afterResponse } from "../../../lib/after-response.js";
import { writeAuditLog } from "../../../lib/audit.js";
import {
  consumeEmailToken,
  findUsableEmailToken,
  issueEmailTokenTo,
  revokeEmailTokens,
  tokenInvalid,
} from "../../../lib/auth/email-tokens.js";
import type { MailLang } from "../../../lib/mail/mail-language.js";
import {
  confirmEmailMessage,
  resetPasswordMessage,
  resetPasswordUrl,
  verifyEmailUrl,
} from "../../../lib/mail/mail-templates.js";
import { sendQuietly } from "../../../lib/mail/mailer.js";
import { hashPassword, verifyPassword } from "../../../lib/auth/password.js";
import { AppError } from "../../../utils/app-error.js";
import type { ChangeEmailInput } from "../schemas/email.schema.js";
import { type AuthContext, currentUser } from "./auth/sessions.js";

/**
 * Confirming an address, and getting back into an account.
 *
 * The rule the whole file is built around: **the answer never depends on
 * whether the account exists.** Sign-up already tells you an address is taken,
 * which is unavoidable, but these endpoints are the ones an attacker would
 * script against a list of addresses, and they give nothing back — same
 * status, same body, and as near as makes no difference the same timing.
 */

/** What both link endpoints answer with. */
export type OkResult = { ok: true };

const OK: OkResult = { ok: true };

/* -- the confirmation email ----------------------------------------------- */

/**
 * Issues a confirmation token and puts the email on its way.
 *
 * Called from `register` and from the resend endpoint, and both call it
 * *after* they have decided their answer: the token write and the SMTP
 * conversation are the two slowest things in either request, and neither is
 * something the person is waiting to be told about.
 *
 * `lang` is the language the visitor was reading, read off the request by
 * `mailLangFrom`. It decides the words and the link, and nothing else — see
 * lib/mail/mail-language.ts. Required rather than defaulted here, so a new
 * caller has to decide instead of quietly sending Arabic to somebody who was
 * reading English.
 */
export function sendVerificationEmail(user: User, lang: MailLang): void {
  afterResponse("verification-email", async () => {
    const token = await issueEmailTokenTo(user, EmailTokenPurpose.VERIFY_EMAIL);
    if (token === null) return;
    await sendQuietly(
      "confirm-email",
      confirmEmailMessage(user.email, { lang, url: verifyEmailUrl(token, lang) }),
    );
  });
}

/**
 * The account a link was sent to, read *before* the link is spent.
 *
 * An unconfirmed address can be corrected, and correcting it kills every link
 * that was sent to the old one. So an account read while its link is still
 * alive carries the address that link went to, and writing the confirmation
 * with that address in the `where` is what stops a letter to one inbox from
 * confirming another — even when the two requests land together.
 */
async function holderOf(token: string, purpose: EmailTokenPurpose): Promise<User> {
  const { userId } = await findUsableEmailToken(token, purpose);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  // The account was deleted between the send and the click. Nothing to
  // confirm, and nothing worth saying about it.
  if (!user) throw tokenInvalid();
  return user;
}

/* -- POST /api/auth/verify-email ------------------------------------------ */

/** The address that was confirmed, so the page can name it. */
export type VerifyEmailResult = { ok: true; email: string };

/**
 * Confirms an address from the link in the message.
 *
 * No session needed: the token *is* the proof, and insisting on being signed
 * in would break the common case of opening the link on a phone while the
 * account was made on a laptop.
 *
 * Already-confirmed answers 200. The person did what the email asked and the
 * address is confirmed, which is the only thing they wanted to know — but note
 * that this is about the *account*, not the link. The token is still spent on
 * the way through, so clicking the same link twice gives the expired page the
 * second time.
 */
export async function verifyEmail(token: string, context: AuthContext): Promise<VerifyEmailResult> {
  const user = await holderOf(token, EmailTokenPurpose.VERIFY_EMAIL);
  await consumeEmailToken(token, EmailTokenPurpose.VERIFY_EMAIL);

  if (user.emailVerifiedAt !== null) return { ok: true, email: user.email };

  // The address the letter went to, and no other: see `holderOf`.
  const confirmed = await prisma.user.updateMany({
    where: { id: user.id, email: user.email },
    data: { emailVerifiedAt: new Date() },
  });
  if (confirmed.count === 0) throw tokenInvalid();

  await writeAuditLog({
    action: "auth.email_verified",
    actorId: user.id,
    targetType: "User",
    targetId: user.id,
    meta: { email: user.email },
    origin: context.origin,
  });

  return { ok: true, email: user.email };
}

/* -- POST /api/auth/resend-verification ----------------------------------- */

/**
 * Sends another confirmation link to the signed-in account.
 *
 * 200 whether or not anything was sent. An account that is already confirmed
 * has nothing to resend, and saying so would be the one place in the app where
 * the answer to "is this address confirmed" leaks — the bar that offers this
 * button is only drawn for an unconfirmed account anyway.
 */
export async function resendVerification(userId: string, lang: MailLang): Promise<OkResult> {
  const user = await prisma.user.findUnique({ where: { id: userId } });

  if (user && user.emailVerifiedAt === null && user.status === UserStatus.ACTIVE) {
    sendVerificationEmail(user, lang);
  }

  return OK;
}

/* -- POST /api/auth/change-email ------------------------------------------ */

/**
 * Corrects the address on an account nobody has confirmed yet.
 *
 * Paying no longer waits for the confirmation, so a mistyped address is one
 * somebody can now have bought the course on. This is the way out of it, and
 * it is a narrow one:
 *
 * - **Only while the address is unconfirmed.** A confirmed address is proof
 *   of who owns the account; moving it is a different question with a
 *   different answer, and it is not asked here.
 * - **The password again**, although he is signed in. Whoever controls the
 *   address controls the account, and a phone left on a table is signed in.
 * - **An address somebody else has is refused**, in the words sign-up uses.
 * - **Every link already sent dies in the same transaction.** One of them is
 *   sitting in a stranger's inbox: the confirmation would prove the new
 *   address for him, and a password reset would hand him the account.
 */
export async function changeUnconfirmedEmail(
  userId: string,
  input: ChangeEmailInput,
  context: AuthContext,
  lang: MailLang,
): Promise<Awaited<ReturnType<typeof currentUser>>> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  if (user.emailVerifiedAt !== null || user.role === Role.OWNER || user.passwordHash === null) {
    throw alreadyConfirmed();
  }

  /* 403 and not 401: a 401 tells the browser its session has ended, and it
     has not — the person mistyped a password. */
  if (!(await verifyPassword(user.passwordHash, input.password))) {
    throw new AppError(403, "WRONG_PASSWORD", "That password is not right.");
  }

  if (input.email === user.email) return currentUser(user.id);

  try {
    await prisma.$transaction(async (tx) => {
      const moved = await tx.user.updateMany({
        // Confirmed in another tab a moment ago is confirmed.
        where: { id: user.id, email: user.email, emailVerifiedAt: null },
        data: { email: input.email },
      });
      if (moved.count === 0) throw alreadyConfirmed();

      await revokeEmailTokens(tx, user.id, EmailTokenPurpose.VERIFY_EMAIL);
      await revokeEmailTokens(tx, user.id, EmailTokenPurpose.RESET_PASSWORD);
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists.");
    }
    throw error;
  }

  await writeAuditLog({
    action: "auth.email_changed",
    actorId: user.id,
    targetType: "User",
    targetId: user.id,
    meta: { from: user.email, to: input.email },
    origin: context.origin,
  });

  sendVerificationEmail({ ...user, email: input.email }, lang);

  return currentUser(user.id);
}

function alreadyConfirmed(): AppError {
  return new AppError(409, "EMAIL_ALREADY_CONFIRMED", "This email address is already confirmed.");
}

/* -- POST /api/auth/forgot-password --------------------------------------- */

/**
 * Who gets a reset link, and who only gets the same 200.
 *
 * - **No account** — nothing. The address is not ours to write to.
 * - **Suspended** — nothing. A new password would not get them in, and mail to
 *   a suspended account is a way to check whether an address was suspended.
 * - **The owner** — nothing. That account resets through the admin flow, which
 *   has two-factor; a plain email link would be the way around it.
 * - **Google-only** — yes. They have no password, and this is how they get
 *   one: the reset sets a first password rather than replacing one. Refusing
 *   would also answer "does this address use Google", which is not a question
 *   with a reason to be answerable.
 */
function mayReceiveResetLink(user: User): boolean {
  return user.status === UserStatus.ACTIVE && user.role !== Role.OWNER;
}

/**
 * Asks for a reset link.
 *
 * Always the same answer, and — the part that is easy to get wrong — in the
 * same time. The request path is one indexed lookup for every address, hit or
 * miss; the token and the message are produced after the response, where their
 * cost cannot be measured from outside. Deciding inside the request and
 * sending afterwards would still have leaked: a real address would have paid
 * for two extra writes before the 200 went out.
 */
export async function forgotPassword(email: string, lang: MailLang): Promise<OkResult> {
  const user = await prisma.user.findUnique({ where: { email } });

  afterResponse("password-reset-email", async () => {
    if (!user || !mayReceiveResetLink(user)) return;

    const token = await issueEmailTokenTo(user, EmailTokenPurpose.RESET_PASSWORD);
    if (token === null) return;
    await sendQuietly(
      "reset-password",
      resetPasswordMessage(user.email, { lang, url: resetPasswordUrl(token, lang) }),
    );
  });

  return OK;
}

/* -- POST /api/auth/reset-password ---------------------------------------- */

/**
 * Sets a new password from the link in the message.
 *
 * Three things happen besides the password, and each has a reason:
 *
 * - **Every session is revoked.** If the reset is happening because somebody
 *   else had the account, changing the password alone would leave them signed
 *   in on their own device with a thirty-day refresh token. This is the step
 *   that actually ends the intrusion.
 * - **The address is marked confirmed**, if it was not already. They read the
 *   link we sent there, which is the same proof the confirmation email asks
 *   for. Making them confirm separately afterwards would be asking for a proof
 *   they have just given.
 * - **No session is created.** They are sent to sign in with the new password.
 *   Signing them in here would mean a link in an inbox is enough to be inside
 *   the account, which is most of what the reset was for.
 */
export async function resetPassword(
  token: string,
  password: string,
  context: AuthContext,
): Promise<OkResult> {
  const user = await holderOf(token, EmailTokenPurpose.RESET_PASSWORD);
  await consumeEmailToken(token, EmailTokenPurpose.RESET_PASSWORD);

  // Belt and braces: the owner is never sent one of these, so a token for that
  // account should not exist. If one somehow does, it is not a way in.
  if (user.role === Role.OWNER) throw tokenInvalid();

  // Hashed before the transaction: argon2 deliberately takes ~50ms and holds
  // 19 MiB, and none of that should be done holding rows open.
  const passwordHash = await hashPassword(password);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    const changed = await tx.user.updateMany({
      where: { id: user.id, email: user.email },
      data: {
        passwordHash,
        // They proved the inbox by following the link.
        ...(user.emailVerifiedAt === null ? { emailVerifiedAt: now } : {}),
      },
    });
    if (changed.count === 0) throw tokenInvalid();

    await tx.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: now, revokeReason: "password_reset" },
    });
  });

  await writeAuditLog({
    action: "auth.password_reset",
    actorId: user.id,
    targetType: "User",
    targetId: user.id,
    // Never the password, the hash or the token. The address is here because
    // these rows are read to answer "what happened to this account".
    meta: { email: user.email, hadPassword: user.passwordHash !== null },
    origin: context.origin,
  });

  return OK;
}
