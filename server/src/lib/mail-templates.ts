import { env } from "../config/env.js";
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
  /** The person's name, as they typed it. Untrusted — escaped on the way in. */
  name: string;
  /** The link, already built. */
  url: string;
};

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
  const name = escapeHtml(context.name);
  const brand = env.APP_NAME;

  return {
    to,
    subject: CONFIRM_EMAIL_SUBJECT,
    html: layout({
      preheader: "One click and you can enrol in the course.",
      heading: CONFIRM_EMAIL_SUBJECT,
      body: `Hi ${name}, thanks for creating an account. Confirm that this is your email address so you can enrol and receive your receipts.`,
      action: "Confirm email",
      url: context.url,
      smallprint: "This link works for 24 hours.",
      footer: `You&rsquo;re getting this because someone created an account with this address on ${escapeHtml(brand)}. If that wasn&rsquo;t you, ignore this email.`,
    }),
    text: plain([
      `Hi ${context.name},`,
      "Thanks for creating an account. Confirm that this is your email address so you can enrol and receive your receipts:",
      context.url,
      "This link works for 24 hours.",
      `You're getting this because someone created an account with this address on ${brand}. If that wasn't you, ignore this email.`,
    ]),
  };
}

/** "Reset your password" — sent on a forgot-password request. */
export function resetPasswordMessage(to: string, context: MailContext): MailMessage {
  const name = escapeHtml(context.name);

  return {
    to,
    subject: RESET_PASSWORD_SUBJECT,
    html: layout({
      preheader: "Choose a new password for your account.",
      heading: RESET_PASSWORD_SUBJECT,
      body: `Hi ${name}, we got a request to reset the password for your account. Press the button to choose a new one.`,
      action: "Choose a new password",
      url: context.url,
      smallprint:
        "This link works for 30 minutes and only once. After you change your password, you&rsquo;ll be signed out of all your devices.",
      footer:
        "If you didn&rsquo;t ask for this, ignore this email &mdash; your password stays the same.",
    }),
    text: plain([
      `Hi ${context.name},`,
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
export function verifyEmailUrl(token: string): string {
  return `${env.CLIENT_ORIGIN}/verify-email?token=${encodeURIComponent(token)}`;
}

export function resetPasswordUrl(token: string): string {
  return `${env.CLIENT_ORIGIN}/reset-password?token=${encodeURIComponent(token)}`;
}
