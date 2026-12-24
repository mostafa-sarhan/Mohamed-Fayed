/**
 * Sending the three messages that were written and never sent.
 *
 * `courseOpenedMessage`, `transferNotFoundMessage` and `transferWaitingMessage`
 * have existed, tested, unsent, since the mail stage. This is the file that
 * calls them — and the only one, so there is one place that decides which
 * message a payment produces.
 *
 * **Always after the transaction, never inside it.** Every caller here is
 * already past its commit. An email is a network request to somebody else's
 * server: it is slow, it fails, and it must never be able to roll back money
 * that was taken. `sendQuietly` keeps that promise — it swallows its own
 * failure after logging it, so a payment is never undone by an SMTP timeout.
 */

import { PaymentProvider } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import type { MailLang } from "../mail/mail-language.js";
import { sendQuietly } from "../mail/mailer.js";
import {
  courseOpenedMessage,
  transferNotFoundMessage,
  transferWaitingMessage,
} from "../mail/mail-templates.js";
import { env } from "../../config/env.js";
import type { SettleOutcome } from "./settle.js";

function langOf(value: string): MailLang {
  return value === "en" ? "en" : "ar";
}

/** Where "Start the course" goes. */
function learnUrl(lang: MailLang): string {
  return `${env.CLIENT_ORIGIN}/${lang}/learn`;
}

/**
 * The owner's WhatsApp, as a link, for "send us the picture".
 *
 * Falls back to the site itself when the owner has not set a number: a
 * message telling somebody to get in touch has to point somewhere, and a
 * broken `wa.me/` link pointing at nothing is worse than the course page.
 */
async function whatsappUrl(lang: MailLang): Promise<string> {
  const settings = await prisma.siteSettings.findFirst({ select: { whatsappNumber: true } });
  const number = settings?.whatsappNumber?.replace(/[^\d]/gu, "") ?? "";
  if (number === "") return `${env.CLIENT_ORIGIN}/${lang}/course`;
  return `https://wa.me/${number}`;
}

/**
 * The receipt, after a payment has opened the course.
 *
 * Sent only for `opened`. A `recorded` outcome — a suspended student, or
 * somebody who was already enrolled — deliberately gets no receipt: telling
 * them "the course is yours" when it is not would be a lie, and the owner has
 * been told instead.
 */
export async function sendPaymentMail(outcome: SettleOutcome): Promise<void> {
  if (outcome.kind !== "opened") return;
  await sendReceipt(outcome.paymentId);
}

/**
 * The receipt for one payment, by id.
 *
 * Separate from `sendPaymentMail` for the sweep's sake: that job settles a
 * payment through `catchUp`, which does not hand back a `SettleOutcome`, and
 * inventing one to pass in here would mean writing a `userId` the caller does
 * not have. It reads what it needs from the row instead.
 *
 * Safe to call about a payment that is not paid: it reads `paidAt` and sends
 * nothing when there is none.
 */
export async function sendReceipt(paymentId: string): Promise<void> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      amountCents: true,
      orderNumber: true,
      paidAt: true,
      provider: true,
      lang: true,
      user: { select: { email: true } },
    },
  });
  if (payment === null || payment.paidAt === null) return;

  const lang = langOf(payment.lang);

  await sendQuietly(
    "course opened",
    courseOpenedMessage(payment.user.email, {
      lang,
      amountCents: payment.amountCents,
      orderNumber: payment.orderNumber,
      method: payment.provider === PaymentProvider.XPAY ? "card" : "instapay",
      paidAt: payment.paidAt,
      url: learnUrl(lang),
    }),
  );
}

/** "We cannot find the transfer." — the owner has refused an InstaPay request. */
export async function sendTransferNotFound(
  paymentId: string,
  reason: string | null,
): Promise<void> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      amountCents: true,
      orderNumber: true,
      lang: true,
      user: { select: { email: true } },
    },
  });
  if (payment === null) return;

  const lang = langOf(payment.lang);

  await sendQuietly(
    "transfer not found",
    transferNotFoundMessage(payment.user.email, {
      lang,
      amountCents: payment.amountCents,
      orderNumber: payment.orderNumber,
      ...(reason === null || reason.trim() === "" ? {} : { reason }),
      url: await whatsappUrl(lang),
    }),
  );
}

/**
 * "A transfer is waiting." — the owner's own copy, when a student says they paid.
 *
 * Goes to `OWNER_EMAIL`, in Arabic, like every other message the owner gets.
 * It carries the student's address because that is the thing he needs in
 * order to act on it.
 */
export async function sendTransferWaiting(paymentId: string): Promise<void> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      amountCents: true,
      orderNumber: true,
      user: { select: { email: true } },
    },
  });
  if (payment === null) return;

  await sendQuietly(
    "transfer waiting",
    transferWaitingMessage(env.OWNER_EMAIL, {
      lang: "ar",
      amountCents: payment.amountCents,
      orderNumber: payment.orderNumber,
      studentEmail: payment.user.email,
      url: `${env.CLIENT_ORIGIN}/ar/admin/payments`,
    }),
  );
}
