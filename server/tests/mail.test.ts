import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env, MAIL_TO_CONSOLE } from "../src/config/env.js";
import { longDate, money, stamp } from "../src/lib/mail/mail-format.js";
import { subjectLine } from "../src/lib/mail/mail-layout.js";
import {
  DEFAULT_MAIL_LANG,
  isMailLang,
  MAIL_LANG_HEADER,
  MAIL_LANGS,
  mailLangFrom,
  type MailLang,
} from "../src/lib/mail/mail-language.js";
import {
  adminCodeGuessingMessage,
  adminCodeLockMessage,
  adminNewDeviceMessage,
  adminPasswordChangedMessage,
  adminRecoveryCodesMessage,
  adminRecoveryCodeUsedMessage,
  adminTotpRotatedMessage,
  confirmEmailMessage,
  confirmEmailSubject,
  courseOpenedMessage,
  escapeHtml,
  resetPasswordMessage,
  resetPasswordSubject,
  resetPasswordUrl,
  transferNotFoundMessage,
  transferWaitingMessage,
  verifyEmailUrl,
} from "../src/lib/mail/mail-templates.js";
import { maskEmail, redactEmails } from "../src/lib/mail/mailer.js";
import { errorHandler } from "../src/middlewares/error-handler.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import { requireAuth } from "../src/middlewares/require-auth.js";
import { requireVerifiedEmail } from "../src/middlewares/require-verified-email.js";
import {
  clearFakeMailer,
  cookieHeader,
  cookieValue,
  errorOf,
  resetDatabase,
  settleEmail,
  useFakeMailer,
  VALID_PASSWORD,
} from "./setup/helpers.js";

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

/*
 * The messages, as the design stage left them.
 *
 * Two languages now, so almost everything here runs over both: a check that
 * only ever sees English would not notice an Arabic template that had lost
 * its direction, its words or its link.
 */

const URL_SAMPLE = "https://example.test/ar/verify-email?token=abc";

/** Every message there is, in one language, for the checks that hold for all. */
function everyMessage(lang: MailLang) {
  const when = new Date("2026-12-24T09:30:00Z");
  const notice = { name: "Mohamed", device: "Chrome on macOS", when, lang };

  return [
    confirmEmailMessage("nadia@example.com", { lang, url: URL_SAMPLE }),
    resetPasswordMessage("nadia@example.com", { lang, url: URL_SAMPLE }),
    courseOpenedMessage("nadia@example.com", {
      lang,
      amountCents: 400_000,
      orderNumber: 1052,
      method: "card",
      paidAt: when,
      url: "https://example.test/ar/learn",
    }),
    transferNotFoundMessage("nadia@example.com", {
      lang,
      amountCents: 400_000,
      orderNumber: 1052,
      url: "https://wa.me/201001234567",
    }),
    transferWaitingMessage("owner@example.com", {
      lang,
      amountCents: 400_000,
      orderNumber: 1052,
      studentEmail: "nadia@example.com",
      url: "https://example.test/admin/students",
    }),
    adminNewDeviceMessage("owner@example.com", notice),
    adminPasswordChangedMessage("owner@example.com", notice),
    adminTotpRotatedMessage("owner@example.com", notice),
    adminRecoveryCodesMessage("owner@example.com", notice),
    adminRecoveryCodeUsedMessage("owner@example.com", { ...notice, codesLeft: 7 }),
    adminCodeGuessingMessage("owner@example.com", notice),
    adminCodeLockMessage("owner@example.com", notice),
  ];
}

describe("every message", () => {
  for (const lang of MAIL_LANGS) {
    describe(`in ${lang}`, () => {
      it("carries a subject, an HTML part and a text part", () => {
        for (const message of everyMessage(lang)) {
          expect(message.subject.length).toBeGreaterThan(0);
          expect(message.html).toContain("<!doctype html>");
          expect(message.text.trim().length).toBeGreaterThan(0);
        }
      });

      /**
       * An inbox is not a browser. Gmail drops <style> blocks in some
       * clients, Outlook lays out with Word's engine, and an image that does
       * not load is a message that says nothing.
       */
      it("is tables and inline styles, with no stylesheet, image or script", () => {
        for (const message of everyMessage(lang)) {
          expect(message.html).toContain("<table");
          expect(message.html).not.toContain("<style");
          expect(message.html).not.toContain("<link");
          expect(message.html).not.toContain("<img");
          expect(message.html).not.toContain("<script");
          expect(message.html).not.toContain("class=");
        }
      });

      /**
       * Light only, said three ways.
       *
       * Without this a client applies its own dark filter by guesswork, and
       * a green header with a cream button comes out as black on black.
       */
      it("asks every client to leave the colours alone", () => {
        for (const message of everyMessage(lang)) {
          expect(message.html).toContain('name="color-scheme" content="light only"');
          expect(message.html).toContain('name="supported-color-schemes" content="light"');
        }
      });

      /** The green top is a cell with a background colour, never a picture. */
      it("paints the green top with a background colour", () => {
        for (const message of everyMessage(lang)) {
          expect(message.html).toContain("background:#006239");
        }
      });

      it("is 600 wide and no wider", () => {
        for (const message of everyMessage(lang)) {
          expect(message.html).toContain('width="600"');
          expect(message.html).toContain("max-width:600px");
        }
      });

      it("puts its link in the text part as well, on a line of its own", () => {
        for (const message of everyMessage(lang)) {
          const link = /https?:\/\/\S+/.exec(message.text)?.[0];
          expect(link).toBeDefined();
          expect(message.html).toContain(link ?? "never");
        }
      });

      it("hides a preheader for the line beside the subject", () => {
        for (const message of everyMessage(lang)) {
          expect(message.html).toContain("display:none;max-height:0");
        }
      });

      it("never carries a line break into a subject", () => {
        for (const message of everyMessage(lang)) {
          expect(message.subject).not.toMatch(/[\r\n]/);
        }
      });

      /**
       * The owner's name as it is written in this language. The server
       * carries one `APP_NAME` and the design writes two, because a name in
       * Arabic is not a transliteration of itself.
       */
      it("names the owner in the language of the message", () => {
        const brand = lang === "ar" ? "محمد فايد" : "Mohamed Fayed";
        for (const message of everyMessage(lang)) {
          expect(message.html).toContain(brand);
        }
      });
    });
  }
});

/*
 * Right to left, done properly.
 *
 * Not `dir` on one element and a hope: Outlook and several webmail clients
 * lay a table out left to right whatever the body says, so the direction is
 * on the document, the body and every table, and every cell carries its own
 * alignment.
 */
describe("an Arabic message", () => {
  it("sets the direction on the document, the body and every table", () => {
    for (const message of everyMessage("ar")) {
      expect(message.html).toContain('<html lang="ar" dir="rtl">');
      expect(message.html).toContain('<body dir="rtl"');
      const tables = message.html.match(/<table[^>]*>/g) ?? [];
      expect(tables.length).toBeGreaterThan(2);
      // The outermost pair are the page wrapper and are centred by `align`;
      // every table that holds words states its direction.
      const withoutDir = tables.filter((tag) => !tag.includes('dir="rtl"'));
      expect(withoutDir.every((tag) => tag.includes('width="100%"') || tag.includes("role="))).toBe(
        true,
      );
    }
  });

  it("aligns every cell that holds words, rather than leaving it to the client", () => {
    for (const message of everyMessage("ar")) {
      const cells = message.html.match(/<td[^>]*>/g) ?? [];
      for (const cell of cells) {
        const aligned =
          cell.includes("text-align:right") ||
          cell.includes('align="right"') ||
          cell.includes('align="left"') ||
          cell.includes('align="center"') ||
          // The button's cell holds a link, which carries its own alignment.
          cell.includes("border-radius:12px");
        expect(aligned, cell).toBe(true);
      }
    }
  });

  it("keeps addresses, codes and links the right way round", () => {
    const message = transferWaitingMessage("owner@example.com", {
      lang: "ar",
      amountCents: 400_000,
      orderNumber: 1052,
      studentEmail: "nadia@example.com",
      url: "https://example.test/admin/students",
    });

    // An address and an order number read left to right in an Arabic message;
    // reversed, a code is a different code.
    expect(message.html).toContain('<span dir="ltr">nadia@example.com</span>');
    expect(message.html).toContain('<span dir="ltr">1052</span>');
    expect(message.html).toContain('<a dir="ltr" href=');
    // The amount is Arabic prose and reads with the message.
    expect(message.html).toContain('<span dir="rtl">4,000 جنيه</span>');
  });

  it("writes Arabic, not English with Arabic punctuation", () => {
    for (const message of everyMessage("ar")) {
      expect(message.text).toMatch(/[\u0600-\u06FF]/);
      expect(message.subject).toMatch(/[\u0600-\u06FF]/);
    }
  });
});

describe("an English message", () => {
  it("is left to right throughout", () => {
    for (const message of everyMessage("en")) {
      expect(message.html).toContain('<html lang="en" dir="ltr">');
      expect(message.html).toContain('<body dir="ltr"');
      expect(message.html).not.toContain('dir="rtl"');
    }
  });

  it("writes English", () => {
    for (const message of everyMessage("en")) {
      expect(message.text).not.toMatch(/[\u0600-\u06FF]/);
      expect(message.subject).not.toMatch(/[\u0600-\u06FF]/);
    }
  });
});

/*
 * Escaping and subjects.
 *
 * Every value that reaches a message came from somewhere — a form, a user
 * agent, a field in the dashboard — so none of them is assumed safe.
 */
describe("values that are trying to be something else", () => {
  const nasty = '<img src=x onerror="alert(1)">';

  it("escapes markup in a reason the owner typed", () => {
    const message = transferNotFoundMessage("a@b.com", {
      lang: "ar",
      amountCents: 100,
      orderNumber: 1,
      reason: nasty,
      url: "https://wa.me/20100",
    });

    expect(message.html).not.toContain("<img");
    expect(message.html).toContain("&lt;img");
    expect(message.html).not.toContain('onerror="alert(1)"');
  });

  it("escapes markup in a device string and a student's address", () => {
    const device = adminNewDeviceMessage("a@b.com", {
      name: "x",
      device: nasty,
      when: new Date(),
    });
    expect(device.html).not.toContain("<img");
    expect(device.html).toContain("&lt;img");

    const waiting = transferWaitingMessage("a@b.com", {
      lang: "ar",
      amountCents: 100,
      orderNumber: 1,
      studentEmail: nasty,
      url: "https://example.test",
    });
    expect(waiting.html).not.toContain("<img");
  });

  it("escapes every character HTML cares about", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
    // The ampersand first, or the escapes get escaped.
    expect(escapeHtml("&lt;")).toBe("&amp;lt;");
  });

  /**
   * A newline in a header is header injection: everything after it is read
   * as another header, so a value with one in it could add a `Bcc:`.
   */
  it("takes every kind of line break out of a subject", () => {
    expect(subjectLine("Order\r\n1052")).toBe("Order 1052");
    expect(subjectLine("a\nb\tc")).toBe("a b c");
    expect(subjectLine("a\u2028b")).toBe("a b");
    expect(subjectLine("  spaced   out  ")).toBe("spaced out");
  });
});

describe("the student's two", () => {
  /**
   * No greeting by name, in either language.
   *
   * The design has none, and signing up here takes an address and a password
   * and nothing else — so for all but the Google accounts there is no name,
   * and "Hi sara.ali@gmail.com," reads as a machine working through a list.
   */
  it("starts with its sentence rather than a greeting", () => {
    for (const lang of MAIL_LANGS) {
      for (const message of [
        confirmEmailMessage("sara.ali@example.com", { lang, url: URL_SAMPLE }),
        resetPasswordMessage("sara.ali@example.com", { lang, url: URL_SAMPLE }),
      ]) {
        expect(message.html).not.toContain("Hi ");
        expect(message.text).not.toContain("Hi ");
        expect(message.text).not.toMatch(/^\s*,/);
        // The address is who it is *to*, not what it calls them.
        expect(message.html).not.toContain("Hi sara.ali@example.com");
      }
    }
  });

  it("uses the subject the design gives it, in each language", () => {
    expect(confirmEmailSubject("ar")).toBe("أكد إيميلك");
    expect(confirmEmailSubject("en")).toBe("Confirm your email");
    expect(resetPasswordSubject("ar")).toBe("غيّر كلمة السر");
    expect(resetPasswordSubject("en")).toBe("Choose a new password");
  });

  it("still says how long each link lasts", () => {
    expect(confirmEmailMessage("a@b.com", { lang: "en", url: URL_SAMPLE }).html).toContain(
      "24 hours",
    );
    expect(confirmEmailMessage("a@b.com", { lang: "ar", url: URL_SAMPLE }).html).toContain(
      "24 ساعة",
    );
    expect(resetPasswordMessage("a@b.com", { lang: "en", url: URL_SAMPLE }).html).toContain(
      "30 minutes",
    );
    expect(resetPasswordMessage("a@b.com", { lang: "ar", url: URL_SAMPLE }).html).toContain(
      "30 دقيقة",
    );
  });

  /** A link in an Arabic email that lands on an English page failed at the last step. */
  it("builds a link that opens the page in the message's own language", () => {
    expect(verifyEmailUrl("tok en", "ar")).toBe(
      `${env.CLIENT_ORIGIN}/ar/verify-email?token=tok%20en`,
    );
    expect(verifyEmailUrl("tok en", "en")).toBe(
      `${env.CLIENT_ORIGIN}/en/verify-email?token=tok%20en`,
    );
    expect(resetPasswordUrl("t", "en")).toBe(`${env.CLIENT_ORIGIN}/en/reset-password?token=t`);
    // Arabic when nobody says otherwise.
    expect(resetPasswordUrl("t")).toBe(`${env.CLIENT_ORIGIN}/ar/reset-password?token=t`);
  });
});

/*
 * The owner's seven security notices.
 *
 * PAGES.md counts six; there are seven in the code, and the seventh — the
 * lock on the account actions — is as much worth an email as the rest. All
 * seven were moved, and this is the list.
 */
describe("the owner's security notices", () => {
  const when = new Date("2026-12-24T09:30:00Z");
  const context = { name: "Mohamed", device: "Chrome on macOS", when };

  const notices = {
    newDevice: adminNewDeviceMessage("owner@example.com", context),
    passwordChanged: adminPasswordChangedMessage("owner@example.com", context),
    totpRotated: adminTotpRotatedMessage("owner@example.com", context),
    recoveryCodes: adminRecoveryCodesMessage("owner@example.com", context),
    recoveryCodeUsed: adminRecoveryCodeUsedMessage("owner@example.com", {
      ...context,
      codesLeft: 7,
    }),
    codeGuessing: adminCodeGuessingMessage("owner@example.com", context),
    codeLock: adminCodeLockMessage("owner@example.com", context),
  };

  it("is seven of them, all in Arabic", () => {
    const all = Object.values(notices);
    expect(all).toHaveLength(7);
    for (const message of all) {
      expect(message.html).toContain('dir="rtl"');
      expect(message.subject).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("says when and from what device, every time", () => {
    for (const message of Object.values(notices)) {
      expect(message.html).toContain("الوقت");
      expect(message.html).toContain("الجهاز");
      expect(message.html).toContain("Chrome on macOS");
      expect(message.html).toContain(stamp(when, "ar"));
      // And in the text part too, for a client that shows only that.
      expect(message.text).toContain("Chrome on macOS");
    }
  });

  it("points at the dashboard and nowhere else", () => {
    for (const message of Object.values(notices)) {
      expect(message.html).toContain(`${env.CLIENT_ORIGIN}/admin/login`);
    }
  });

  /** A warning that leaks what it warns about is worse than none. */
  it("never carries a code, a secret or a recovery list", () => {
    for (const message of Object.values(notices)) {
      // The text part, not the HTML: the HTML is full of #006239 and the
      // like, and a six-digit colour is not a six-digit code.
      expect(message.text).not.toMatch(/\b[0-9]{6}\b/);
      expect(message.text.toLowerCase()).not.toContain("otpauth");
      expect(message.html.toLowerCase()).not.toContain("otpauth");
      expect(message.text.toLowerCase()).not.toContain("secret");
    }
  });

  /**
   * The device is a Latin string in an Arabic message and says so; the
   * timestamp is Arabic prose with numbers in it and does not.
   */
  it("marks the device left to right and leaves the time alone", () => {
    expect(notices.newDevice.html).toContain('<span dir="ltr">Chrome on macOS</span>');
    expect(notices.newDevice.html).toContain(`<span dir="rtl">${stamp(when, "ar")}</span>`);
  });

  it("keeps every fact the old English ones carried", () => {
    // Signed out of everything else.
    expect(notices.passwordChanged.html).toContain("كل الجلسات التانية");
    // The old app stopped working, and the recovery codes did not change.
    expect(notices.totpRotated.html).toContain("التطبيق القديم");
    expect(notices.totpRotated.html).toContain("أكواد الاسترجاع زي ما هي");
    // The written-down list stopped working, and codes are never emailed.
    expect(notices.recoveryCodes.html).toContain("بقت مش شغالة");
    expect(notices.recoveryCodes.html).toContain("عمرها ما بتتبعت في إيميل");
    // How many are left, and that this one is spent.
    expect(notices.recoveryCodeUsed.html).toContain("الباقي");
    expect(notices.recoveryCodeUsed.html).toContain("فاضل 7 أكواد");
    expect(notices.recoveryCodeUsed.html).toContain("اتستهلك");
    // They did not get in, but they had the password.
    expect(notices.codeGuessing.html).toContain("ما دخلش");
    expect(notices.codeGuessing.html).toContain("كلمة السر كانت معاه");
    // And it will not be repeated for an hour.
    expect(notices.codeGuessing.html).toContain("قبل ساعة");
    // Signed out, and locked for fifteen minutes.
    expect(notices.codeLock.html).toContain("الجلسة دي اتقفلت");
    expect(notices.codeLock.html).toContain("15 دقيقة");
    // Nothing to do if it was you.
    expect(notices.newDevice.html).toContain("مفيش حاجة تعملها");
  });

  it("names the command that takes the account back, as a command", () => {
    expect(notices.totpRotated.html).toContain("<code>npm run admin:setup -- --reset</code>");
    // And in the text part without the markup.
    expect(notices.totpRotated.text).toContain("`npm run admin:setup -- --reset`");
    expect(notices.totpRotated.text).not.toContain("<code>");
  });

  /** Arabic does not count the way English does, so the last one gets its own sentence. */
  it("counts one code left in the singular", () => {
    const one = adminRecoveryCodeUsedMessage("a@b.com", { ...context, codesLeft: 1 });
    expect(one.html).toContain("فاضل كود واحد");
    expect(one.html).not.toContain("1 أكواد");
  });
});

/*
 * The three the payment stage sends.
 *
 * They take their values as typed arguments — piastres, a Date, a number —
 * rather than strings somebody else formatted, so two messages about one
 * payment cannot disagree.
 *
 * This block used to assert that nothing called them, which was true until
 * the payment stage and is the thing that stage was for. The rule it checks
 * now is the stronger one: each is sent from exactly **one** place. Scattering
 * `courseOpenedMessage` across a webhook, a return page and an admin action
 * is how a student ends up with three receipts for one payment, or with one
 * that says something the others do not — and every one of those callers is a
 * path that has to be got right separately.
 */
describe("the three the payment stage sends", () => {
  it("is called from exactly one place, which decides for all of them", async () => {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const run = promisify(execFile);

    const names = ["courseOpenedMessage", "transferNotFoundMessage", "transferWaitingMessage"];
    for (const name of names) {
      const { stdout } = await run("grep", ["-rl", name, "src"]).catch(
        (error: { stdout?: string }) => ({ stdout: error.stdout ?? "" }),
      );
      const files = stdout.split("\n").filter((line) => line !== "").sort();
      // Where it is defined, and the one file that sends it.
      expect(files, name).toEqual([
        "src/lib/mail/mail-templates.ts",
        "src/lib/payments/payment-mail.ts",
      ]);
    }
  });

  it("is sent only after the money is settled, never inside the transaction", async () => {
    const { readFile } = await import("node:fs/promises");
    const sender = await readFile("src/lib/payments/payment-mail.ts", "utf8");

    /*
     * A guard on the shape of the one sender, not on its behaviour.
     *
     * An email inside a database transaction holds the transaction open for
     * as long as somebody else's SMTP server feels like taking, and a
     * failure rolls back a payment that really was taken. The rule is that
     * this file never opens one — it is handed an already-settled outcome
     * and reads what it needs.
     */
    expect(sender).not.toContain("$transaction");
    // And it swallows its own failures rather than letting them travel back
    // to a caller that has already committed.
    expect(sender).toContain("sendQuietly");
  });

  it("writes the receipt from the numbers it was handed", () => {
    const paidAt = new Date("2026-12-24T12:00:00Z");
    const message = courseOpenedMessage("nadia@example.com", {
      lang: "ar",
      amountCents: 400_000,
      orderNumber: 1052,
      method: "card",
      paidAt,
      url: "https://example.test/ar/learn",
    });

    expect(message.html).toContain("4,000 جنيه");
    expect(message.html).toContain("كارت");
    expect(message.html).toContain("1052");
    expect(message.html).toContain(longDate(paidAt, "ar"));
    // The same four lines in the text part.
    expect(message.text).toContain("المبلغ: 4,000 جنيه");
    expect(message.text).toContain("رقم الطلب: 1052");
  });

  it("gives the good news a taller top, as the design does", () => {
    const opened = courseOpenedMessage("a@b.com", {
      lang: "en",
      amountCents: 400_000,
      orderNumber: 1,
      method: "instapay",
      paidAt: new Date(),
      url: "https://example.test",
    });
    expect(opened.html).toContain("font-size:52px");
    expect(opened.html).toContain("padding:64px 30px 40px");

    const other = transferNotFoundMessage("a@b.com", {
      lang: "en",
      amountCents: 1,
      orderNumber: 1,
      url: "https://example.test",
    });
    expect(other.html).toContain("font-size:40px");
    expect(other.html).toContain("padding:38px 30px 30px");
  });

  it("falls back to the design's reason when the owner gave none", () => {
    const ar = transferNotFoundMessage("a@b.com", {
      lang: "ar",
      amountCents: 1,
      orderNumber: 1,
      url: "https://example.test",
    });
    expect(ar.html).toContain("التحويل ماوصلش");

    const given = transferNotFoundMessage("a@b.com", {
      lang: "ar",
      amountCents: 1,
      orderNumber: 1,
      reason: "الاسم مختلف",
      url: "https://example.test",
    });
    expect(given.html).toContain("الاسم مختلف");
    expect(given.html).not.toContain("التحويل ماوصلش");
  });

  it("writes money in Latin digits in both languages", () => {
    expect(money(400_000, "ar")).toBe("4,000 جنيه");
    expect(money(400_000, "en")).toBe("EGP 4,000");
    // Arabic-Indic digits would not match the price on the page.
    expect(money(400_000, "ar")).not.toMatch(/[\u0660-\u0669]/);
  });
});

/*
 * What hour these messages are written in.
 *
 * Cairo, read from the time zone database rather than added as an offset.
 * The cases that matter are either side of a day boundary: a payment taken
 * just after midnight in Cairo is late the previous evening in UTC, and a
 * receipt dated the day before is one a student cannot match against their
 * own bank app. Egypt is two hours ahead in winter and three in summer, so
 * both are here.
 */
describe("the clock in the messages", () => {
  /** 00:30 on 1 January 2026 in Cairo. In UTC it is still 31 December. */
  const winter = new Date("2025-12-31T22:30:00Z");
  /** 00:30 on 1 July 2026 in Cairo. In UTC it is still 30 June. */
  const summer = new Date("2026-06-30T21:30:00Z");

  it("dates a payment just after midnight by the Cairo day", () => {
    expect(longDate(winter, "en")).toBe("1 January 2026");
    expect(longDate(winter, "ar")).toBe("1 يناير 2026");
    expect(longDate(summer, "en")).toBe("1 July 2026");
    expect(longDate(summer, "ar")).toBe("1 يوليو 2026");
  });

  /**
   * Both instants are one hour apart in UTC and the same minute on a Cairo
   * clock. That is the whole proof: a fixed +02:00 cannot produce it, and
   * would have printed the summer one as 23:30 on 30 June.
   */
  it("follows the clocks, not a fixed offset", () => {
    expect(stamp(winter, "en")).toContain("1 January 2026");
    expect(stamp(winter, "en")).toContain("00:30");
    expect(stamp(summer, "en")).toContain("1 July 2026");
    expect(stamp(summer, "en")).toContain("00:30");
  });

  it("says which city's clock it is, in the message's language", () => {
    expect(stamp(winter, "en")).toMatch(/ Cairo time$/);
    expect(stamp(summer, "en")).toMatch(/ Cairo time$/);
    expect(stamp(winter, "ar")).toMatch(/ بتوقيت القاهرة$/);
    expect(stamp(summer, "ar")).toMatch(/ بتوقيت القاهرة$/);
    // And never the zone it used to be written in.
    expect(stamp(winter, "en")).not.toContain("UTC");
    expect(stamp(winter, "ar")).not.toContain("UTC");
  });

  it("carries that date into the receipt itself", () => {
    for (const [paidAt, date] of [
      [winter, "1 يناير 2026"],
      [summer, "1 يوليو 2026"],
    ] as const) {
      const message = courseOpenedMessage("nadia@example.com", {
        lang: "ar",
        amountCents: 400_000,
        orderNumber: 1052,
        method: "card",
        paidAt,
        url: "https://example.test/ar/learn",
      });
      expect(message.html).toContain(date);
      expect(message.text).toContain(date);
    }
  });
});

/*
 * Which language, and where it comes from.
 *
 * A header, on the requests that lead to an email. It changes the words and
 * the link, and nothing else: no database column, no change to what a route
 * accepts or answers, and nothing trusted to it.
 */
describe("choosing the language", () => {
  function reqWith(value: string | undefined) {
    return {
      get: (name: string) => (name === MAIL_LANG_HEADER ? value : undefined),
    } as unknown as Parameters<typeof mailLangFrom>[0];
  }

  it("takes ar or en from the header", () => {
    expect(mailLangFrom(reqWith("ar"))).toBe("ar");
    expect(mailLangFrom(reqWith("en"))).toBe("en");
  });

  it("is not fussy about case or stray spaces", () => {
    expect(mailLangFrom(reqWith("EN"))).toBe("en");
    expect(mailLangFrom(reqWith("  Ar  "))).toBe("ar");
  });

  it("falls back to Arabic for anything else", () => {
    expect(DEFAULT_MAIL_LANG).toBe("ar");
    for (const value of [undefined, "", "fr", "en-GB", "ar,en;q=0.9", "../../etc/passwd", "AR-EG"]) {
      expect(mailLangFrom(reqWith(value))).toBe("ar");
    }
  });

  it("recognises exactly the two", () => {
    expect(MAIL_LANGS).toEqual(["ar", "en"]);
    expect(isMailLang("ar")).toBe(true);
    expect(isMailLang("fr")).toBe(false);
    expect(isMailLang(null)).toBe(false);
  });
});

describe("the header, end to end", () => {
  async function signUpWith(header: string | null): Promise<string> {
    const call = request(app)
      .post("/api/auth/register")
      .send({ email: "sara@example.com", password: VALID_PASSWORD });
    if (header !== null) call.set(MAIL_LANG_HEADER, header);
    await call;
    await settleEmail();
    return "";
  }

  it("writes the confirmation in the language the visitor was reading", async () => {
    const mail = useFakeMailer();
    await signUpWith("en");

    const message = mail.last();
    expect(message?.subject).toBe("Confirm your email");
    expect(message?.html).toContain('dir="ltr"');
    // And the link opens the English page.
    expect(mail.link()).toContain("/en/verify-email");
  });

  it("writes Arabic when the header is absent", async () => {
    const mail = useFakeMailer();
    await signUpWith(null);

    expect(mail.last()?.subject).toBe("أكد إيميلك");
    expect(mail.link()).toContain("/ar/verify-email");
  });

  it("writes Arabic when the header is something else", async () => {
    const mail = useFakeMailer();
    await signUpWith("fr");

    expect(mail.last()?.subject).toBe("أكد إيميلك");
  });

  /** The header changes the words. It does not change the answer. */
  it("leaves what the route accepts and answers exactly as it was", async () => {
    useFakeMailer();
    const withHeader = await request(app)
      .post("/api/auth/register")
      .set(MAIL_LANG_HEADER, "en")
      .send({ email: "one@example.com", password: VALID_PASSWORD });
    await settleEmail();
    await resetDatabase();
    await resetRateLimits();

    const without = await request(app)
      .post("/api/auth/register")
      .send({ email: "one@example.com", password: VALID_PASSWORD });
    await settleEmail();

    expect(withHeader.status).toBe(without.status);
    expect(Object.keys(withHeader.body as object).sort()).toEqual(
      Object.keys(without.body as object).sort(),
    );
  });

  it("writes the password email in the language of the request too", async () => {
    const mail = useFakeMailer();
    await request(app)
      .post("/api/auth/register")
      .send({ email: "sara@example.com", password: VALID_PASSWORD });
    await settleEmail();

    await request(app)
      .post("/api/auth/forgot-password")
      .set(MAIL_LANG_HEADER, "en")
      .send({ email: "sara@example.com" });
    await settleEmail();

    expect(mail.last()?.subject).toBe("Choose a new password");
    expect(mail.link()).toContain("/en/reset-password");
  });
});

describe("keeping addresses out of the log", () => {
  it("masks all but the first letter", () => {
    expect(maskEmail("nadia@example.com")).toBe("n***@example.com");
    expect(maskEmail("a@b.co")).toBe("a***@b.co");
    expect(maskEmail("not-an-address")).toBe("***");
  });

  it("masks whatever the mail server quoted back at us", () => {
    const line = "550 5.1.1 <someone@example.com>: recipient rejected";
    expect(redactEmails(line)).toBe("550 5.1.1 <s***@example.com>: recipient rejected");
    expect(redactEmails(line)).not.toContain("someone@example.com");
  });
});

describe("the test run", () => {
  it("never reaches a real mail server", () => {
    // The guard that makes the suite safe to run with live SMTP credentials
    // in .env: in test the default mailer discards.
    expect(env.NODE_ENV).toBe("test");
    expect(MAIL_TO_CONSOLE).toBe(false);
  });
});

describe("requireVerifiedEmail", () => {
  /** The guard on a route of its own; nothing in the app mounts it yet. */
  const guarded = express();
  guarded.use(cookieParser());
  guarded.get("/guarded", requireAuth, requireVerifiedEmail, (_req, res) => {
    res.json({ ok: true });
  });
  guarded.use(errorHandler);

  async function signUp(): Promise<string> {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "sara@example.com", password: VALID_PASSWORD });
    await settleEmail();
    return cookieValue(res, "at") ?? "";
  }

  it("refuses an account whose address is not confirmed", async () => {
    useFakeMailer();
    const at = await signUp();

    const res = await request(guarded).get("/guarded").set("Cookie", cookieHeader({ at }));

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("EMAIL_NOT_VERIFIED");
  });

  it("lets them through the moment the address is confirmed", async () => {
    const mail = useFakeMailer();
    const at = await signUp();

    await request(app).post("/api/auth/verify-email").send({ token: mail.token() });

    // Same access token as before: the guard reads the database, so confirming
    // takes effect now rather than in fifteen minutes.
    const res = await request(guarded).get("/guarded").set("Cookie", cookieHeader({ at }));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("refuses anyone with no session", async () => {
    const res = await request(guarded).get("/guarded");
    expect(res.status).toBe(401);
  });
});
