import { env } from "../../config/env.js";
import {
  escapeHtml,
  layout,
  plain,
  plainRows,
  subjectLine,
  type MailRow,
} from "./mail-layout.js";
import { longDate, methodName, money, orderNumber, stamp, type PaidBy } from "./mail-format.js";
import { DEFAULT_MAIL_LANG, type MailLang } from "./mail-language.js";
import { wordsFor } from "./mail-words.js";
import type { MailMessage } from "./mailer.js";

/**
 * Every message this platform sends, as functions.
 *
 * Each one takes an address, a language and whatever it has to say, and hands
 * back a subject, an HTML part and a plain-text part — in that language. The
 * shell they are built in, and why it is tables and inline styles, is in
 * ./mail-layout.ts; the words are in ./mail-words.ts.
 *
 * Three rules hold for all of them, and they are the ones worth checking in
 * review:
 *
 * 1. **Every value placed in the HTML is escaped.** Names, addresses, device
 *    strings and reasons all come from somewhere — a form, a user agent, the
 *    dashboard — and `escapeHtml` is applied where they go in, not where they
 *    came from.
 * 2. **Every subject goes through `subjectLine`.** A newline in a header is
 *    header injection, and a subject built from a value is a subject that
 *    could carry one.
 * 3. **Every message has a plain-text part in the same language**, built from
 *    the same words rather than stripped out of the HTML.
 */

export { escapeHtml } from "./mail-layout.js";

/* -- the student's two ----------------------------------------------------- */

/** What both link messages need. */
export type LinkContext = {
  lang: MailLang;
  /** The link, already built — see `verifyEmailUrl` and `resetPasswordUrl`. */
  url: string;
};

/**
 * "Confirm your email" — sent on sign-up and on a resend.
 *
 * **No greeting by name.** The approved design has none, and that is right
 * for this platform rather than an omission: signing up takes an address and
 * a password and nothing else, so for all but the Google accounts there is no
 * name to use, and "Hi sara.ali@gmail.com," reads as a machine that scraped a
 * list. The message simply begins with its sentence, in both languages.
 */
export function confirmEmailMessage(to: string, context: LinkContext): MailMessage {
  const w = wordsFor(context.lang).confirm;

  return {
    to,
    subject: subjectLine(w.subject),
    html: layout({
      lang: context.lang,
      preheader: escapeHtml(w.preheader),
      heading: escapeHtml(w.heading),
      body: escapeHtml(w.body),
      action: escapeHtml(w.action),
      url: context.url,
      smallprint: escapeHtml(w.smallprint),
      footer: escapeHtml(w.footer),
    }),
    text: plain([w.body, context.url, w.smallprint, w.footer]),
  };
}

/** "Choose a new password" — sent on a forgot-password request. */
export function resetPasswordMessage(to: string, context: LinkContext): MailMessage {
  const w = wordsFor(context.lang).reset;

  return {
    to,
    subject: subjectLine(w.subject),
    html: layout({
      lang: context.lang,
      preheader: escapeHtml(w.preheader),
      heading: escapeHtml(w.heading),
      body: escapeHtml(w.body),
      action: escapeHtml(w.action),
      url: context.url,
      smallprint: escapeHtml(w.smallprint),
      footer: escapeHtml(w.footer),
    }),
    text: plain([w.body, context.url, w.smallprint, w.footer]),
  };
}

/**
 * "You can now sign in with Google" — sent the first time Google is linked
 * to an account that had a password, because that password is now gone.
 *
 * Not a link message: there is no token in it and nothing to spend. It opens
 * the site, and the one thing it asks for — a new password — is behind the
 * ordinary "forgot password" the smallprint names, so the message itself
 * carries no way in. That matters: this goes to an address we have just this
 * moment decided belongs to whoever holds the Google account, and a
 * password-setting link in it would be a second credential posted to an
 * inbox over a decision that is seconds old.
 */
export function googleLinkedMessage(to: string, lang: MailLang): MailMessage {
  const w = wordsFor(lang).googleLinked;

  return {
    to,
    subject: subjectLine(w.subject),
    html: layout({
      lang,
      preheader: escapeHtml(w.preheader),
      heading: escapeHtml(w.heading),
      body: escapeHtml(w.body),
      action: escapeHtml(w.action),
      url: `${env.CLIENT_ORIGIN}/${lang}`,
      smallprint: escapeHtml(w.smallprint),
      footer: escapeHtml(w.footer),
    }),
    text: plain([w.body, `${env.CLIENT_ORIGIN}/${lang}`, w.smallprint, w.footer]),
  };
}

/* -- the links ------------------------------------------------------------- */

/**
 * Where a link points.
 *
 * `CLIENT_ORIGIN` and not the API's own address: these open a page, and the
 * page is what calls the endpoint. The language is in the path, so the page
 * opens in the language the message was written in — a link in an Arabic
 * email that lands on an English page is a link that failed at the last step.
 *
 * The token is encoded even though base64url has nothing in it that needs
 * encoding: the rule is to encode what goes in a query string, not to check
 * each time whether this one happens to be safe.
 */
export function verifyEmailUrl(token: string, lang: MailLang = DEFAULT_MAIL_LANG): string {
  return `${env.CLIENT_ORIGIN}/${lang}/verify-email?token=${encodeURIComponent(token)}`;
}

export function resetPasswordUrl(token: string, lang: MailLang = DEFAULT_MAIL_LANG): string {
  return `${env.CLIENT_ORIGIN}/${lang}/reset-password?token=${encodeURIComponent(token)}`;
}

/** The dashboard's front door, which every owner notice points at. */
function dashboardUrl(): string {
  return `${env.CLIENT_ORIGIN}/admin/login`;
}

/* -- the three the payments send ------------------------------------------- */

/*
 * Sent by `lib/payments/payment-mail.ts`, which is the only caller.
 *
 * They take their values as typed arguments — piastres, a Date, a number —
 * rather than strings somebody else formatted, so the receipt in the
 * student's copy and the owner's cannot disagree about how an amount is
 * written.
 */

export type ReceiptContext = {
  lang: MailLang;
  /** In piastres, as everything about money on this server is. */
  amountCents: number;
  orderNumber: number;
};

/** "The course is yours." — the receipt, sent when a payment opens the course. */
export function courseOpenedMessage(
  to: string,
  context: ReceiptContext & { method: PaidBy; paidAt: Date; url: string },
): MailMessage {
  const w = wordsFor(context.lang).opened;

  const rows: MailRow[] = [
    { label: w.rows.amount, value: money(context.amountCents, context.lang) },
    { label: w.rows.method, value: methodName(context.method, context.lang) },
    { label: w.rows.order, value: orderNumber(context.orderNumber), code: true },
    { label: w.rows.date, value: longDate(context.paidAt, context.lang) },
  ];

  return {
    to,
    subject: subjectLine(w.subject),
    html: layout({
      lang: context.lang,
      preheader: escapeHtml(w.preheader),
      heading: escapeHtml(w.heading),
      body: escapeHtml(w.body),
      rows,
      action: escapeHtml(w.action),
      url: context.url,
      smallprint: escapeHtml(w.smallprint),
      footer: escapeHtml(w.footer),
      // The one message that is good news, and the design gives it a taller
      // green top and a bigger heading to say so.
      celebrate: true,
    }),
    text: plain([w.body, plainRows(rows), context.url, w.footer]),
  };
}

/** "We cannot find the transfer." — sent when an InstaPay transfer is not there. */
export function transferNotFoundMessage(
  to: string,
  context: ReceiptContext & {
    /** Why, in the owner's words. Optional: the design's sample is the default. */
    reason?: string;
    /** Where to send the picture — the owner's WhatsApp. */
    url: string;
  },
): MailMessage {
  const w = wordsFor(context.lang).notFound;

  const rows: MailRow[] = [
    { label: w.rows.amount, value: money(context.amountCents, context.lang) },
    { label: w.rows.order, value: orderNumber(context.orderNumber), code: true },
    { label: w.rows.reason, value: context.reason ?? w.defaultReason },
  ];

  return {
    to,
    subject: subjectLine(w.subject),
    html: layout({
      lang: context.lang,
      preheader: escapeHtml(w.preheader),
      heading: escapeHtml(w.heading),
      body: escapeHtml(w.body),
      rows,
      action: escapeHtml(w.action),
      url: context.url,
      smallprint: escapeHtml(w.smallprint),
      footer: escapeHtml(w.footer),
    }),
    text: plain([w.body, plainRows(rows), context.url, w.footer]),
  };
}

/**
 * "A transfer is waiting." — the owner's copy, when a student says they paid.
 *
 * The only one of the three that goes to the owner rather than the student,
 * which is why it carries the student's address: it is the thing the owner
 * needs in order to act on it. Arabic by default, like every other message
 * the owner gets.
 */
export function transferWaitingMessage(
  to: string,
  context: ReceiptContext & { studentEmail: string; url: string },
): MailMessage {
  const w = wordsFor(context.lang).waiting;
  const amount = money(context.amountCents, context.lang);

  const rows: MailRow[] = [
    { label: w.rows.amount, value: amount },
    { label: w.rows.student, value: context.studentEmail, code: true },
    { label: w.rows.order, value: orderNumber(context.orderNumber), code: true },
  ];

  return {
    to,
    subject: subjectLine(w.subject),
    html: layout({
      lang: context.lang,
      preheader: escapeHtml(w.preheader(amount, context.studentEmail)),
      heading: escapeHtml(w.heading),
      body: escapeHtml(w.body),
      rows,
      action: escapeHtml(w.action),
      url: context.url,
      smallprint: escapeHtml(w.smallprint),
      footer: escapeHtml(w.footer),
    }),
    text: plain([w.body, plainRows(rows), context.url, w.footer]),
  };
}

/* -- the owner's security notices ------------------------------------------ */

/*
 * Seven of them, all in Arabic, all in the new design.
 *
 * Every fact the old English ones carried is still here: when, from what
 * device, what has changed as a result, what to do if it was not you, and —
 * for a recovery code — how many are left. What changed is the look and the
 * language, and that the facts are now a table rather than bold labels run
 * into a paragraph, which is what the design does with a receipt and reads
 * the same way here.
 *
 * None of them carries a secret. No code, no QR, no recovery list: a warning
 * that leaks what it warns about is worse than none. And none has a "this was
 * me" button — a link that dismisses a security warning is a link worth
 * sending to the owner by somebody else.
 *
 * Arabic, because the owner is one person and reads Arabic. `lang` is still a
 * parameter rather than a constant so these can be read in English in a test
 * and by whoever maintains them.
 */

export const OWNER_LANG: MailLang = "ar";

export type AdminNoticeContext = {
  /**
   * The owner's display name, and no longer printed anywhere.
   *
   * The old notices opened "Hi Mohamed,"; the new design has no greeting in
   * any message, so this has nothing left to do. It stays in the type on
   * purpose: dropping it would mean editing the seven call sites in the
   * three admin services, and this stage is allowed to change the mail code
   * and the two places that send the student's messages — not those. It is
   * one line to delete whenever somebody is in there for another reason.
   */
  name: string;
  /** "Chrome on macOS", from the user agent. */
  device: string;
  when: Date;
  /** Arabic unless a test asks otherwise; the owner is one person. */
  lang?: MailLang;
};

/**
 * The When and Device lines every notice carries.
 *
 * The device is marked left to right and the time is not, which is the way
 * round it looks like it should not be. "Chrome on macOS" is a Latin string
 * however the message reads, and in an Arabic cell it needs saying or the
 * punctuation in a longer one lands at the wrong end. The timestamp, in
 * Arabic, is Arabic prose with numbers in it — "24 ديسمبر 2026 في 9:30 ص" —
 * and forcing *that* left to right is what would take it apart.
 */
function noticeRows(context: AdminNoticeContext, lang: MailLang): MailRow[] {
  const w = wordsFor(lang).notice;
  return [
    { label: w.rows.when, value: stamp(context.when, lang) },
    { label: w.rows.device, value: context.device, code: true },
  ];
}

/** Everything a notice needs beyond its own words. */
function notice(
  to: string,
  context: AdminNoticeContext,
  parts: {
    subject: string;
    preheader: string;
    heading: string;
    body: string;
    action: string;
    rows: MailRow[];
    smallprint: string;
    /** Already escaped: the retake-the-account line carries a <code> element. */
    footerHtml: string;
    footerText: string;
  },
): MailMessage {
  const lang = context.lang ?? OWNER_LANG;

  return {
    to,
    subject: subjectLine(parts.subject),
    html: layout({
      lang,
      preheader: escapeHtml(parts.preheader),
      heading: escapeHtml(parts.heading),
      body: escapeHtml(parts.body),
      rows: parts.rows,
      action: escapeHtml(parts.action),
      url: dashboardUrl(),
      smallprint: escapeHtml(parts.smallprint),
      footer: parts.footerHtml,
    }),
    text: plain([parts.body, plainRows(parts.rows), parts.smallprint, parts.footerText, dashboardUrl()]),
  };
}

/** Sent when the dashboard is signed in to from a browser it has not seen. */
export function adminNewDeviceMessage(to: string, context: AdminNoticeContext): MailMessage {
  const lang = context.lang ?? OWNER_LANG;
  const w = wordsFor(lang);

  return notice(to, context, {
    subject: w.newDevice.subject,
    preheader: w.newDevice.preheader(context.device),
    heading: w.newDevice.heading,
    body: w.newDevice.body(w.brand),
    action: w.notice.changePassword,
    rows: noticeRows(context, lang),
    smallprint: w.notice.nothingToDo,
    footerHtml: escapeHtml(w.newDevice.footer),
    footerText: w.newDevice.footer,
  });
}

/** Sent after the dashboard password changes, to whoever owns the address. */
export function adminPasswordChangedMessage(
  to: string,
  context: AdminNoticeContext,
): MailMessage {
  const lang = context.lang ?? OWNER_LANG;
  const w = wordsFor(lang);

  return notice(to, context, {
    subject: w.passwordChanged.subject,
    preheader: w.passwordChanged.preheader,
    heading: w.passwordChanged.heading,
    body: w.passwordChanged.body(w.brand),
    action: w.notice.goToDashboard,
    rows: noticeRows(context, lang),
    smallprint: `${w.passwordChanged.smallprint} ${w.notice.nothingToDo}`,
    footerHtml: escapeHtml(w.passwordChanged.footer),
    footerText: w.passwordChanged.footer,
  });
}

/**
 * Sent when the authenticator app moves to a new phone.
 *
 * The most dangerous change there is: whoever holds the new app can sign in
 * from now on, and the old one has stopped working. If the owner did not do
 * it, their password is gone too — the move asks for it — so the advice is
 * the command line, not a link.
 */
export function adminTotpRotatedMessage(to: string, context: AdminNoticeContext): MailMessage {
  const lang = context.lang ?? OWNER_LANG;
  const w = wordsFor(lang);

  return notice(to, context, {
    subject: w.totpRotated.subject,
    preheader: w.totpRotated.preheader,
    heading: w.totpRotated.heading,
    body: w.totpRotated.body(w.brand),
    action: w.notice.goToDashboard,
    rows: noticeRows(context, lang),
    smallprint: `${w.totpRotated.smallprint} ${w.notice.nothingToDo}`,
    // Already HTML: the only sentence in these messages that is, because the
    // command it names is marked up rather than quoted.
    footerHtml: w.notice.retakeAccount,
    footerText: w.notice.retakeAccountText,
  });
}

/** Sent when the ten recovery codes are replaced. The codes are not in it. */
export function adminRecoveryCodesMessage(to: string, context: AdminNoticeContext): MailMessage {
  const lang = context.lang ?? OWNER_LANG;
  const w = wordsFor(lang);

  return notice(to, context, {
    subject: w.recoveryCodes.subject,
    preheader: w.recoveryCodes.preheader,
    heading: w.recoveryCodes.heading,
    body: w.recoveryCodes.body(w.brand),
    action: w.notice.goToDashboard,
    rows: noticeRows(context, lang),
    smallprint: w.recoveryCodes.smallprint,
    footerHtml: w.notice.retakeAccount,
    footerText: w.notice.retakeAccountText,
  });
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
  const lang = context.lang ?? OWNER_LANG;
  const w = wordsFor(lang);

  return notice(to, context, {
    subject: w.recoveryCodeUsed.subject,
    preheader: w.recoveryCodeUsed.preheader,
    heading: w.recoveryCodeUsed.heading,
    body: w.recoveryCodeUsed.body(w.brand),
    action: w.notice.goToDashboard,
    rows: [
      ...noticeRows(context, lang),
      { label: w.notice.rows.remaining, value: w.recoveryCodeUsed.left(context.codesLeft) },
    ],
    smallprint: w.recoveryCodeUsed.smallprint,
    footerHtml: escapeHtml(w.recoveryCodeUsed.footer),
    footerText: w.recoveryCodeUsed.footer,
  });
}

/**
 * Sent when a sign-in challenge dies on five wrong codes.
 *
 * What makes this worth an email: reaching the code step at all means the
 * password was right. So this is not "someone is knocking", it is "someone
 * has your password and is working on the second factor".
 *
 * Sent at most once an hour, because the alternative is a thousand emails
 * from one night of scripted guessing and an inbox that teaches its reader to
 * ignore this subject line.
 */
export function adminCodeGuessingMessage(to: string, context: AdminNoticeContext): MailMessage {
  const lang = context.lang ?? OWNER_LANG;
  const w = wordsFor(lang);

  return notice(to, context, {
    subject: w.codeGuessing.subject,
    preheader: w.codeGuessing.preheader,
    heading: w.codeGuessing.heading,
    body: w.codeGuessing.body(w.brand),
    action: w.notice.changePassword,
    rows: noticeRows(context, lang),
    smallprint: w.codeGuessing.smallprint,
    footerHtml: escapeHtml(w.codeGuessing.footer),
    footerText: w.codeGuessing.footer,
  });
}

/**
 * Sent when the account actions lock themselves.
 *
 * Reaching this takes a working dashboard session *and* five wrong codes,
 * which together is either the owner having a very bad day with their phone
 * or somebody else sitting in their session. The message is written for the
 * second case, because that is the one worth waking up for.
 */
export function adminCodeLockMessage(to: string, context: AdminNoticeContext): MailMessage {
  const lang = context.lang ?? OWNER_LANG;
  const w = wordsFor(lang);

  return notice(to, context, {
    subject: w.codeLock.subject,
    preheader: w.codeLock.preheader,
    heading: w.codeLock.heading,
    body: w.codeLock.body(w.brand),
    action: w.notice.changePassword,
    rows: noticeRows(context, lang),
    smallprint: w.codeLock.smallprint,
    footerHtml: escapeHtml(w.codeLock.footer),
    footerText: w.codeLock.footer,
  });
}

/* -- the subjects, for the tests and the call sites ------------------------ */

/**
 * The subject of each message, by language.
 *
 * Exported because the tests assert on them and because a caller that wants
 * to log "we sent the confirmation" should name the same thing the inbox
 * shows. They were constants before this stage and could not be, now that
 * there are two of each.
 */
export function confirmEmailSubject(lang: MailLang): string {
  return subjectLine(wordsFor(lang).confirm.subject);
}

export function resetPasswordSubject(lang: MailLang): string {
  return subjectLine(wordsFor(lang).reset.subject);
}
