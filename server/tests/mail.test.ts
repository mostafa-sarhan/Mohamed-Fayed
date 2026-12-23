import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env, MAIL_TO_CONSOLE } from "../src/config/env.js";
import {
  confirmEmailMessage,
  escapeHtml,
  resetPasswordMessage,
  resetPasswordUrl,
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

describe("the templates", () => {
  const context = { name: "Nadia Hassan", url: "https://example.test/verify-email?token=abc" };

  it("carries a subject, an HTML part and a text part", () => {
    for (const message of [
      confirmEmailMessage("nadia@example.com", context),
      resetPasswordMessage("nadia@example.com", context),
    ]) {
      expect(message.subject.length).toBeGreaterThan(0);
      expect(message.html).toContain("<!doctype html>");
      expect(message.text.length).toBeGreaterThan(0);
      // The link is in both, because a text client has no button to press.
      expect(message.html).toContain(context.url);
      expect(message.text).toContain(context.url);
    }
  });

  it("uses the subjects the stage asked for", () => {
    expect(confirmEmailMessage("a@b.com", context).subject).toBe("Confirm your email");
    expect(resetPasswordMessage("a@b.com", context).subject).toBe("Reset your password");
  });

  it("escapes the name, so a sign-up cannot write markup into an inbox", () => {
    const message = confirmEmailMessage("nadia@example.com", {
      ...context,
      name: '<img src=x onerror="alert(1)">',
    });

    expect(message.html).not.toContain("<img");
    expect(message.html).toContain("&lt;img");
    expect(message.html).not.toContain("onerror=\"alert(1)\"");
  });

  it("escapes every character HTML cares about", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
    // The ampersand first, or the escapes get escaped.
    expect(escapeHtml("&lt;")).toBe("&amp;lt;");
  });

  it("names the brand from the environment", () => {
    const message = confirmEmailMessage("a@b.com", context);
    expect(message.html).toContain(env.APP_NAME);
    expect(message.text).toContain(env.APP_NAME);
  });

  it("builds both links against the client origin", () => {
    expect(verifyEmailUrl("tok en")).toBe(`${env.CLIENT_ORIGIN}/verify-email?token=tok%20en`);
    expect(resetPasswordUrl("tok en")).toBe(`${env.CLIENT_ORIGIN}/reset-password?token=tok%20en`);
  });

  it("says how long each link lasts", () => {
    expect(confirmEmailMessage("a@b.com", context).html).toContain("24 hours");
    expect(resetPasswordMessage("a@b.com", context).html).toContain("30 minutes");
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
      .send({ name: "Sara", email: "sara@example.com", password: VALID_PASSWORD });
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
