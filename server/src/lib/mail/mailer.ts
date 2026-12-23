import nodemailer, { type Transporter } from "nodemailer";
import { env, MAIL_TO_CONSOLE } from "../../config/env.js";
import { afterResponse } from "../after-response.js";

/** One message, already rendered. The templates decide what is in it. */
export type MailMessage = {
  to: string;
  subject: string;
  html: string;
  /**
   * The plain-text alternative, never optional. Some clients show it instead
   * of the HTML, and a message with no text part scores as spam.
   */
  text: string;
};

/**
 * The seam everything goes through, and the one the tests replace.
 *
 * Narrow on purpose: four fields in, nothing out. Nothing above this line
 * knows about SMTP, and nothing below it knows what a verification link is.
 */
export type Mailer = {
  send(message: MailMessage): Promise<void>;
};

/**
 * Hides most of an address.
 *
 * Log lines outlive the request and are read by people who have no business
 * knowing who signed up. The domain stays because that is the part worth
 * having when mail to one provider starts bouncing.
 */
export function maskEmail(address: string): string {
  const at = address.lastIndexOf("@");
  if (at <= 0) return "***";
  const local = address.slice(0, at);
  const domain = address.slice(at);
  return `${local[0] ?? ""}***${domain}`;
}

/**
 * Masks every address inside a string.
 *
 * SMTP errors quote the envelope back at you — "550 5.1.1 <someone@example.com>
 * does not exist" — so masking the recipient we passed in is not enough. This
 * catches whatever the provider put in its own wording too.
 */
export function redactEmails(text: string): string {
  return text.replace(/[^\s<>@,;:"]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (address) =>
    maskEmail(address),
  );
}

/**
 * The real transport.
 *
 * Both halves of the TLS story are spelled out here rather than left to
 * defaults: `secure` is implicit TLS on 465, and `requireTLS` makes STARTTLS
 * on 587 mandatory, so a server that declines to upgrade is an error instead
 * of a plaintext send carrying the SMTP password. env.ts refuses to start if
 * the port and the flag disagree.
 */
function smtpTransport(): Transporter {
  const secure = env.SMTP_SECURE === "true";

  return nodemailer.createTransport({
    host: env.SMTP_HOST ?? "",
    port: env.SMTP_PORT ?? (secure ? 465 : 587),
    secure,
    // Only meaningful on the STARTTLS port; harmless on 465, which is already
    // encrypted before the first command.
    requireTLS: !secure,
    auth: { user: env.SMTP_USER ?? "", pass: env.SMTP_PASS ?? "" },
  });
}

function smtpMailer(): Mailer {
  // Built once: a transport holds a connection pool, and making one per
  // message would open a TCP and TLS handshake for every email.
  let transporter: Transporter | undefined;

  return {
    async send(message) {
      transporter ??= smtpTransport();
      await transporter.sendMail({
        from: env.MAIL_FROM ?? "",
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    },
  };
}

/** Pulls the first link out of the text part, for the console transport. */
function firstLink(text: string): string | undefined {
  return /https?:\/\/\S+/.exec(text)?.[0];
}

/**
 * Prints instead of sending, for development without an SMTP account.
 *
 * The link is the point: it is what someone walking through the flow needs,
 * and copying it out of the log is the whole substitute for an inbox. The body
 * is not printed — it is six hundred lines of table markup and it would bury
 * everything else in the terminal.
 */
function consoleMailer(): Mailer {
  return {
    send(message) {
      const link = firstLink(message.text);
      console.log(
        [
          "",
          "─── email (MAIL_TRANSPORT=console, not sent) ───",
          `  to:      ${message.to}`,
          `  subject: ${message.subject}`,
          ...(link ? [`  link:    ${link}`] : []),
          "────────────────────────────────────────────────",
          "",
        ].join("\n"),
      );
      return Promise.resolve();
    },
  };
}

/**
 * Sends nothing at all.
 *
 * The default under `npm test`, and the reason the suite cannot mail anybody:
 * the test `.env` carries working SMTP credentials, so a forgotten stub would
 * not fail — it would deliver. Same reasoning as the test-database guard in
 * tests/setup/test-env.ts. Tests that care about the contents install a
 * recording mailer with `setMailer`.
 */
function discardingMailer(): Mailer {
  return { send: () => Promise.resolve() };
}

function defaultMailer(): Mailer {
  if (env.NODE_ENV === "test") return discardingMailer();
  return MAIL_TO_CONSOLE ? consoleMailer() : smtpMailer();
}

let mailer: Mailer | null = null;

/** Replaces the mailer. Tests only; pass null to put the real one back. */
export function setMailer(next: Mailer | null): void {
  mailer = next;
}

/**
 * Sends one message, and throws if it could not be sent.
 *
 * Almost nothing should call this directly — see `sendInBackground`, which is
 * how every endpoint uses it. It is separate so that a future admin screen can
 * send something and be told whether it worked.
 */
export async function sendMail(message: MailMessage): Promise<void> {
  mailer ??= defaultMailer();
  await mailer.send(message);
}

/**
 * Sends and swallows the failure.
 *
 * Two rules, and both are about what the client is allowed to learn. A send
 * that fails must not change the answer — the token is already written and the
 * message may yet arrive on a retry, and "we have sent you a link" is the only
 * thing a stranger may be told either way. And the failure is logged with the
 * recipient masked, because a log line naming who asked for a password reset
 * is a list of this platform's students.
 */
export async function sendQuietly(label: string, message: MailMessage): Promise<void> {
  try {
    await sendMail(message);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(
      `Could not send the "${label}" email to ${maskEmail(message.to)}: ${redactEmails(reason)}`,
    );
  }
}

/** `sendQuietly`, started after the response and never waited for. */
export function sendInBackground(label: string, message: MailMessage): void {
  afterResponse(`mail:${label}`, () => sendQuietly(label, message));
}
