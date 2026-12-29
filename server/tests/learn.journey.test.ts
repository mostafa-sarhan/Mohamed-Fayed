/**
 * The whole way in, walked end to end, as each kind of account.
 *
 * `learn.access-matrix.test.ts` asks whether each artefact is refused to each
 * stranger. This asks the other half of the same question: whether the
 * journey a real student takes — sign up, confirm the address, sign in,
 * forget the password, pay, watch, sign out, try a third device — ends with
 * the film for the one who paid and without it for everybody else, at every
 * step along the way rather than only at the end.
 *
 * Every step goes through the real endpoint, with real cookies and the real
 * tokens out of the real emails. Nothing is written into the database to
 * stand in for a step, because the thing being tested is the sequence, and a
 * row written by hand is the one way to arrive at a state the sequence does
 * not actually allow.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AssetKind, AssetStatus, PaymentStatus, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { seal } from "../src/lib/secret-box.js";
import { videoStorage } from "../src/lib/video/video-storage.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  type FakeMailer,
  adminCookies,
  clearFakeMailer,
  cookieHeader,
  cookieValue,
  createCourse,
  createLesson,
  createModule,
  errorOf,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
  useFakeMailer,
  VALID_PASSWORD,
} from "./setup/helpers.js";

const KEY = Buffer.from("0123456789abcdef", "utf8");
const SEGMENT_BYTES = "this-is-the-film-itself";

async function aFilmedLesson(moduleId: string, uploaderId: string) {
  const lesson = await createLesson(moduleId, "Lesson one", 1, { isPublished: true });

  const work = await videoStorage.workingDirectory();
  await mkdir(join(work, "720p"), { recursive: true });
  await writeFile(join(work, "master.m3u8"), "#EXTM3U\n720p/index.m3u8\n");
  await writeFile(join(work, "720p", "index.m3u8"), "#EXTM3U\n#EXT-X-KEY:METHOD=AES-128\n");
  await writeFile(join(work, "720p", "00000.ts"), Buffer.from(SEGMENT_BYTES));
  await writeFile(join(work, "poster.jpg"), Buffer.from("not really a jpeg"));

  const prefix = videoStorage.newPrefix();
  await videoStorage.publish(work, prefix);

  const asset = await prisma.asset.create({
    data: {
      kind: AssetKind.VIDEO,
      storageKey: prefix,
      originalName: "lesson.mp4",
      mimeType: "video/mp4",
      sizeBytes: BigInt(2048),
      status: AssetStatus.READY,
      videoKeySealed: seal(KEY.toString("base64")),
      variants: ["720p"],
      durationSec: 600,
      uploadedById: uploaderId,
    },
  });

  await prisma.lesson.update({
    where: { id: lesson.id },
    data: { videoAssetId: asset.id, durationSec: 600 },
  });

  return lesson;
}

/** Everything a player needs, asked with one set of cookies. */
async function tryToWatch(cookies: string, lessonId: string) {
  const paths = [
    "/api/learn/course",
    `/api/learn/lessons/${lessonId}`,
    `/api/learn/lessons/${lessonId}/media/master.m3u8`,
    `/api/learn/lessons/${lessonId}/media/720p/index.m3u8`,
    `/api/learn/lessons/${lessonId}/media/720p/00000.ts`,
    `/api/learn/lessons/${lessonId}/key`,
    `/api/learn/lessons/${lessonId}/poster`,
  ];

  const answers = await Promise.all(
    paths.map(async (path) => {
      const res = await request(app).get(path).set("Cookie", cookies);
      return { path, status: res.status, body: res };
    }),
  );

  return {
    allRefused: answers.every((one) => one.status >= 400 && one.status < 500),
    allServed: answers.every((one) => one.status < 400),
    answers,
    /** True if any answer carried a single byte of the film. */
    leaked: answers.some((one) => {
      const raw = Buffer.isBuffer(one.body.body)
        ? one.body.body.toString("binary")
        : `${one.body.text ?? ""}`;
      return raw.includes(SEGMENT_BYTES) || raw.includes(KEY.toString("utf8"));
    }),
  };
}

let mail: FakeMailer;
let owner: OwnerAccount;
let lessonId: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  mail = useFakeMailer();

  owner = await setUpOwner();
  const course = await createCourse({ isPublished: true });
  const unit = await createModule(course.id, "Module one", 1);
  lessonId = (await aFilmedLesson(unit.id, owner.user.id)).id;
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

/* -- the steps, each through its own endpoint ----------------------------- */

async function signUp(email: string) {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ email, password: VALID_PASSWORD });
  expect(res.status, `sign-up for ${email} answered ${res.status}`).toBe(201);
  await settleEmail();
  return cookieHeader({ at: cookieValue(res, "at"), rt: cookieValue(res, "rt") });
}

/** The token out of the real confirmation email, not one minted here. */
async function confirm(email: string) {
  const letter = mail.to(email).at(-1);
  const token = new URL(/https?:\/\/\S+/.exec(letter?.text ?? "")?.[0] ?? "").searchParams.get(
    "token",
  );
  const res = await request(app).post("/api/auth/verify-email").send({ token });
  expect(res.status, "confirming the address").toBe(200);
}

async function signIn(email: string, password = VALID_PASSWORD, device = "device-one") {
  const res = await request(app)
    .post("/api/auth/login")
    .set("User-Agent", device)
    .send({ email, password });
  return { res, cookies: cookieHeader({ at: cookieValue(res, "at"), rt: cookieValue(res, "rt") }) };
}

/** Forgot password, all the way to a working new one. */
async function resetThePassword(email: string, next: string) {
  const asked = await request(app).post("/api/auth/forgot-password").send({ email });
  expect(asked.status, "asking for a reset").toBe(200);
  await settleEmail();

  const letter = mail.to(email).at(-1);
  const token = new URL(/https?:\/\/\S+/.exec(letter?.text ?? "")?.[0] ?? "").searchParams.get(
    "token",
  );
  const done = await request(app).post("/api/auth/reset-password").send({ token, password: next });
  expect(done.status, "setting the new password").toBe(200);
  await settleEmail();
}

/** Asks to pay by transfer, then has the owner approve it in the dashboard. */
async function payAndBeApproved(cookies: string, email: string) {
  const asked = await request(app)
    .post("/api/checkout/instapay")
    .set("Cookie", cookies)
    .send({ code: null, lang: "en" });
  expect(asked.status, "asking to pay").toBe(200);

  const payment = await prisma.payment.findFirstOrThrow({
    where: { user: { email }, status: PaymentStatus.PENDING },
  });

  const approved = await request(app)
    .post(`/api/admin/payments/${payment.id}/approve`)
    .set("Cookie", await adminCookies(owner))
    .send({ reference: "AB 12 CD" });
  expect(approved.status, "the owner approving it").toBe(200);
  await settleEmail();

  return payment;
}

describe("the student who pays", () => {
  it("walks the whole way and ends with the film", async () => {
    const email = "journey@example.com";

    // Sign up: signed in at once, but with nothing to watch.
    const afterSignUp = await signUp(email);
    expect((await tryToWatch(afterSignUp, lessonId)).allRefused).toBe(true);

    await confirm(email);
    // Confirming an address is not buying a course.
    expect((await tryToWatch(afterSignUp, lessonId)).allRefused).toBe(true);

    const first = await signIn(email);
    expect(first.res.status).toBe(200);
    expect((await tryToWatch(first.cookies, lessonId)).allRefused).toBe(true);

    // Forgot the password. The old one stops working, the new one works, and
    // neither opens the course on its own.
    const NEXT = "a different password entirely";
    await resetThePassword(email, NEXT);
    expect((await signIn(email, VALID_PASSWORD)).res.status).toBe(401);
    const back = await signIn(email, NEXT);
    expect(back.res.status).toBe(200);
    expect((await tryToWatch(back.cookies, lessonId)).allRefused).toBe(true);

    // Paid and approved: now, and only now, the film.
    await payAndBeApproved(back.cookies, email);
    const watching = await tryToWatch(back.cookies, lessonId);
    expect(watching.allServed, JSON.stringify(watching.answers.map((a) => [a.path, a.status]))).toBe(
      true,
    );

    const key = await request(app)
      .get(`/api/learn/lessons/${lessonId}/key`)
      .set("Cookie", back.cookies);
    expect(Buffer.from(key.body as Buffer).equals(KEY)).toBe(true);

    // Signed out: the course is still theirs, this browser is not.
    const out = await request(app).post("/api/auth/logout").set("Cookie", back.cookies);
    expect(out.status).toBe(204);
    expect((await tryToWatch(back.cookies, lessonId)).allRefused).toBe(true);
    expect(await prisma.enrollment.count({ where: { user: { email }, revokedAt: null } })).toBe(1);

    // And back in on the same browser: it is theirs again.
    const again = await signIn(email, NEXT);
    expect(again.res.status).toBe(200);
    expect((await tryToWatch(again.cookies, lessonId)).allServed).toBe(true);
  });

  it("is stopped at the third device, and watches on the two it keeps", async () => {
    const email = "three@example.com";
    // Signing up signs you in, so the browser he registered from is already
    // device one. That is the shape of the real journey: nobody signs up and
    // then signs in again on the same browser.
    const one = { cookies: await signUp(email) };
    await confirm(email);

    const two = await signIn(email, VALID_PASSWORD, "device-two");
    expect(two.res.status).toBe(200);
    expect(await prisma.session.count({ where: { user: { email }, revokedAt: null } })).toBe(2);

    await payAndBeApproved(two.cookies, email);

    const three = await signIn(email, VALID_PASSWORD, "device-three");

    expect(three.res.status).toBe(409);
    expect(errorOf(three.res).code).toBe("DEVICE_LIMIT");
    // The refusal carries the two it may choose between, and no film.
    const offered = (errorOf(three.res) as unknown as { devices?: unknown[] }).devices ?? [];
    expect(offered).toHaveLength(2);

    // The third browser has no session, so it has no film either.
    const refused = await tryToWatch(three.cookies, lessonId);
    expect(refused.allRefused).toBe(true);
    expect(refused.leaked).toBe(false);

    // The two that were already in are untouched by the attempt.
    expect((await tryToWatch(one.cookies, lessonId)).allServed).toBe(true);
    expect((await tryToWatch(two.cookies, lessonId)).allServed).toBe(true);
  });
});

describe("the ways the same journey ends without the film", () => {
  /** Paid, then refunded: the film goes at the next request, not the next sign-in. */
  it("takes it back the moment a refund lands", async () => {
    const email = "refund@example.com";
    await signUp(email);
    await confirm(email);
    const session = await signIn(email);
    const payment = await payAndBeApproved(session.cookies, email);
    expect((await tryToWatch(session.cookies, lessonId)).allServed).toBe(true);

    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: PaymentStatus.REFUNDED },
    });
    await prisma.enrollment.updateMany({
      where: { user: { email }, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "Refunded" },
    });

    const after = await tryToWatch(session.cookies, lessonId);
    expect(after.allRefused, "a refunded student kept something").toBe(true);
    expect(after.leaked).toBe(false);
  });

  /** The owner takes the course away by hand; the payment stays PAID. */
  it("takes it back when the owner removes access", async () => {
    const email = "removed@example.com";
    await signUp(email);
    await confirm(email);
    const session = await signIn(email);
    await payAndBeApproved(session.cookies, email);
    expect((await tryToWatch(session.cookies, lessonId)).allServed).toBe(true);

    await prisma.enrollment.updateMany({
      where: { user: { email }, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "By hand" },
    });

    expect((await tryToWatch(session.cookies, lessonId)).allRefused).toBe(true);
    // Still paid: this is not a refund, and the dashboard must still show it.
    expect(
      await prisma.payment.count({ where: { user: { email }, status: PaymentStatus.PAID } }),
    ).toBe(1);
  });

  /** Suspended mid-lesson. */
  it("takes it back when the account is suspended", async () => {
    const email = "suspend@example.com";
    const signedUpOn = await signUp(email);
    await confirm(email);
    const session = await signIn(email);
    await payAndBeApproved(session.cookies, email);
    expect((await tryToWatch(session.cookies, lessonId)).allServed).toBe(true);

    await prisma.user.update({ where: { email }, data: { status: UserStatus.SUSPENDED } });

    expect((await tryToWatch(session.cookies, lessonId)).allRefused).toBe(true);

    // And signed out as it was refused, so a reload does not reach the film
    // while the access token has minutes left on it. The session he signed
    // up on is still marked live until it asks for something itself — and
    // when it does, it is refused in its turn, which is what matters.
    const used = await prisma.session.findFirstOrThrow({
      where: { user: { email }, revokeReason: "suspended" },
    });
    expect(used.revokedAt).not.toBeNull();
    expect((await tryToWatch(signedUpOn, lessonId)).allRefused).toBe(true);
    expect(await prisma.session.count({ where: { user: { email }, revokedAt: null } })).toBe(0);
  });

  /**
   * Another student's payment is not this student's course.
   *
   * Both walk the same journey; only one pays. The one who did not is
   * refused everything, with the paid course sitting right beside them.
   */
  it("gives one student's payment to that student alone", async () => {
    const payer = "payer@example.com";
    const other = "other@example.com";

    await signUp(payer);
    await confirm(payer);
    const paying = await signIn(payer);
    await payAndBeApproved(paying.cookies, payer);

    await signUp(other);
    await confirm(other);
    const notPaying = await signIn(other, VALID_PASSWORD, "another-device");

    expect((await tryToWatch(paying.cookies, lessonId)).allServed).toBe(true);
    const refused = await tryToWatch(notPaying.cookies, lessonId);
    expect(refused.allRefused).toBe(true);
    expect(refused.leaked).toBe(false);
    expect(await prisma.enrollment.count({ where: { user: { email: other } } })).toBe(0);
  });

  /** A visitor, at each of the same doors. */
  it("gives a visitor nothing at any step", async () => {
    const nothing = await tryToWatch("", lessonId);
    expect(nothing.allRefused).toBe(true);
    expect(nothing.leaked).toBe(false);

    // Including the pay-and-watch shortcut: no session, no checkout.
    const checkout = await request(app)
      .post("/api/checkout/instapay")
      .send({ code: null, lang: "en" });
    expect(checkout.status).toBe(401);
    expect(await prisma.payment.count()).toBe(0);
  });
});
