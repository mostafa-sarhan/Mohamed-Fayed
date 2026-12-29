import { Role, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { setGoogleVerifier } from "../src/lib/auth/google.js";
import { MAIL_LANG_HEADER } from "../src/lib/mail/mail-language.js";
import { RATE_LIMITS, resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  clearFakeMailer,
  cookieValue,
  createUser,
  errorOf,
  fakeGoogleVerifier,
  resetDatabase,
  setRegistrationOpen,
  settleEmail,
  useFakeMailer,
  userOf,
  VALID_PASSWORD,
} from "./setup/helpers.js";
import { wordsFor } from "../src/lib/mail/mail-words.js";

const CREDENTIAL = "a-google-id-token";

/** Says what Google would have said, then posts a credential. */
function googleSignIn(
  identity: { sub: string; email: string; name?: string | null; picture?: string | null },
  credential = CREDENTIAL,
) {
  setGoogleVerifier(fakeGoogleVerifier(identity));
  return request(app).post("/api/auth/google").send({ credential });
}

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
});

afterEach(async () => {
  // The messages this route may send go out after the answer; a test that
  // ends without waiting leaves one landing in the next test's mailbox.
  await settleEmail();
  clearFakeMailer();
  // Back to the real verifier, so a test that forgets to set one fails loudly
  // rather than borrowing the last test's answer.
  setGoogleVerifier(null);
});

describe("POST /api/auth/google", () => {
  it("creates a student whose email is already verified", async () => {
    const res = await googleSignIn({
      sub: "google-1",
      email: "Nadia@Example.com",
      name: "Nadia Hassan",
      picture: "https://lh3.googleusercontent.com/a/nadia",
    });

    expect(res.status).toBe(200);
    expect(userOf(res)).toMatchObject({
      name: "Nadia Hassan",
      email: "nadia@example.com",
      role: "STUDENT",
      emailVerified: true,
      avatarUrl: "https://lh3.googleusercontent.com/a/nadia",
    });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: "nadia@example.com" } });
    expect(user.googleSub).toBe("google-1");
    expect(user.emailVerifiedAt).not.toBeNull();
    // Nothing to sign in with but Google.
    expect(user.passwordHash).toBeNull();
    expect(user.role).toBe(Role.STUDENT);

    // Signed in, same as any other route.
    expect(cookieValue(res, "at")).toBeTruthy();
    expect(cookieValue(res, "rt")).toBeTruthy();
    const session = await prisma.session.findFirstOrThrow();
    expect(session.userId).toBe(user.id);
    expect(session.deviceId).toBeTruthy();
  });

  it("falls back to the address when Google sends no name", async () => {
    await googleSignIn({ sub: "google-2", email: "just.me@example.com", name: null });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: "just.me@example.com" } });
    expect(user.name).toBe("just.me");
  });

  it("trims a very long name to eighty characters", async () => {
    await googleSignIn({ sub: "google-3", email: "long@example.com", name: "N".repeat(200) });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: "long@example.com" } });
    expect(user.name).toHaveLength(80);
  });

  it("signs in an account that already has this googleSub", async () => {
    const existing = await createUser({
      email: "returning@example.com",
      googleSub: "google-4",
      emailVerified: true,
      password: null,
    });

    const res = await googleSignIn({ sub: "google-4", email: "returning@example.com" });

    expect(res.status).toBe(200);
    expect(userOf(res).id).toBe(existing.id);
    expect(await prisma.user.count()).toBe(1);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
    expect(after.lastLoginAt).not.toBeNull();
  });

  it("follows the googleSub even when the Google address has changed", async () => {
    const existing = await createUser({
      email: "old@example.com",
      googleSub: "google-5",
      emailVerified: true,
      password: null,
    });

    // Same person at Google, different address on the claim.
    const res = await googleSignIn({ sub: "google-5", email: "new@example.com" });

    expect(userOf(res).id).toBe(existing.id);
    expect(await prisma.user.count()).toBe(1);
  });

  /**
   * A confirmed address does not save the password either, and used not to
   * be touched.
   *
   * Confirming proves the inbox at the moment it happened. A confirmation
   * link is one email, in an inbox a squatter may have reached once — a
   * forwarding rule, a shared device, a mailbox later taken back — and an
   * address can change hands. Google saying *now* whose account this is
   * outranks all of that, and the narrow rule left the expensive case open:
   * a confirmed squatter keeping a working password over a paid course.
   */
  it("removes the password of a confirmed account too, and closes its sessions", async () => {
    const existing = await createUser({
      email: "both@example.com",
      emailVerified: true,
      password: VALID_PASSWORD,
    });

    const before = await request(app)
      .post("/api/auth/login")
      .send({ email: "both@example.com", password: VALID_PASSWORD });
    expect(before.status).toBe(200);
    const oldRefresh = cookieValue(before, "rt");

    const res = await googleSignIn({ sub: "google-6", email: "both@example.com" });

    expect(res.status).toBe(200);
    expect(userOf(res).id).toBe(existing.id);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
    expect(after.googleSub).toBe("google-6");
    expect(after.passwordHash).toBeNull();

    // The old password opens nothing.
    const byPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: "both@example.com", password: VALID_PASSWORD });
    expect(byPassword.status).toBe(401);

    // And the session it had opened is closed, not merely marked: leaving it
    // open would make the removal cosmetic, because whoever was signed in
    // could set a new password from inside the account.
    const reuse = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `rt=${oldRefresh ?? ""}`);
    expect(reuse.status).toBe(401);

    expect(await prisma.auditLog.findFirst({ where: { action: "auth.google_link" } })).not.toBeNull();
    expect(
      await prisma.auditLog.findFirst({ where: { action: "auth.google_takeover" } }),
    ).not.toBeNull();
  });

  /**
   * He is told, because there is no other way to find out.
   *
   * Without the message the next sign-in from his phone simply fails, with
   * nothing on the page explaining why. It also reaches the real owner of
   * the address when the sign-in was not his — the one person who needs to
   * know somebody else holds his Google account.
   */
  it("emails him that the password is gone and how to set a new one", async () => {
    const mailer = useFakeMailer();
    await createUser({
      email: "told@example.com",
      emailVerified: true,
      password: VALID_PASSWORD,
    });

    setGoogleVerifier(fakeGoogleVerifier({ sub: "google-told", email: "told@example.com" }));
    await request(app)
      .post("/api/auth/google")
      .set(MAIL_LANG_HEADER, "en")
      .send({ credential: CREDENTIAL });
    await settleEmail();

    const sent = mailer.to("told@example.com");
    expect(sent).toHaveLength(1);
    const words = wordsFor("en").googleLinked;
    expect(sent[0]?.subject).toContain(words.subject);
    // The way back to having a password, named in the message.
    expect(sent[0]?.text).toContain(words.smallprint);
    // And no token in it: this address was decided to be his seconds ago,
    // and a credential posted to it over a decision that fresh is one too
    // many. Setting a password goes through the ordinary forgot-password.
    expect(sent[0]?.text).not.toMatch(/token=/u);
  });

  /**
   * The site's own header, not `Accept-Language`: the choice the visitor
   * made here, rather than the opinion of a phone bought abroad.
   */
  it("sends it in the language the page was being read in", async () => {
    const mailer = useFakeMailer();
    await createUser({
      email: "arabic@example.com",
      emailVerified: true,
      password: VALID_PASSWORD,
    });

    setGoogleVerifier(fakeGoogleVerifier({ sub: "google-ar", email: "arabic@example.com" }));
    await request(app)
      .post("/api/auth/google")
      .set(MAIL_LANG_HEADER, "ar")
      .send({ credential: CREDENTIAL });
    await settleEmail();

    expect(mailer.to("arabic@example.com")[0]?.subject).toContain(
      wordsFor("ar").googleLinked.subject,
    );
  });

  /** Nothing was taken, so there is nothing to tell anybody about. */
  it("sends nothing when the account never had a password", async () => {
    const mailer = useFakeMailer();
    await createUser({ email: "nopass@example.com", emailVerified: true, password: null });

    await googleSignIn({ sub: "google-nopass", email: "nopass@example.com" });
    await settleEmail();

    expect(mailer.to("nopass@example.com")).toHaveLength(0);
    expect(await prisma.auditLog.count({ where: { action: "auth.google_takeover" } })).toBe(0);
  });

  /** Only the first link takes anything: a second sign-in is just a sign-in. */
  it("does not send it again on later Google sign-ins", async () => {
    const mailer = useFakeMailer();
    await createUser({
      email: "again@example.com",
      emailVerified: true,
      password: VALID_PASSWORD,
    });

    await googleSignIn({ sub: "google-again", email: "again@example.com" });
    await settleEmail();
    await googleSignIn({ sub: "google-again", email: "again@example.com" });
    await settleEmail();

    expect(mailer.to("again@example.com")).toHaveLength(1);
  });

  it("fills an empty avatar but never replaces one", async () => {
    await createUser({ email: "blank@example.com", emailVerified: true });
    await createUser({
      email: "chosen@example.com",
      emailVerified: true,
      avatarUrl: "https://example.com/mine.png",
    });

    await googleSignIn({ sub: "g-blank", email: "blank@example.com", picture: "https://g/pic" });
    await googleSignIn({ sub: "g-chosen", email: "chosen@example.com", picture: "https://g/pic" });

    const blank = await prisma.user.findUniqueOrThrow({ where: { email: "blank@example.com" } });
    const chosen = await prisma.user.findUniqueOrThrow({ where: { email: "chosen@example.com" } });
    expect(blank.avatarUrl).toBe("https://g/pic");
    expect(chosen.avatarUrl).toBe("https://example.com/mine.png");
  });

  it("takes over an unverified password account and closes its sessions", async () => {
    // The squatter: signed up with an address they do not own, and is signed in.
    const squatted = await createUser({
      email: "victim@example.com",
      password: VALID_PASSWORD,
      emailVerified: false,
    });

    const squatterSession = await request(app)
      .post("/api/auth/login")
      .send({ email: "victim@example.com", password: VALID_PASSWORD });
    expect(squatterSession.status).toBe(200);
    const squatterRefresh = cookieValue(squatterSession, "rt");

    // The real owner arrives with Google.
    const res = await googleSignIn({ sub: "google-7", email: "victim@example.com" });
    expect(res.status).toBe(200);
    expect(userOf(res).id).toBe(squatted.id);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: squatted.id } });
    expect(after.googleSub).toBe("google-7");
    expect(after.emailVerifiedAt).not.toBeNull();
    // The password nobody proved is gone.
    expect(after.passwordHash).toBeNull();

    const revoked = await prisma.session.findMany({ where: { revokeReason: "google_takeover" } });
    expect(revoked).toHaveLength(1);
    expect(revoked[0]?.userId).toBe(squatted.id);

    // And it really is closed, not just marked.
    const reuse = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `rt=${squatterRefresh ?? ""}`);
    expect(reuse.status).toBe(401);

    // The old password no longer opens anything.
    const oldPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: "victim@example.com", password: VALID_PASSWORD });
    expect(oldPassword.status).toBe(401);

    const entry = await prisma.auditLog.findFirst({ where: { action: "auth.google_takeover" } });
    expect(entry).not.toBeNull();
  });

  /** An account with no password has nothing to take: nothing happens. */
  it("takes nothing from an account that never had a password", async () => {
    const existing = await createUser({
      email: "proven@example.com",
      emailVerified: true,
      password: null,
    });

    await googleSignIn({ sub: "google-8", email: "proven@example.com" });

    const after = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
    expect(after.passwordHash).toBeNull();
    expect(existing.passwordHash).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: "auth.google_takeover" } })).toBe(0);
    expect(
      await prisma.session.count({ where: { revokeReason: "google_takeover" } }),
    ).toBe(0);
  });

  it("refuses an unverified Google address", async () => {
    // What the real verifier does with email_verified !== true.
    setGoogleVerifier({
      verify: () =>
        Promise.reject(
          Object.assign(new Error("unverified"), { status: 401, code: "GOOGLE_TOKEN_INVALID" }),
        ),
    });

    const res = await request(app).post("/api/auth/google").send({ credential: CREDENTIAL });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("GOOGLE_TOKEN_INVALID");
    expect(await prisma.user.count()).toBe(0);
  });

  it("refuses a token the verifier rejects", async () => {
    const res = await googleSignIn({ sub: "nope", email: "nope@example.com" }, "invalid");

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("GOOGLE_TOKEN_INVALID");
    expect(await prisma.user.count()).toBe(0);
    expect(cookieValue(res, "at")).toBeUndefined();
  });

  it("refuses a suspended account", async () => {
    await createUser({
      email: "gone@example.com",
      googleSub: "google-9",
      emailVerified: true,
      status: UserStatus.SUSPENDED,
    });

    const res = await googleSignIn({ sub: "google-9", email: "gone@example.com" });

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("ACCOUNT_SUSPENDED");
    expect(await prisma.session.count()).toBe(0);
  });

  it("will not sign the owner in, and says nothing about why", async () => {
    await createUser({
      email: "owner@example.com",
      role: Role.OWNER,
      emailVerified: true,
    });

    const res = await googleSignIn({ sub: "google-10", email: "owner@example.com" });

    // The same answer a bad token gets, so this cannot be used to find out
    // which address is the owner's.
    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("GOOGLE_TOKEN_INVALID");

    const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@example.com" } });
    expect(owner.googleSub).toBeNull();
    expect(await prisma.session.count()).toBe(0);
  });

  it("blocks a new account when sign-ups are closed", async () => {
    await setRegistrationOpen(false);

    const res = await googleSignIn({ sub: "google-11", email: "newcomer@example.com" });

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("REGISTRATION_CLOSED");
    expect(await prisma.user.count()).toBe(0);
  });

  it("still signs an existing account in when sign-ups are closed", async () => {
    await setRegistrationOpen(false);
    const existing = await createUser({
      email: "member@example.com",
      googleSub: "google-12",
      emailVerified: true,
      password: null,
    });

    const res = await googleSignIn({ sub: "google-12", email: "member@example.com" });

    expect(res.status).toBe(200);
    expect(userOf(res).id).toBe(existing.id);
  });

  it("still links an existing account when sign-ups are closed", async () => {
    await setRegistrationOpen(false);
    const existing = await createUser({ email: "linking@example.com", emailVerified: true });

    const res = await googleSignIn({ sub: "google-13", email: "linking@example.com" });

    expect(res.status).toBe(200);
    expect(userOf(res).id).toBe(existing.id);
  });

  it("refuses a role sent in the body, and creates nothing", async () => {
    setGoogleVerifier(fakeGoogleVerifier({ sub: "google-14", email: "sneaky@example.com" }));

    const res = await request(app)
      .post("/api/auth/google")
      .send({ credential: CREDENTIAL, role: "OWNER" });

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
    expect(await prisma.user.count()).toBe(0);
  });

  it("never makes anything but a student", async () => {
    await googleSignIn({ sub: "google-15", email: "plain@example.com" });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: "plain@example.com" } });
    expect(user.role).toBe(Role.STUDENT);
  });

  it("refuses a body with no credential", async () => {
    const res = await request(app).post("/api/auth/google").send({});

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
  });

  it("refuses a credential longer than any real token", async () => {
    const res = await request(app)
      .post("/api/auth/google")
      .send({ credential: "x".repeat(5000) });

    expect(res.status).toBe(422);
  });

  it("refuses a request from another origin", async () => {
    setGoogleVerifier(fakeGoogleVerifier({ sub: "google-16", email: "cross@example.com" }));

    const res = await request(app)
      .post("/api/auth/google")
      .set("Origin", "https://evil.example")
      .send({ credential: CREDENTIAL });

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("ORIGIN_NOT_ALLOWED");
    expect(await prisma.user.count()).toBe(0);
  });

  it("stops a flood from one address, but only a flood", async () => {
    setGoogleVerifier(fakeGoogleVerifier({ sub: "google-17", email: "burst@example.com" }));
    const { limit } = RATE_LIMITS.googlePerIp;

    const codes: number[] = [];
    for (let i = 0; i <= limit; i += 1) {
      const res = await request(app).post("/api/auth/google").send({ credential: CREDENTIAL });
      codes.push(res.status);
    }

    // Everything up to the limit gets through: one shared carrier address is
    // many people pressing the button, not one person pressing it many times.
    expect(codes.filter((code) => code === 429)).toHaveLength(1);
    expect(codes.at(-1)).toBe(429);
    expect(codes[limit - 1]).not.toBe(429);
  });

  it("writes a sign-in audit row every time", async () => {
    await googleSignIn({ sub: "google-18", email: "audited@example.com" });

    const entries = await prisma.auditLog.findMany({ orderBy: { createdAt: "asc" } });
    const actions = entries.map((e) => e.action);
    expect(actions).toContain("auth.register");
    expect(actions).toContain("auth.google_login");

    const registered = entries.find((e) => e.action === "auth.register");
    expect(registered?.meta).toMatchObject({ method: "google" });

    // The credential is a bearer token; it must not be anywhere in the log.
    expect(JSON.stringify(entries)).not.toContain(CREDENTIAL);
  });
});
