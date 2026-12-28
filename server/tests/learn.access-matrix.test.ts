/**
 * Every piece of a paid film, against every kind of account that is not
 * entitled to it.
 *
 * `learn.access.test.ts` already proves each route refuses the wrong caller.
 * This file asks the question the other way round: for each *artefact* a
 * player needs in order to play a lesson — the outline, the lesson, the
 * master playlist, a rendition's playlist, a segment, the key, the poster,
 * an attached file — it tries every account that must not have it, and
 * checks three things at once.
 *
 * That the status is a refusal. That the refusal is the *same* refusal, in
 * code and in shape, whichever artefact and whichever account: a route that
 * answers 403 where its neighbours answer 404, or names a lesson where the
 * others say nothing, is the one an attacker reads the map from. And that no
 * byte of the film came back in the body — because the status line is not the
 * thing being protected, the bytes are, and a 403 with a segment in it would
 * pass a test that only read the number.
 *
 * The bytes are real: a published prefix is written to storage and the key is
 * sealed into the asset, so "the body does not contain the film" is a claim
 * about the actual film.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import {
  AssetKind,
  AssetStatus,
  PaymentProvider,
  PaymentStatus,
  Role,
  UserStatus,
} from "@prisma/client";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { seal } from "../src/lib/secret-box.js";
import { storage } from "../src/lib/storage/storage.js";
import { videoStorage } from "../src/lib/video/video-storage.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  createCourse,
  createLesson,
  createModule,
  createUser,
  enrol,
  errorOf,
  resetDatabase,
  revokeEnrolment,
  signInStudent,
} from "./setup/helpers.js";

/** The sixteen bytes the film is encrypted with, as the encoder made them. */
const KEY = Buffer.from("0123456789abcdef", "utf8");
/** Written into the segment, so a leak is recognisable in any body. */
const SEGMENT_BYTES = "this-is-the-film-itself";
const PLAYLIST_MARK = "#EXT-X-KEY";
/** And what is inside the lesson's worksheet. */
const FILE_BYTES = "the-worksheet-itself";

/** A lesson with a real published film under it, laid out as an encode leaves it. */
async function aFilmedLesson(moduleId: string, title: string, uploaderId: string) {
  const lesson = await createLesson(moduleId, title, 1, { isPublished: true });

  const work = await videoStorage.workingDirectory();
  await mkdir(join(work, "720p"), { recursive: true });
  await writeFile(join(work, "master.m3u8"), "#EXTM3U\n#EXT-X-VERSION:3\n720p/index.m3u8\n");
  await writeFile(join(work, "720p", "index.m3u8"), `#EXTM3U\n${PLAYLIST_MARK}:METHOD=AES-128\n`);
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

  return { lesson, prefix };
}

/**
 * A downloadable file hung off the lesson, like a worksheet.
 *
 * With real bytes on disk: the route stats the file before serving it and
 * answers 404 when there is nothing there, so an attachment that exists only
 * as a row would make the entitled student's half of this file pass for the
 * wrong reason.
 */
async function aLessonFile(lessonId: string, uploaderId: string) {
  const key = `files/${Math.random().toString(36).slice(2)}.pdf`;
  const stored = await storage.write(Readable.from([Buffer.from(FILE_BYTES)]), {
    prefix: "files",
    maxBytes: 4096,
  });

  const asset = await prisma.asset.create({
    data: {
      kind: AssetKind.FILE,
      storageKey: stored.key ?? key,
      originalName: "worksheet.pdf",
      mimeType: "application/pdf",
      sizeBytes: BigInt(FILE_BYTES.length),
      status: AssetStatus.READY,
      uploadedById: uploaderId,
    },
  });
  return prisma.lessonAttachment.create({
    data: { lessonId, assetId: asset.id, title: "Worksheet", position: 1 },
  });
}

/**
 * Everything a player asks for before a frame appears.
 *
 * Named, because a failure that says "/api/learn/lessons/x/media/720p/00000.ts
 * answered 200" is a sentence somebody can act on, and "route 6 failed" is not.
 */
function artefacts(lessonId: string, fileId: string) {
  return [
    { what: "the course outline", path: "/api/learn/course" },
    { what: "the lesson", path: `/api/learn/lessons/${lessonId}` },
    { what: "the master playlist", path: `/api/learn/lessons/${lessonId}/media/master.m3u8` },
    { what: "a rendition's playlist", path: `/api/learn/lessons/${lessonId}/media/720p/index.m3u8` },
    { what: "a segment", path: `/api/learn/lessons/${lessonId}/media/720p/00000.ts` },
    { what: "the key", path: `/api/learn/lessons/${lessonId}/key` },
    { what: "the poster", path: `/api/learn/lessons/${lessonId}/poster` },
    { what: "an attached file", path: `/api/learn/files/${fileId}` },
  ];
}

/**
 * Nothing of the film is in this answer.
 *
 * Checked on the raw body as well as the parsed one: the key is served as
 * sixteen bytes with no JSON around it, so `res.text` is where a leaked key
 * would show, and supertest leaves a binary body in `res.body` as a Buffer.
 */
function holdsNothingOfTheFilm(res: request.Response, where: string) {
  const raw = Buffer.isBuffer(res.body)
    ? res.body.toString("binary")
    : `${res.text ?? ""}${JSON.stringify(res.body ?? {})}`;

  expect(raw, `${where} leaked the segment`).not.toContain(SEGMENT_BYTES);
  expect(raw, `${where} leaked the key`).not.toContain(KEY.toString("utf8"));
  expect(raw, `${where} leaked the key, base64`).not.toContain(KEY.toString("base64"));
  expect(raw, `${where} leaked a playlist`).not.toContain(PLAYLIST_MARK);
  expect(raw, `${where} leaked the worksheet`).not.toContain(FILE_BYTES);
}

let lessonId: string;
let fileId: string;
let courseId: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();

  const uploader = await createUser({ email: "uploader@example.com", role: Role.OWNER });

  const course = await createCourse({ isPublished: true });
  courseId = course.id;
  const unit = await createModule(course.id, "Module one", 1);
  const filmed = await aFilmedLesson(unit.id, "Lesson one", uploader.id);
  lessonId = filmed.lesson.id;
  fileId = (await aLessonFile(filmed.lesson.id, uploader.id)).id;
});

/* -- the accounts that must not have it ----------------------------------- */

/** Signed in, never paid, no enrolment of any kind. */
async function studentWhoHasNotPaid() {
  const user = await createUser({ email: "unpaid@example.com", emailVerified: true });
  return { user, cookies: await signInStudent(user) };
}

/**
 * Paid, then refunded in full: exactly what the XPay webhook leaves behind —
 * the payment marked REFUNDED and the enrolment revoked with that reason.
 */
async function refundedStudent() {
  const user = await createUser({ email: "refunded@example.com", emailVerified: true });
  const enrolment = await enrol(user.id, courseId);
  const payment = await prisma.payment.create({
    data: {
      userId: user.id,
      courseId,
      provider: PaymentProvider.XPAY,
      providerRef: `refunded-${Math.random().toString(36).slice(2)}`,
      amountCents: 250_000,
      status: PaymentStatus.PAID,
      paidAt: new Date(),
    },
  });
  const cookies = await signInStudent(user);

  await prisma.payment.update({
    where: { id: payment.id },
    data: { status: PaymentStatus.REFUNDED },
  });
  await prisma.enrollment.update({
    where: { id: enrolment.id },
    data: { revokedAt: new Date(), revokeReason: "Refunded" },
  });

  return { user, cookies };
}

/** Paid and still paid; the owner took the course away by hand. */
async function studentWhoseAccessWasRemoved() {
  const user = await createUser({ email: "removed@example.com", emailVerified: true });
  const enrolment = await enrol(user.id, courseId);
  await prisma.payment.create({
    data: {
      userId: user.id,
      courseId,
      provider: PaymentProvider.INSTAPAY,
      amountCents: 250_000,
      status: PaymentStatus.PAID,
      paidAt: new Date(),
    },
  });
  const cookies = await signInStudent(user);
  await revokeEnrolment(enrolment.id);
  return { user, cookies };
}

/** Paid, enrolled, and suspended after signing in. */
async function suspendedStudent() {
  const user = await createUser({ email: "suspended@example.com", emailVerified: true });
  await enrol(user.id, courseId);
  const cookies = await signInStudent(user);
  await prisma.user.update({ where: { id: user.id }, data: { status: UserStatus.SUSPENDED } });
  return { user, cookies };
}

/**
 * Somebody else paid.
 *
 * The one that catches a guard reading "is there a live enrolment for this
 * course" instead of "for this student": the course is bought and paid for,
 * the lesson is published and ready, and the only thing wrong is whose
 * account is asking.
 */
async function anotherStudentsPayment() {
  const payer = await createUser({ email: "payer@example.com", emailVerified: true });
  await enrol(payer.id, courseId);
  await prisma.payment.create({
    data: {
      userId: payer.id,
      courseId,
      provider: PaymentProvider.XPAY,
      providerRef: `paid-${Math.random().toString(36).slice(2)}`,
      amountCents: 250_000,
      status: PaymentStatus.PAID,
      paidAt: new Date(),
    },
  });

  const freeloader = await createUser({ email: "freeloader@example.com", emailVerified: true });
  return { user: freeloader, cookies: await signInStudent(freeloader) };
}

describe("every piece of the film, against every account that must not have it", () => {
  /**
   * `codes` is every refusal that account is allowed to meet, and the test
   * asserts the set of answers is exactly that — no wider and no narrower.
   *
   * All but one of them is a single code across all eight artefacts, which is
   * the property worth having: a route that refuses differently from its
   * neighbours is the one an attacker reads the map from.
   *
   * The suspended account is two codes on purpose. Seeing a suspended user is
   * what revokes its session, so its first request is told it is suspended
   * and every request after that is told its session is gone. The order of
   * that is pinned in its own test below, because it is a rule and not an
   * accident.
   */
  const strangers = [
    { who: "a visitor", make: () => Promise.resolve({ cookies: "" }), codes: ["UNAUTHENTICATED"] },
    {
      who: "a student who has not paid",
      make: studentWhoHasNotPaid,
      codes: ["NOT_ENROLLED"],
    },
    { who: "a student who was refunded", make: refundedStudent, codes: ["NOT_ENROLLED"] },
    {
      who: "a student whose access was removed",
      make: studentWhoseAccessWasRemoved,
      codes: ["NOT_ENROLLED"],
    },
    {
      who: "a suspended student",
      make: suspendedStudent,
      codes: ["ACCOUNT_SUSPENDED", "UNAUTHENTICATED"],
    },
    {
      who: "a student riding on another student's payment",
      make: anotherStudentsPayment,
      codes: ["NOT_ENROLLED"],
    },
  ];

  for (const stranger of strangers) {
    it(`refuses ${stranger.who} every one of them, with nothing of the film in the answer`, async () => {
      const { cookies } = await stranger.make();
      const codes = new Set<string>();

      for (const artefact of artefacts(lessonId, fileId)) {
        const res = await request(app).get(artefact.path).set("Cookie", cookies);
        const where = `${stranger.who} asking for ${artefact.what}`;

        expect(res.status, `${where} was answered ${res.status}`).toBeGreaterThanOrEqual(400);
        expect(res.status, where).toBeLessThan(500);
        holdsNothingOfTheFilm(res, where);
        codes.add(errorOf(res).code);
      }

      expect([...codes].sort(), `${stranger.who} was refused in unexpected ways`).toEqual(
        [...stranger.codes].sort(),
      );
    });
  }

  /**
   * A suspension is not a label the next request has to check for itself.
   *
   * The first request from a suspended account is told why, and the session
   * is revoked as it is told — so the film does not keep playing until the
   * access token expires. Every request after that is simply signed out.
   */
  it("signs a suspended student out as it refuses them", async () => {
    const { cookies } = await suspendedStudent();

    const first = await request(app).get("/api/learn/course").set("Cookie", cookies);
    expect(first.status).toBe(403);
    expect(errorOf(first).code).toBe("ACCOUNT_SUSPENDED");

    const second = await request(app)
      .get(`/api/learn/lessons/${lessonId}/key`)
      .set("Cookie", cookies);
    expect(second.status).toBe(401);
    expect(errorOf(second).code).toBe("UNAUTHENTICATED");
    holdsNothingOfTheFilm(second, "a suspended student's second request");
  });

  /**
   * And the entitled student really does get all of it.
   *
   * Without this the file would pass by refusing everybody, which is the
   * other way to get a perfect score on access control.
   */
  it("serves all of them to the student who paid", async () => {
    const student = await createUser({ email: "paid@example.com", emailVerified: true });
    await enrol(student.id, courseId);
    await prisma.payment.create({
      data: {
        userId: student.id,
        courseId,
        provider: PaymentProvider.XPAY,
        providerRef: `ok-${Math.random().toString(36).slice(2)}`,
        amountCents: 250_000,
        status: PaymentStatus.PAID,
        paidAt: new Date(),
      },
    });
    const cookies = await signInStudent(student);

    for (const artefact of artefacts(lessonId, fileId)) {
      const res = await request(app).get(artefact.path).set("Cookie", cookies);
      expect(res.status, `${artefact.what} was answered ${res.status}`).toBeLessThan(400);
    }

    const key = await request(app).get(`/api/learn/lessons/${lessonId}/key`).set("Cookie", cookies);
    expect(Buffer.from(key.body as Buffer).equals(KEY)).toBe(true);

    const segment = await request(app)
      .get(`/api/learn/lessons/${lessonId}/media/720p/00000.ts`)
      .set("Cookie", cookies);
    expect(Buffer.from(segment.body as Buffer).toString()).toBe(SEGMENT_BYTES);
  });

  /**
   * The same refusal whether the lesson exists or not.
   *
   * Otherwise the list of lesson ids is readable from the outside by trying
   * them: "this one says no differently" is the whole answer.
   */
  it("answers for a lesson that does not exist exactly as for one that does", async () => {
    const { cookies } = await studentWhoHasNotPaid();
    const real = artefacts(lessonId, fileId);
    const invented = artefacts("ckzzzzzzzzzzzzzzzzzzzzzzz", "ckyyyyyyyyyyyyyyyyyyyyyyy");

    for (let i = 0; i < real.length; i += 1) {
      const a = await request(app).get(real[i]!.path).set("Cookie", cookies);
      const b = await request(app).get(invented[i]!.path).set("Cookie", cookies);
      expect([a.status, errorOf(a).code], `${real[i]!.what} gave itself away`).toEqual([
        b.status,
        errorOf(b).code,
      ]);
    }
  });
});
