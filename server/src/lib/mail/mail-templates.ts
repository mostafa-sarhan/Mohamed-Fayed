import { env } from "../../config/env.js";
import type { MailMessage } from "./mailer.js";

/**
 * The two emails this platform sends, as functions.
 *
 * They are the files in designs/email turned into template literals, and they
 * keep that file's constraints because an inbox is not a browser: tables for
 * layout, every style inline, a fixed 600px, no external stylesheet and no
 * images. Gmail strips `<style>` blocks in some clients and Outlook's renderer
 * is Word's, so anything cleverer than this does not survive the trip.
 *
 * Light only, on purpose. The designs declare `color-scheme: light only`
 * because mail clients recolour dark-mode messages by guesswork, and a
 * black-on-black button is worse than a light one in a dark client.
 */

/** Everything the templates interpolate. */
type MailContext = {
  /**
   * The person's name, as they typed it, or null when they never did.
   *
   * Signing up takes an email and a password and nothing else, so for most
   * students this is null and the message simply begins with its sentence.
   * It is not filled in with the address: "Hi sara.ali@gmail.com," reads as a
   * machine that scraped a list, which is the opposite of what the first
   * email from a course should sound like. Untrusted — escaped on the way in.
   */
  name: string | null;
  /** The link, already built. */
  url: string;
};

/**
 * "Hi Sara, " — or nothing at all, and the sentence starts on its own.
 *
 * Two forms because the HTML part and the text part join it differently: one
 * runs into the paragraph, the other sits on a line above it.
 */
function greetingHtml(name: string | null): string {
  return name === null ? "" : `Hi ${escapeHtml(name)}, `;
}

function greetingLines(name: string | null): string[] {
  return name === null ? [] : [`Hi ${name},`];
}

/** "thanks for..." or "Thanks for...", depending on whether a greeting ran into it. */
function opening(name: string | null, sentence: string): string {
  if (name !== null) return sentence;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/**
 * Escapes text for HTML.
 *
 * `name` comes from a sign-up form, so it is somebody's input going into a
 * document — the same rule as anywhere else. The ampersand is replaced first,
 * or it would re-escape the escapes.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const FONT = "'Instrument Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

/**
 * Everything the two messages share: the shell, the brand line, the button,
 * the copy-this-link fallback and the footer.
 *
 * `preheader` is the line a client shows next to the subject in the list. It
 * is hidden in the body, because without one the inbox preview is whatever
 * text comes first — usually the brand name, repeated.
 */
function layout(parts: {
  preheader: string;
  heading: string;
  body: string;
  action: string;
  url: string;
  smallprint: string;
  footer: string;
}): string {
  const brand = escapeHtml(env.APP_NAME);
  const url = escapeHtml(parts.url);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${parts.heading}</title>
</head>
<body style="margin:0;padding:0;background:#F2F2F0">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${parts.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F2F2F0">
<tr><td align="center" style="padding:40px 16px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#FFFFFF;border:1px solid #EAEAE7;border-radius:20px">
    <tr><td style="padding:32px 40px 0;font-family:${FONT};font-size:18px;font-weight:600;letter-spacing:-0.4px;color:#111110">${brand}</td></tr>
    <tr><td style="padding:36px 40px 40px;font-family:${FONT};color:#111110">
      <h1 style="margin:0;font-size:30px;line-height:1.1;font-weight:500;letter-spacing:-1px">${parts.heading}</h1>
      <p style="margin:16px 0 0;font-size:15px;line-height:1.6;color:#3A3A36">${parts.body}</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px"><tr><td style="background:#111110;border-radius:999px">
        <a href="${url}" style="display:inline-block;padding:15px 28px;font-family:${FONT};font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:999px">${parts.action}</a>
      </td></tr></table>
      <p style="margin:24px 0 0;font-size:13px;line-height:1.55;color:#565650">${parts.smallprint}</p>
      <p style="margin:24px 0 0;padding-top:20px;border-top:1px solid #EAEAE7;font-size:12.5px;line-height:1.55;color:#565650">If the button doesn&rsquo;t work, copy this link into your browser:<br><a href="${url}" style="color:#111110;word-break:break-all">${url}</a></p>
    </td></tr>
  </table>
  <p style="max-width:600px;margin:20px auto 0;font-family:${FONT};font-size:12px;line-height:1.55;color:#565650;text-align:center">${parts.footer}<br>&copy; ${new Date().getFullYear()} ${brand}</p>
</td></tr>
</table>
</body>
</html>`;
}

/**
 * The plain-text part.
 *
 * Not a stripped-down copy of the HTML but its own thing: the link on a line
 * of its own, because a text client has no button to press and a URL wrapped
 * into a paragraph is a URL that gets broken in half.
 */
function plain(lines: string[]): string {
  return `${lines.join("\n\n")}\n`;
}

export const CONFIRM_EMAIL_SUBJECT = "Confirm your email";
export const RESET_PASSWORD_SUBJECT = "Reset your password";

/** "Confirm your email" — sent on sign-up and on a resend. */
export function confirmEmailMessage(to: string, context: MailContext): MailMessage {
  const brand = env.APP_NAME;
  const sentence = opening(
    context.name,
    "thanks for creating an account. Confirm that this is your email address so you can enrol and receive your receipts.",
  );

  return {
    to,
    subject: CONFIRM_EMAIL_SUBJECT,
    html: layout({
      preheader: "One click and you can enrol in the course.",
      heading: CONFIRM_EMAIL_SUBJECT,
      body: `${greetingHtml(context.name)}${sentence}`,
      action: "Confirm email",
      url: context.url,
      smallprint: "This link works for 24 hours.",
      footer: `You&rsquo;re getting this because someone created an account with this address on ${escapeHtml(brand)}. If that wasn&rsquo;t you, ignore this email.`,
    }),
    text: plain([
      ...greetingLines(context.name),
      "Thanks for creating an account. Confirm that this is your email address so you can enrol and receive your receipts:",
      context.url,
      "This link works for 24 hours.",
      `You're getting this because someone created an account with this address on ${brand}. If that wasn't you, ignore this email.`,
    ]),
  };
}

/** "Reset your password" — sent on a forgot-password request. */
export function resetPasswordMessage(to: string, context: MailContext): MailMessage {
  const sentence = opening(
    context.name,
    "we got a request to reset the password for your account. Press the button to choose a new one.",
  );

  return {
    to,
    subject: RESET_PASSWORD_SUBJECT,
    html: layout({
      preheader: "Choose a new password for your account.",
      heading: RESET_PASSWORD_SUBJECT,
      body: `${greetingHtml(context.name)}${sentence}`,
      action: "Choose a new password",
      url: context.url,
      smallprint:
        "This link works for 30 minutes and only once. After you change your password, you&rsquo;ll be signed out of all your devices.",
      footer:
        "If you didn&rsquo;t ask for this, ignore this email &mdash; your password stays the same.",
    }),
    text: plain([
      ...greetingLines(context.name),
      "We got a request to reset the password for your account. Choose a new one here:",
      context.url,
      "This link works for 30 minutes and only once. After you change your password, you'll be signed out of all your devices.",
      "If you didn't ask for this, ignore this email — your password stays the same.",
    ]),
  };
}

/* -- the links ------------------------------------------------------------ */

/**
 * Where a link points.
 *
 * CLIENT_ORIGIN and not the API's own address: these open a page, and the page
 * is what calls the endpoint. The token is encoded even though base64url has
 * nothing in it that needs encoding — the rule is to encode what goes in a
 * query string, not to check each time whether this one happens to be safe.
 */
/* -- the owner's notices --------------------------------------------------*/

export const ADMIN_NEW_DEVICE_SUBJECT = "New sign-in to your dashboard";
export const ADMIN_PASSWORD_CHANGED_SUBJECT = "Your dashboard password was changed";
export const ADMIN_TOTP_ROTATED_SUBJECT = "Your dashboard authenticator app was changed";
export const ADMIN_RECOVERY_CODES_SUBJECT = "Your dashboard recovery codes were replaced";
export const ADMIN_RECOVERY_CODE_USED_SUBJECT = "A recovery code was used to sign in";
export const ADMIN_CODE_GUESSING_SUBJECT = "Someone is guessing codes on your dashboard";

/**
 * A timestamp the owner can check against their own memory.
 *
 * UTC, and labelled as such. The server does not know what time zone the
 * owner is in — nothing in the environment says, and guessing from the
 * browser would mean trusting the very request this email exists to question.
 * A time that is unambiguous and occasionally needs mental arithmetic beats
 * one that is friendly and might be wrong by hours.
 */
function stamp(when: Date): string {
  return `${new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(when)} UTC`;
}

export type AdminNoticeContext = {
  name: string;
  /** "Chrome on macOS", from the user agent. */
  device: string;
  when: Date;
};

/**
 * Sent when the dashboard is signed in to from a browser it has not seen.
 *
 * The whole value of this message is that it arrives when the owner did not
 * do it, so it says what happened and what to do about it, and asks nothing.
 * There is no "this was me" button: a link that dismisses a security warning
 * is a link worth sending to the owner by someone else.
 */
export function adminNewDeviceMessage(to: string, context: AdminNoticeContext): MailMessage {
  const brand = env.APP_NAME;
  const device = escapeHtml(context.device);
  const when = stamp(context.when);

  return {
    to,
    subject: ADMIN_NEW_DEVICE_SUBJECT,
    html: layout({
      preheader: `${context.device} signed in to the dashboard.`,
      heading: ADMIN_NEW_DEVICE_SUBJECT,
      body: `Hi ${escapeHtml(context.name)}, someone signed in to the ${escapeHtml(brand)} dashboard from a device we had not seen before.<br><br><strong>When:</strong> ${escapeHtml(when)}<br><strong>Device:</strong> ${device}`,
      action: "Change your password",
      url: `${env.CLIENT_ORIGIN}/admin/login`,
      smallprint: "If this was you, there is nothing to do.",
      footer: `If it wasn&rsquo;t you, change your dashboard password now and take a new set of recovery codes. Whoever signed in had both your password and a code.`,
    }),
    text: plain([
      `Hi ${context.name},`,
      `Someone signed in to the ${brand} dashboard from a device we had not seen before.`,
      `When: ${when}`,
      `Device: ${context.device}`,
      "If this was you, there is nothing to do.",
      "If it wasn't you, change your dashboard password now and take a new set of recovery codes. Whoever signed in had both your password and a code.",
      `${env.CLIENT_ORIGIN}/admin/login`,
    ]),
  };
}

/** Sent after the dashboard password changes, to whoever owns the address. */
export function adminPasswordChangedMessage(
  to: string,
  context: AdminNoticeContext,
): MailMessage {
  const brand = env.APP_NAME;
  const device = escapeHtml(context.device);
  const when = stamp(context.when);

  return {
    to,
    subject: ADMIN_PASSWORD_CHANGED_SUBJECT,
    html: layout({
      preheader: "The password for your dashboard was changed.",
      heading: ADMIN_PASSWORD_CHANGED_SUBJECT,
      body: `Hi ${escapeHtml(context.name)}, the password for your ${escapeHtml(brand)} dashboard was changed.<br><br><strong>When:</strong> ${escapeHtml(when)}<br><strong>Device:</strong> ${device}<br><br>Every other dashboard session has been signed out.`,
      action: "Go to the dashboard",
      url: `${env.CLIENT_ORIGIN}/admin/login`,
      smallprint: "If this was you, there is nothing to do.",
      footer: `If it wasn&rsquo;t you, whoever changed it had your old password and a code from your authenticator app. Use a recovery code to sign in and change it back.`,
    }),
    text: plain([
      `Hi ${context.name},`,
      `The password for your ${brand} dashboard was changed.`,
      `When: ${when}`,
      `Device: ${context.device}`,
      "Every other dashboard session has been signed out.",
      "If this was you, there is nothing to do.",
      "If it wasn't you, whoever changed it had your old password and a code from your authenticator app. Use a recovery code to sign in and change it back.",
      `${env.CLIENT_ORIGIN}/admin/login`,
    ]),
  };
}

export const ADMIN_CODE_LOCK_SUBJECT = "Too many wrong codes on your dashboard";

/**
 * Sent when the account actions lock themselves.
 *
 * Reaching this takes a working dashboard session *and* five wrong codes,
 * which together is either the owner having a very bad day with their phone or
 * somebody else sitting in their session. The message is written for the
 * second case, because that is the one worth waking up for.
 */
export function adminCodeLockMessage(to: string, context: AdminNoticeContext): MailMessage {
  const brand = env.APP_NAME;
  const device = escapeHtml(context.device);
  const when = stamp(context.when);

  return {
    to,
    subject: ADMIN_CODE_LOCK_SUBJECT,
    html: layout({
      preheader: "Five wrong codes in a row. That session has been signed out.",
      heading: ADMIN_CODE_LOCK_SUBJECT,
      body: `Hi ${escapeHtml(context.name)}, someone signed in to the ${escapeHtml(brand)} dashboard got five codes wrong in a row while trying to change your account&rsquo;s security settings.<br><br><strong>When:</strong> ${escapeHtml(when)}<br><strong>Device:</strong> ${device}<br><br>That session has been signed out, and those settings are locked for 15 minutes.`,
      action: "Change your password",
      url: `${env.CLIENT_ORIGIN}/admin/login`,
      smallprint: "If this was you fumbling your phone, sign in again in 15 minutes.",
      footer: `If it wasn&rsquo;t you, somebody had a signed-in dashboard session. Change your password, take a new set of recovery codes, and sign every other session out.`,
    }),
    text: plain([
      `Hi ${context.name},`,
      `Someone signed in to the ${brand} dashboard got five codes wrong in a row while trying to change your account's security settings.`,
      `When: ${when}`,
      `Device: ${context.device}`,
      "That session has been signed out, and those settings are locked for 15 minutes.",
      "If this was you fumbling your phone, sign in again in 15 minutes.",
      "If it wasn't you, somebody had a signed-in dashboard session. Change your password, take a new set of recovery codes, and sign every other session out.",
      `${env.CLIENT_ORIGIN}/admin/login`,
    ]),
  };
}

export function verifyEmailUrl(token: string): string {
  return `${env.CLIENT_ORIGIN}/verify-email?token=${encodeURIComponent(token)}`;
}

export function resetPasswordUrl(token: string): string {
  return `${env.CLIENT_ORIGIN}/reset-password?token=${encodeURIComponent(token)}`;
}

/* -- the four warnings about the account itself --------------------------- */

/**
 * Sent when the authenticator app moves to a new phone.
 *
 * The most dangerous change there is: whoever holds the new app can sign in
 * from now on, and the old one has stopped working. If the owner did not do
 * it, their password is gone too — the move asks for it — so the advice is
 * the command line, not a link.
 *
 * It carries no secret, no QR code and no code. There is nothing in here
 * worth stealing, which is the point: a warning that leaks what it warns
 * about is worse than none.
 */
export function adminTotpRotatedMessage(to: string, context: AdminNoticeContext): MailMessage {
  const brand = env.APP_NAME;
  const device = escapeHtml(context.device);
  const when = stamp(context.when);

  return {
    to,
    subject: ADMIN_TOTP_ROTATED_SUBJECT,
    html: layout({
      preheader: "The authenticator app for your dashboard was changed.",
      heading: ADMIN_TOTP_ROTATED_SUBJECT,
      body: `Hi ${escapeHtml(context.name)}, the authenticator app for your ${escapeHtml(brand)} dashboard was moved to a new one.<br><br><strong>When:</strong> ${escapeHtml(when)}<br><strong>Device:</strong> ${device}<br><br>Your old app no longer works, and every other dashboard session has been signed out. Your recovery codes are unchanged.`,
      action: "Go to the dashboard",
      url: `${env.CLIENT_ORIGIN}/admin/login`,
      smallprint: "If this was you, there is nothing to do.",
      footer: `If it wasn&rsquo;t you, whoever did it had your password and a code. Run <code>npm run admin:setup -- --reset</code> on the server to take the account back.`,
    }),
    text: plain([
      `Hi ${context.name},`,
      `The authenticator app for your ${brand} dashboard was moved to a new one.`,
      `When: ${when}`,
      `Device: ${context.device}`,
      "Your old app no longer works, and every other dashboard session has been signed out. Your recovery codes are unchanged.",
      "If this was you, there is nothing to do.",
      "If it wasn't you, whoever did it had your password and a code. Run `npm run admin:setup -- --reset` on the server to take the account back.",
    ]),
  };
}

/** Sent when the ten recovery codes are replaced. The codes are not in it. */
export function adminRecoveryCodesMessage(to: string, context: AdminNoticeContext): MailMessage {
  const brand = env.APP_NAME;
  const device = escapeHtml(context.device);
  const when = stamp(context.when);

  return {
    to,
    subject: ADMIN_RECOVERY_CODES_SUBJECT,
    html: layout({
      preheader: "A new set of dashboard recovery codes was issued.",
      heading: ADMIN_RECOVERY_CODES_SUBJECT,
      body: `Hi ${escapeHtml(context.name)}, a new set of recovery codes was issued for your ${escapeHtml(brand)} dashboard.<br><br><strong>When:</strong> ${escapeHtml(when)}<br><strong>Device:</strong> ${device}<br><br>Any list you wrote down before this has stopped working.`,
      action: "Go to the dashboard",
      url: `${env.CLIENT_ORIGIN}/admin/login`,
      smallprint: "The codes themselves are never sent by email.",
      footer: `If it wasn&rsquo;t you, whoever did it had your password and a code. Run <code>npm run admin:setup -- --reset</code> on the server to take the account back.`,
    }),
    text: plain([
      `Hi ${context.name},`,
      `A new set of recovery codes was issued for your ${brand} dashboard.`,
      `When: ${when}`,
      `Device: ${context.device}`,
      "Any list you wrote down before this has stopped working.",
      "The codes themselves are never sent by email.",
      "If it wasn't you, whoever did it had your password and a code. Run `npm run admin:setup -- --reset` on the server to take the account back.",
    ]),
  };
}

/**
 * Sent when a recovery code opens the dashboard.
 *
 * Worth its own message rather than folding into the new-device one. A
 * recovery code means the authenticator app was not available, which is
 * either a lost phone the owner knows about or someone working from a list
 * they should not have — and the owner is the only one who can tell which.
 */
export function adminRecoveryCodeUsedMessage(
  to: string,
  context: AdminNoticeContext & { codesLeft: number },
): MailMessage {
  const brand = env.APP_NAME;
  const device = escapeHtml(context.device);
  const when = stamp(context.when);
  const left = `${context.codesLeft} ${context.codesLeft === 1 ? "code" : "codes"} left`;

  return {
    to,
    subject: ADMIN_RECOVERY_CODE_USED_SUBJECT,
    html: layout({
      preheader: "A recovery code was used to open your dashboard.",
      heading: ADMIN_RECOVERY_CODE_USED_SUBJECT,
      body: `Hi ${escapeHtml(context.name)}, someone signed in to your ${escapeHtml(brand)} dashboard with a recovery code instead of the authenticator app.<br><br><strong>When:</strong> ${escapeHtml(when)}<br><strong>Device:</strong> ${device}<br><strong>Remaining:</strong> ${escapeHtml(left)}`,
      action: "Go to the dashboard",
      url: `${env.CLIENT_ORIGIN}/admin/login`,
      smallprint: "That code has been used up and will not work again.",
      footer: `If it wasn&rsquo;t you, change your dashboard password now and take a new set of recovery codes. Whoever signed in had both your password and a code from your list.`,
    }),
    text: plain([
      `Hi ${context.name},`,
      `Someone signed in to your ${brand} dashboard with a recovery code instead of the authenticator app.`,
      `When: ${when}`,
      `Device: ${context.device}`,
      `Remaining: ${left}`,
      "That code has been used up and will not work again.",
      "If it wasn't you, change your dashboard password now and take a new set of recovery codes. Whoever signed in had both your password and a code from your list.",
    ]),
  };
}

/**
 * Sent when a sign-in challenge dies on five wrong codes.
 *
 * What makes this worth an email: reaching the code step at all means the
 * password was right. So this is not "someone is knocking", it is "someone
 * has your password and is working on the second factor" — and the one thing
 * the owner can do about it is change the password before the guessing gets
 * lucky.
 *
 * Sent at most once an hour, because the alternative is a thousand emails
 * from one night of scripted guessing and an inbox that teaches its reader to
 * ignore this subject line.
 */
export function adminCodeGuessingMessage(to: string, context: AdminNoticeContext): MailMessage {
  const brand = env.APP_NAME;
  const device = escapeHtml(context.device);
  const when = stamp(context.when);

  return {
    to,
    subject: ADMIN_CODE_GUESSING_SUBJECT,
    html: layout({
      preheader: "Someone got your password right and is now guessing codes.",
      heading: ADMIN_CODE_GUESSING_SUBJECT,
      body: `Hi ${escapeHtml(context.name)}, someone signed in to your ${escapeHtml(brand)} dashboard with the right password and then got the authenticator code wrong five times.<br><br><strong>When:</strong> ${escapeHtml(when)}<br><strong>Device:</strong> ${device}<br><br>They did not get in &mdash; the attempt was stopped. But reaching that step means they had your password.`,
      action: "Change your password",
      url: `${env.CLIENT_ORIGIN}/admin/login`,
      smallprint: "If this was you mistyping, there is nothing to do.",
      footer: `If it wasn&rsquo;t you, change your dashboard password now. We will not send this warning again for another hour, however many attempts there are.`,
    }),
    text: plain([
      `Hi ${context.name},`,
      `Someone signed in to your ${brand} dashboard with the right password and then got the authenticator code wrong five times.`,
      `When: ${when}`,
      `Device: ${context.device}`,
      "They did not get in - the attempt was stopped. But reaching that step means they had your password.",
      "If this was you mistyping, there is nothing to do.",
      "If it wasn't you, change your dashboard password now.",
      "We will not send this warning again for another hour, however many attempts there are.",
      `${env.CLIENT_ORIGIN}/admin/login`,
    ]),
  };
}
