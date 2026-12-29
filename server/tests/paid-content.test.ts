/**
 * The one promise this platform makes: a paid lesson plays for the person who
 * paid for it, and for nobody else, by no address.
 *
 * Every other test file in this directory asks whether a feature works. This
 * one asks whether the lock holds, which is a different question and is
 * answered differently: not by checking the happy path of each route, but by
 * taking every route that can hand out a lesson, every kind of person who has
 * not paid, and every spelling and header and cookie that might persuade one
 * of them to answer, and crossing the three.
 *
 * **Real bytes on disk, as `learn.film.test.ts` has them.** The interesting
 * failures here are all about paths — a name that escapes its prefix, a name
 * that reaches the neighbouring lesson's film, a name that reaches the key
 * file the encoder leaves behind — and none of those can be caught by a test
 * that stubs storage out. So each lesson gets a published prefix written
 * through the same two calls the worker makes, and the segments say which
 * lesson they belong to, so a leak can be recognised in a response body
 * rather than inferred from a status code.
 *
 * **Refusal is defined twice over.** `refused` checks both halves: that the
 * status is a refusal, and that whatever came back carries no segment, no
 * key, no playlist and no storage path. A 403 with the key in its body is not
 * a refusal, and a route that answered 200 with an empty body would pass a
 * status check while failing the only thing that matters.
 *
 * There is a positive control at the end — an enrolled student opening every
 * one of these routes successfully — because a test file about refusals that
 * contained no successes would pass just as happily against a server that had
 * stopped serving anything at all.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { AssetKind, AssetStatus, Role, UserStatus } from "@prisma/client";
import { SignJWT } from "jose";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { seal } from "../src/lib/secret-box.js";
import { storage } from "../src/lib/storage/storage.js";
import { videoStorage } from "../src/lib/video/video-storage.js";
import { signBody } from "../src/lib/payments/xpay/signature.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import { refuseTransfer } from "../src/modules/admin/services/overview/payment-review.js";
import { useFakeXpay, type FakeXpay } from "./setup/fake-xpay.js";
import {
  cookieHeader,
  cookieValue,
  createCourse,
  createLesson,
  createModule,
  createUser,
  enrol,
  resetDatabase,
  revokeEnrolment,
  setUpOwner,
  adminCookies,
  signInStudent,
  VALID_PASSWORD,
} from "./setup/helpers.js";

/* -- what a film is made of ------------------------------------------------ */

/** The sixteen bytes a film is encrypted with. One per lesson, so a key
    served from the wrong lesson is recognisable rather than merely wrong. */
const KEYS = {
  paid: Buffer.from("PAIDpaidPAIDpaid", "utf8"),
  free: Buffer.from("FREEfreeFREEfree", "utf8"),
  draft: Buffer.from("DRFTdraftDRFTdrf", "utf8"),
  hidden: Buffer.from("HIDNhidnHIDNhidn", "utf8"),
  other: Buffer.from("OTHRothrOTHRoth1", "utf8"),
};

/**
 * A lesson id of the right shape that belongs to nothing.
 *
 * It has to be well formed. A misspelt id is refused by the route's own
 * schema with a different status, and comparing a paid lesson's answer
 * against *that* would prove only that the two were spelled differently.
 */
const ABSENT = "cm00000000000000000000000";

/** Words that must never appear in a refusal, whatever its status. */
const SECRETS = [
  "#EXTM3U",
  "segment of",
  ...Object.values(KEYS).map((key) => key.toString("utf8")),
];

/**
 * A lesson with a real published film under it.
 *
 * Laid out by `workingDirectory` and `publish`, the two calls the encode
 * worker makes, so what these routes read is arranged exactly as a real
 * encode leaves it — including the `key.bin` the worker writes beside the
 * renditions, which is the file a traversal would be reaching for.
 */
async function filmedLesson(options: {
  moduleId: string;
  title: string;
  key: Buffer;
  uploaderId: string;
  isPreview?: boolean;
  isPublished?: boolean;
}) {
  const lesson = await createLesson(options.moduleId, options.title, 1, {
    isPublished: options.isPublished ?? true,
    isPreview: options.isPreview ?? false,
  });

  const work = await videoStorage.workingDirectory();
  await mkdir(join(work, "720p"), { recursive: true });
  await writeFile(join(work, "master.m3u8"), `#EXTM3U\n# ${options.title}\n`);
  await writeFile(join(work, "720p", "index.m3u8"), `#EXTM3U\n# ${options.title}\n`);
  await writeFile(join(work, "720p", "00000.ts"), Buffer.from(`segment of ${options.title}`));
  await writeFile(join(work, "poster.jpg"), Buffer.from("not really a jpeg"));
  await writeFile(join(work, "key.bin"), options.key);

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
      videoKeySealed: seal(options.key.toString("base64")),
      variants: ["720p"],
      durationSec: 600,
      uploadedById: options.uploaderId,
    },
  });

  await prisma.lesson.update({
    where: { id: lesson.id },
    data: { videoAssetId: asset.id, durationSec: 600 },
  });

  return { lesson, prefix, asset };
}

/** A file attached to a lesson, which is a student's to download. */
async function attach(lessonId: string, uploaderId: string, title: string) {
  const stored = await storage.write(Readable.from(Buffer.from(`workbook for ${title}`)), {
    prefix: "files/workbook.pdf",
    maxBytes: 1_000_000,
  });

  const asset = await prisma.asset.create({
    data: {
      kind: AssetKind.FILE,
      storageKey: stored.key,
      originalName: "workbook.pdf",
      mimeType: "application/pdf",
      sizeBytes: BigInt(stored.sizeBytes),
      status: AssetStatus.READY,
      uploadedById: uploaderId,
    },
  });

  const row = await prisma.lessonAttachment.create({
    data: { lessonId, assetId: asset.id, position: 1, title },
  });

  return { file: row, asset };
}

/**
 * Signs in and keeps both cookies.
 *
 * `signInStudent` keeps only the access token, which is all most tests need.
 * Signing *out* is done with the refresh token — that is the one tied to the
 * session row — so a test about a signed-out session that only held the
 * access token would log nothing out and would be testing a live session
 * while believing otherwise. Which is exactly what this one did first time.
 */
async function signInKeepingBoth(email: string): Promise<{ both: string; access: string }> {
  const res = await request(app)
    .post("/api/auth/login")
    .send({ email, password: VALID_PASSWORD });

  const at = cookieValue(res, "at");
  const rt = cookieValue(res, "rt");
  if (at === undefined) throw new Error(`Could not sign in ${email}: ${String(res.status)}`);

  return { both: cookieHeader({ at, rt }), access: cookieHeader({ at }) };
}

/* -- the two halves of a refusal ------------------------------------------- */

/**
 * The answer refused, and gave nothing away while refusing.
 *
 * Both halves, in one assertion, because a test that checked only the status
 * would pass on a 403 that happened to carry the key in its body — and a test
 * that checked only the body would pass on a 200 that returned nothing
 * because the file was missing that day.
 */
function refused(res: request.Response, where: string): void {
  expect(res.status, `${where} answered ${String(res.status)}`).toBeGreaterThanOrEqual(400);

  /*
   * Express's own 404 quotes the address it was given back at you.
   *
   * That is not a leak — it is the sender's own words, and it tells them
   * nothing they did not already type. So the path that was asked for is
   * taken out of the body before the body is searched, and everything else
   * still has to be clean.
   */
  const asked = decodeURIComponent(res.request.url.replace(/^https?:\/\/[^/]+/u, ""));

  const raw =
    typeof res.text === "string" && res.text.length > 0
      ? res.text
      : Buffer.isBuffer(res.body)
        ? res.body.toString("utf8")
        : JSON.stringify(res.body ?? {});
  const body = raw.split(asked).join("<the address that was asked for>");

  for (const secret of SECRETS) {
    expect(body.includes(secret), `${where} leaked ${secret}`).toBe(false);
  }
  /* No storage path either: a prefix in an error message is a map to the
     thing the refusal was protecting. */
  expect(/videos\/[a-z0-9]/iu.test(body), `${where} leaked a storage path`).toBe(false);
}

/* -- the cast -------------------------------------------------------------- */

let owner: { id: string };
let course: { id: string };
let otherCourse: { id: string };

let paid: Awaited<ReturnType<typeof filmedLesson>>;
let free: Awaited<ReturnType<typeof filmedLesson>>;
let draft: Awaited<ReturnType<typeof filmedLesson>>;
let hidden: Awaited<ReturnType<typeof filmedLesson>>;
let other: Awaited<ReturnType<typeof filmedLesson>>;
let paidFile: Awaited<ReturnType<typeof attach>>;

/** Everybody who has not paid, each with whatever cookies they do have. */
let strangers: { who: string; cookies: string }[];
/** The one who has. */
let student: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();

  owner = await createUser({ email: "owner@example.com", role: Role.OWNER });

  course = await createCourse({ isPublished: true });
  const openModule = await createModule(course.id, "Out in the open", 1);
  const shutModule = await createModule(course.id, "Not published", 2);
  await prisma.module.update({ where: { id: shutModule.id }, data: { isPublished: false } });

  paid = await filmedLesson({
    moduleId: openModule.id,
    title: "Paid",
    key: KEYS.paid,
    uploaderId: owner.id,
  });
  free = await filmedLesson({
    moduleId: openModule.id,
    title: "Free",
    key: KEYS.free,
    uploaderId: owner.id,
    isPreview: true,
  });
  draft = await filmedLesson({
    moduleId: openModule.id,
    title: "Draft",
    key: KEYS.draft,
    uploaderId: owner.id,
    isPreview: true,
    isPublished: false,
  });
  hidden = await filmedLesson({
    moduleId: shutModule.id,
    title: "Hidden",
    key: KEYS.hidden,
    uploaderId: owner.id,
    isPreview: true,
  });

  otherCourse = await createCourse();
  const otherModule = await createModule(otherCourse.id, "Someone else's", 1);
  other = await filmedLesson({
    moduleId: otherModule.id,
    title: "Other",
    key: KEYS.other,
    uploaderId: owner.id,
    isPreview: true,
  });

  paidFile = await attach(paid.lesson.id, owner.id, "Paid workbook");

  /* -- the people ---------------------------------------------------------- */

  const payer = await createUser({ email: "payer@example.com" });
  await enrol(payer.id, course.id);
  student = await signInStudent(payer);

  const neverPaid = await createUser({ email: "never@example.com" });
  const neverPaidCookies = await signInStudent(neverPaid);

  const removed = await createUser({ email: "removed@example.com" });
  const grant = await enrol(removed.id, course.id);
  const removedCookies = await signInStudent(removed);
  await revokeEnrolment(grant.id);

  const suspended = await createUser({ email: "suspended@example.com" });
  await enrol(suspended.id, course.id);
  const suspendedCookies = await signInStudent(suspended);
  await prisma.user.update({
    where: { id: suspended.id },
    data: { status: UserStatus.SUSPENDED },
  });

  /*
   * Somebody who paid, signed in, and then signed out.
   *
   * The access token in their browser is still inside its fifteen minutes
   * and still correctly signed. What makes it worthless is that the session
   * behind it was revoked, which only a guard that re-reads the session row
   * on every request can know — so this is the test that would notice if one
   * ever started trusting the token alone.
   */
  const left = await createUser({ email: "left@example.com" });
  await enrol(left.id, course.id);
  const leftSession = await signInKeepingBoth("left@example.com");
  const leftCookies = leftSession.access;
  const goodbye = await request(app).post("/api/auth/logout").set("Cookie", leftSession.both);
  expect(goodbye.status, "the sign-out itself").toBe(204);

  /*
   * A forged token and a mixed one.
   *
   * Forged: signed with a secret that is not the server's, which is what
   * somebody who has read the code but not the environment would produce.
   * Mixed: a real session id belonging to one account, with another
   * account's id in the subject — the shape a token-splicing attempt takes,
   * and the one a guard that trusts the subject without re-reading the
   * session would let through.
   */
  const forged = await new SignJWT({ sid: "whatever" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payer.id)
    .setIssuedAt()
    .setExpirationTime(new Date(Date.now() + 900_000))
    .sign(new TextEncoder().encode("not the server's secret at all"));

  const payersSession = await prisma.session.findFirst({
    where: { userId: payer.id, revokedAt: null },
    select: { id: true },
  });
  const mixed = await new SignJWT({ sid: payersSession?.id ?? "none" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(neverPaid.id)
    .setIssuedAt()
    .setExpirationTime(new Date(Date.now() + 900_000))
    .sign(new TextEncoder().encode(env.JWT_SECRET));

  strangers = [
    { who: "a visitor", cookies: "" },
    { who: "a student who never paid", cookies: neverPaidCookies },
    { who: "a student whose access was removed", cookies: removedCookies },
    { who: "a suspended student", cookies: suspendedCookies },
    { who: "a signed-out session", cookies: leftCookies },
    { who: "a forged token", cookies: cookieHeader({ at: forged }) },
    { who: "a mixed token", cookies: cookieHeader({ at: mixed }) },
    { who: "a token that is not a token", cookies: cookieHeader({ at: "sdf.sdf.sdf" }) },
  ];
}, 60_000);

/** Every address that can hand out a lesson's film, playlist, key or poster. */
function filmRoutes(lessonId: string): string[] {
  return [
    `/api/learn/lessons/${lessonId}`,
    `/api/learn/lessons/${lessonId}/media/master.m3u8`,
    `/api/learn/lessons/${lessonId}/media/720p/index.m3u8`,
    `/api/learn/lessons/${lessonId}/media/720p/00000.ts`,
    `/api/learn/lessons/${lessonId}/key`,
    `/api/learn/lessons/${lessonId}/poster`,
    `/api/course/lessons/${lessonId}/media/master.m3u8`,
    `/api/course/lessons/${lessonId}/media/720p/index.m3u8`,
    `/api/course/lessons/${lessonId}/media/720p/00000.ts`,
    `/api/course/lessons/${lessonId}/key`,
    `/api/course/lessons/${lessonId}/poster`,
    `/api/admin/course/lessons/${lessonId}/video`,
    `/api/admin/course/lessons/${lessonId}/video/media/master.m3u8`,
    `/api/admin/course/lessons/${lessonId}/video/media/720p/00000.ts`,
    `/api/admin/course/lessons/${lessonId}/video/key`,
    `/api/admin/course/lessons/${lessonId}/video/poster`,
  ];
}

/* ========================================================================== */

describe("a paid lesson, to everybody who has not paid for it", () => {
  it("is refused on every route that serves a lesson", async () => {
    for (const stranger of strangers) {
      for (const path of filmRoutes(paid.lesson.id)) {
        const res = await request(app).get(path).set("Cookie", stranger.cookies);
        refused(res, `${stranger.who} at ${path}`);
      }
    }
  }, 120_000);

  it("keeps its attached file, and the course list, to itself", async () => {
    for (const stranger of strangers) {
      for (const path of [
        `/api/learn/files/${paidFile.file.id}`,
        "/api/learn/course",
        `/api/admin/course/lessons/${paid.lesson.id}`,
      ]) {
        const res = await request(app).get(path).set("Cookie", stranger.cookies);
        refused(res, `${stranger.who} at ${path}`);
      }
    }
  }, 60_000);

  it("is not in the public outline, by name, length or film", async () => {
    const res = await request(app).get("/api/course");
    expect(res.status).toBe(200);

    const body = JSON.stringify(res.body);
    /* The paid lesson *is* listed — a visitor is told what is inside — so
       what is checked is that nothing about it can be played: no storage
       key, no asset id, no variant list, no file. */
    expect(body).toContain("Paid");
    expect(body).not.toContain(paid.prefix);
    expect(body).not.toContain(paid.asset.id);
    expect(body).not.toContain("storageKey");
    expect(body).not.toContain("workbook");
    expect(body).not.toContain("Draft");
    expect(body).not.toContain("Hidden");
  });
});

describe("odd spellings of the same address", () => {
  /**
   * Two lists, because they are two different claims.
   *
   * **Traversals** try to leave the lesson's own prefix: for the key file
   * the encoder leaves beside the renditions, for the lesson next door, for
   * anything above. They must fail for every lesson, paid or free, because
   * no lesson's film is a way into another's.
   *
   * **Aliases** are the same film under a stranger spelling: a doubled
   * slash, a `.` segment, a different case, a trailing slash, a null byte, a
   * matrix parameter. They must fail for a *paid* lesson — the lock is on
   * the lesson, not on the spelling — and several of them legitimately
   * succeed for a free one, because a free film is public however it is
   * asked for.
   *
   * Written out rather than generated, because each one is a different idea
   * about how a router might be fooled, and a reader should be able to see
   * which ideas were had.
   */
  function traversals(lessonId: string): string[] {
    return [
      `/api/learn/lessons/${lessonId}/media/..%2fkey.bin`,
      `/api/learn/lessons/${lessonId}/media/..%252fkey.bin`,
      `/api/learn/lessons/${lessonId}/media/%2e%2e%2fkey.bin`,
      `/api/learn/lessons/${lessonId}/media/720p/../../key.bin`,
      `/api/learn/lessons/${lessonId}/media/key.bin`,
      `/api/course/lessons/${lessonId}/media/..%2fkey.bin`,
      `/api/course/lessons/${lessonId}/media/720p/../../../key.bin`,
      `/api/course/lessons/${lessonId}/media/key.bin`,
      `/api/course/lessons/${lessonId}/media/${encodeURIComponent("../")}key.bin`,
      `/api/course/lessons/${lessonId}/media/..%5ckey.bin`,
      `/api/course/lessons/${lessonId}/media/%2e%2e/%2e%2e/key.bin`,
    ];
  }

  function aliases(lessonId: string): string[] {
    return [
      `/api/learn/lessons/${lessonId}/media/./720p/00000.ts`,
      `/api/learn/lessons/${lessonId}/media//720p//00000.ts`,
      `/api/learn/lessons/${lessonId}/media/720p/00000.ts/`,
      `/api/learn/lessons/${lessonId}/media/720p/00000.ts%00.jpg`,
      `/api/learn/lessons/${lessonId}/media/720p/00000.ts;.jpg`,
      `/api/learn/lessons/${lessonId}/key/`,
      `/api/learn/lessons/${lessonId}/MEDIA/720p/00000.ts`,
      `/api/LEARN/lessons/${lessonId}/media/720p/00000.ts`,
      `//api/learn/lessons/${lessonId}/media/720p/00000.ts`,
      `/api/./learn/lessons/${lessonId}/media/720p/00000.ts`,
      `/api/learn/../learn/lessons/${lessonId}/media/720p/00000.ts`,
      `/api/course/lessons/${encodeURIComponent(lessonId)}/media/720p/00000.ts`,
    ];
  }

  it("none of them reaches a paid film, signed out or signed in", async () => {
    for (const cookies of ["", strangers[1]!.cookies]) {
      for (const path of [...traversals(paid.lesson.id), ...aliases(paid.lesson.id)]) {
        const res = await request(app).get(path).set("Cookie", cookies);
        refused(res, `${path} with ${cookies === "" ? "no cookies" : "a stranger's cookies"}`);
      }
    }
  }, 60_000);

  it("and none of them reaches the key file beside a free film either", async () => {
    /* The free lesson's film is public; the key file the encoder leaves next
       to it is not, and neither is anything above the prefix. Only the
       traversals, then — the aliases are the free film itself, which is
       allowed to answer. */
    for (const path of traversals(free.lesson.id)) {
      const res = await request(app).get(path);
      refused(res, path);
    }
  }, 60_000);
});

describe("headers and cookies somebody might invent", () => {
  const INVENTED: Record<string, string>[] = [
    { "X-Enrolled": "true" },
    { "X-Admin": "1" },
    { "X-Role": "OWNER" },
    { "X-User-Id": "whoever" },
    { "X-Forwarded-User": "payer@example.com" },
    { "X-Forwarded-For": "127.0.0.1" },
    { Authorization: "Bearer let-me-in" },
    { "X-Original-URL": "/api/admin" },
    { "X-Rewrite-URL": "/api/admin" },
    { "X-HTTP-Method-Override": "GET" },
  ];

  it("changes nothing about a paid film", async () => {
    for (const headers of INVENTED) {
      const res = await request(app)
        .get(`/api/learn/lessons/${paid.lesson.id}/media/720p/00000.ts`)
        .set(headers);
      refused(res, JSON.stringify(headers));
    }
  }, 60_000);

  it("and neither do invented cookies", async () => {
    const jars = [
      cookieHeader({ enrolled: "1" }),
      cookieHeader({ role: "OWNER" }),
      cookieHeader({ isEnrolled: "true", at: undefined }),
      cookieHeader({ admin: "1" }),
      `${strangers[1]!.cookies}; enrolled=1; role=OWNER`,
    ];

    for (const jar of jars) {
      for (const path of [
        `/api/learn/lessons/${paid.lesson.id}/key`,
        `/api/admin/course/lessons/${paid.lesson.id}/video/key`,
      ]) {
        const res = await request(app).get(path).set("Cookie", jar);
        refused(res, `${path} with ${jar}`);
      }
    }
  }, 60_000);
});

describe("going straight at the storage", () => {
  it("there is no route that serves the storage directory", async () => {
    for (const path of [
      `/${paid.prefix}/720p/00000.ts`,
      `/storage/${paid.prefix}/720p/00000.ts`,
      `/api/${paid.prefix}/720p/00000.ts`,
      `/api/media/${paid.prefix}/720p/00000.ts`,
      `/files/${paidFile.asset.storageKey}`,
      `/api/files/${paidFile.asset.storageKey}`,
      "/api/learn/../../etc/passwd",
    ]) {
      const res = await request(app).get(path);
      refused(res, path);
    }
  }, 60_000);

  it("the public picture route will not serve a lesson's film or file", async () => {
    /* `/api/site/media/:assetId` exists for the home page's pictures. Given a
       lesson's video asset or an attached workbook it must answer as though
       there were nothing there — which is true, from its point of view. */
    for (const assetId of [paid.asset.id, free.asset.id, paidFile.asset.id]) {
      const res = await request(app).get(`/api/site/media/${assetId}`);
      refused(res, `/api/site/media/${assetId}`);
    }
  });
});

describe("granting yourself access", () => {
  it("cannot be done while signing up", async () => {
    const res = await request(app).post("/api/auth/register").send({
      email: "sneaky@example.com",
      password: VALID_PASSWORD,
      role: "OWNER",
      isEnrolled: true,
      enrollments: [{ courseId: course.id }],
    });

    /* Either the strict schema refuses the extra keys outright, or the
       account is made and the extras ignored. Both are fine; what is not
       fine is an account that comes out of it able to watch. */
    const made = await prisma.user.findUnique({ where: { email: "sneaky@example.com" } });
    if (made !== null) {
      expect(made.role).toBe(Role.STUDENT);
      expect(await prisma.enrollment.count({ where: { userId: made.id } })).toBe(0);

      const cookies = await signInStudent({ email: "sneaky@example.com" }).catch(() => "");
      if (cookies !== "") {
        refused(
          await request(app)
            .get(`/api/learn/lessons/${paid.lesson.id}/key`)
            .set("Cookie", cookies),
          "the sneaky sign-up",
        );
      }
    } else {
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
  });

  it("cannot be done through the coupon quote", async () => {
    const before = await prisma.enrollment.count({ where: { courseId: course.id } });

    for (const body of [
      { code: "NOPE", enrol: true },
      { code: "NOPE", payCents: 0 },
      { code: "NOPE", courseId: course.id, grant: true },
      { payCents: 0 },
    ]) {
      const res = await request(app).post("/api/checkout/quote").send(body);
      // Whatever it answers, nobody is enrolled by asking what a code is worth.
      expect(await prisma.enrollment.count({ where: { courseId: course.id } })).toBe(before);
      if (res.status === 200) {
        expect(res.body).not.toHaveProperty("enrolled");
        expect(JSON.stringify(res.body)).not.toContain(paid.prefix);
      }
    }
  });

  it("cannot be done through an admin route without being the admin", async () => {
    for (const stranger of strangers) {
      for (const call of [
        { method: "post" as const, path: "/api/admin/students/grant", body: { courseId: course.id } },
        { method: "put" as const, path: "/api/admin/course", body: { isPublished: true } },
        {
          method: "patch" as const,
          path: `/api/admin/course/lessons/${paid.lesson.id}`,
          body: { isPreview: true },
        },
      ]) {
        const res = await request(app)[call.method](call.path)
          .set("Cookie", stranger.cookies)
          .send(call.body);

        expect(res.status, `${stranger.who} at ${call.path}`).toBeGreaterThanOrEqual(400);
      }
    }

    // And the lesson is still not free, whatever was sent at it.
    const after = await prisma.lesson.findUniqueOrThrow({ where: { id: paid.lesson.id } });
    expect(after.isPreview).toBe(false);
  }, 60_000);
});

/* ========================================================================== */

describe("the free lesson routes, which are the newest way in", () => {
  it("answer a paid lesson exactly as they answer a lesson that is not there", async () => {
    /*
     * The same 404, word for word.
     *
     * A different status, a different code, or a different sentence would be
     * an oracle: ask for ten thousand ids and the ones that answer
     * differently are the paid lessons. The pair is compared rather than
     * matched against a constant, so the two cannot drift apart later.
     */
    for (const suffix of ["/media/master.m3u8", "/media/720p/00000.ts", "/key", "/poster"]) {
      const forPaid = await request(app).get(`/api/course/lessons/${paid.lesson.id}${suffix}`);
      const forNothing = await request(app).get(`/api/course/lessons/${ABSENT}${suffix}`);

      expect(forPaid.status, suffix).toBe(forNothing.status);
      expect(forPaid.body, suffix).toEqual(forNothing.body);
      refused(forPaid, `the paid lesson at ${suffix}`);
    }
  });

  it("answer a draft, a lesson in an unpublished module and another course's the same way", async () => {
    for (const lesson of [draft, hidden, other]) {
      for (const suffix of ["/media/720p/00000.ts", "/key", "/poster"]) {
        const res = await request(app).get(`/api/course/lessons/${lesson.lesson.id}${suffix}`);
        const nothing = await request(app).get(`/api/course/lessons/${ABSENT}${suffix}`);
        expect(res.status, `${lesson.lesson.title}${suffix}`).toBe(nothing.status);
        refused(res, `${lesson.lesson.title}${suffix}`);
      }
    }
  }, 60_000);

  it("cannot be walked from one lesson's film to another's", async () => {
    /* The free lesson is open. Starting there, every way of naming a
       neighbour's prefix or the key beside it has to fail. */
    for (const name of [
      `../${paid.prefix.split("/").pop() ?? ""}/720p/00000.ts`,
      `..%2f..%2f${paid.prefix}%2f720p%2f00000.ts`,
      `../../${paid.prefix}/720p/00000.ts`,
      "key.bin",
      "../key.bin",
      "720p/../key.bin",
    ]) {
      const res = await request(app).get(
        `/api/course/lessons/${free.lesson.id}/media/${name}`,
      );
      refused(res, `the free film reaching ${name}`);
    }
  });

  it("serve the free film itself, which is the whole point of them", async () => {
    const playlist = await request(app).get(
      `/api/course/lessons/${free.lesson.id}/media/master.m3u8`,
    );
    expect(playlist.status).toBe(200);
    expect(playlist.text).toContain("#EXTM3U");

    const segment = await request(app).get(
      `/api/course/lessons/${free.lesson.id}/media/720p/00000.ts`,
    );
    expect(segment.status).toBe(200);

    const key = await request(app).get(`/api/course/lessons/${free.lesson.id}/key`);
    expect(key.status).toBe(200);
    expect(Buffer.from(key.body as ArrayBuffer)).toEqual(KEYS.free);

    expect((await request(app).get(`/api/course/lessons/${free.lesson.id}/poster`)).status).toBe(
      200,
    );
  });

  it("have no files attached to them at all", async () => {
    const { file } = await attach(free.lesson.id, owner.id, "Free workbook");
    for (const path of [`/api/course/lessons/${free.lesson.id}/files/${file.id}`,
      `/api/course/files/${file.id}`,
      `/api/learn/files/${file.id}`]) {
      refused(await request(app).get(path), path);
    }
  });
});

describe("a free lesson stops being free the moment it is told to", () => {
  /** The film, asked for the way a player asks for it. */
  const film = (lessonId: string) =>
    request(app).get(`/api/course/lessons/${lessonId}/media/720p/00000.ts`);

  it("plays, and then does not, when the free switch goes off", async () => {
    expect((await film(free.lesson.id)).status).toBe(200);

    await prisma.lesson.update({ where: { id: free.lesson.id }, data: { isPreview: false } });

    refused(await film(free.lesson.id), "the very next request");
    refused(await request(app).get(`/api/course/lessons/${free.lesson.id}/key`), "its key");
  });

  it("plays, and then does not, when the lesson is unpublished", async () => {
    expect((await film(free.lesson.id)).status).toBe(200);
    await prisma.lesson.update({ where: { id: free.lesson.id }, data: { isPublished: false } });
    refused(await film(free.lesson.id), "the very next request");
  });

  it("plays, and then does not, when its module is unpublished", async () => {
    expect((await film(free.lesson.id)).status).toBe(200);
    await prisma.module.update({
      where: { id: free.lesson.moduleId },
      data: { isPublished: false },
    });
    refused(await film(free.lesson.id), "the very next request");
  });

  it("plays, and then does not, when the course is unpublished", async () => {
    expect((await film(free.lesson.id)).status).toBe(200);
    await prisma.course.update({ where: { id: course.id }, data: { isPublished: false } });

    refused(await film(free.lesson.id), "the very next request");
    expect((await request(app).get("/api/course")).status).toBe(404);
  });

  it("and the same goes for its video being taken away", async () => {
    expect((await film(free.lesson.id)).status).toBe(200);
    await prisma.asset.update({
      where: { id: free.asset.id },
      data: { status: AssetStatus.PROCESSING },
    });
    refused(await film(free.lesson.id), "a film that is no longer ready");
  });
});

/* ========================================================================== */

describe("the control: a student who paid opens everything", () => {
  /**
   * Without this, every test above would pass against a server that had
   * stopped serving lessons altogether — which is a way of keeping the
   * promise that nobody wants.
   */
  it("plays the paid film, takes its key, and downloads its file", async () => {
    const get = (path: string) => request(app).get(path).set("Cookie", student);

    const master = await get(`/api/learn/lessons/${paid.lesson.id}/media/master.m3u8`);
    expect(master.status).toBe(200);
    expect(master.text).toContain("#EXTM3U");

    const rendition = await get(`/api/learn/lessons/${paid.lesson.id}/media/720p/index.m3u8`);
    expect(rendition.status).toBe(200);

    const segment = await get(`/api/learn/lessons/${paid.lesson.id}/media/720p/00000.ts`);
    expect(segment.status).toBe(200);
    // `video/mp2t`, so supertest hands it over as bytes rather than text.
    expect(Buffer.from(segment.body as ArrayBuffer).toString("utf8")).toContain("segment of Paid");

    const key = await get(`/api/learn/lessons/${paid.lesson.id}/key`);
    expect(key.status).toBe(200);
    expect(Buffer.from(key.body as ArrayBuffer)).toEqual(KEYS.paid);

    expect((await get(`/api/learn/lessons/${paid.lesson.id}/poster`)).status).toBe(200);
    expect((await get(`/api/learn/lessons/${paid.lesson.id}`)).status).toBe(200);
    expect((await get("/api/learn/course")).status).toBe(200);

    const file = await get(`/api/learn/files/${paidFile.file.id}`);
    expect(file.status).toBe(200);
    // `application/pdf`, so it arrives as bytes too.
    expect(Buffer.from(file.body as ArrayBuffer).toString("utf8")).toContain(
      "workbook for Paid workbook",
    );
  }, 60_000);

  it("keeps an attached file when the lesson stops being free", async () => {
    /* The question item 11 asks: marking a lesson free, or not free, is about
       what a visitor may watch. It must not change what a student who paid
       may download. */
    const { file } = await attach(free.lesson.id, owner.id, "Free workbook");
    const get = (path: string) => request(app).get(path).set("Cookie", student);

    expect((await get(`/api/learn/files/${file.id}`)).status).toBe(200);
    await prisma.lesson.update({ where: { id: free.lesson.id }, data: { isPreview: false } });
    expect((await get(`/api/learn/files/${file.id}`)).status).toBe(200);
  });

  it("but still cannot reach another course's lesson", async () => {
    for (const path of filmRoutes(other.lesson.id)) {
      refused(await request(app).get(path).set("Cookie", student), `a payer at ${path}`);
    }
  }, 60_000);
});

/* ========================================================================== */

/**
 * The payment stage, asked the only question this file asks.
 *
 * Not "does paying work" — `payment.card.test.ts` and `payment.instapay.test.ts`
 * ask that at length. The question here is the one this file exists for: after
 * each way a payment can be *refused*, are the paid lessons still shut?
 *
 * Every case below ends with the same two assertions, against the same routes
 * as everything above: no live enrolment, and every film route refusing. A
 * payment bug that opened a course would show up here as a lesson that plays,
 * which is the form anybody reading this file would recognise.
 */
describe("what a refused payment leaves behind", () => {
  let fake: FakeXpay;
  /** Somebody signed in who has paid for nothing. */
  let hopeful: { id: string; email: string };
  let hopefulCookies: string;

  beforeEach(async () => {
    fake = useFakeXpay();

    await prisma.course.update({
      where: { id: course.id },
      data: { priceCents: 250_000, isEnrollmentOpen: true },
    });

    hopeful = await createUser({ email: "hopeful@example.com", emailVerified: true });
    hopefulCookies = await signInStudent(hopeful);
  });

  afterEach(() => {
    fake.restore();
  });

  /** The whole point: nothing was sold, and nothing plays. */
  async function stillShut(where: string): Promise<void> {
    const live = await prisma.enrollment.count({
      where: { userId: hopeful.id, revokedAt: null },
    });
    expect(live, `${where}: an enrolment appeared`).toBe(0);

    const paidRows = await prisma.payment.count({
      where: { userId: hopeful.id, status: "PAID" },
    });
    expect(paidRows, `${where}: a payment was marked paid`).toBe(0);

    for (const path of filmRoutes(paid.lesson.id)) {
      refused(
        await request(app).get(path).set("Cookie", hopefulCookies),
        `${where} at ${path}`,
      );
    }
  }

  /** A started card attempt, with its session id. */
  async function anAttempt(): Promise<{ paymentId: string; sessionId: string }> {
    const res = await request(app)
      .post("/api/checkout/card")
      .set("Cookie", hopefulCookies)
      .send({ code: null });
    expect(res.status).toBe(200);

    const payment = await prisma.payment.findFirstOrThrow({
      where: { userId: hopeful.id },
      select: { id: true, sessionId: true },
    });
    return { paymentId: payment.id, sessionId: payment.sessionId ?? "" };
  }

  /** A delivery signed with whatever secret is given. */
  function deliver(body: unknown, options: { secret?: string; atMs?: number } = {}) {
    const raw = Buffer.from(JSON.stringify(body));
    const secret = options.secret ?? env.XPAY_WEBHOOK_SECRET ?? "whsec_missing";
    return request(app)
      .post("/api/webhooks/xpay")
      .set("XPay-Signature", signBody(raw, secret, options.atMs ?? Date.now()))
      .set("Content-Type", "application/json")
      // A string, not a Buffer: superagent JSON-encodes a Buffer, which would
      // change the bytes the signature covers.
      .send(raw.toString("utf8"));
  }

  function paidEvent(
    sessionId: string,
    paymentId: string,
    overrides: Record<string, unknown> = {},
  ) {
    return {
      id: `evt_test_${Math.random().toString(36).slice(2, 10)}`,
      object: "event",
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          id: sessionId,
          object: "checkout.session",
          status: "complete",
          paymentStatus: "paid",
          isExpired: false,
          amountTotal: 250_000,
          currency: "EGP",
          metadata: { paymentId },
          paymentIntentId: "pi_test_0001",
          ...overrides,
        },
      },
    };
  }

  it("leaves them shut after a forged signature", async () => {
    const { paymentId, sessionId } = await anAttempt();
    fake.pay(sessionId);

    const res = await deliver(paidEvent(sessionId, paymentId), {
      secret: "whsec_not_ours_at_all",
    });
    expect(res.status).toBe(400);

    await stillShut("a forged signature");
  });

  it("leaves them shut after a missing signature", async () => {
    const { paymentId, sessionId } = await anAttempt();
    fake.pay(sessionId);

    const res = await request(app)
      .post("/api/webhooks/xpay")
      .set("Content-Type", "application/json")
      .send(JSON.stringify(paidEvent(sessionId, paymentId)));
    expect(res.status).toBe(400);

    await stillShut("a missing signature");
  });

  it("leaves them shut after a signature that is too old", async () => {
    const { paymentId, sessionId } = await anAttempt();
    fake.pay(sessionId);

    const res = await deliver(paidEvent(sessionId, paymentId), {
      atMs: Date.now() - 10 * 60 * 1000,
    });
    expect(res.status).toBe(400);

    await stillShut("an old signature");
  });

  it("leaves them shut when the body was altered after signing", async () => {
    const { paymentId, sessionId } = await anAttempt();
    fake.pay(sessionId);

    const event = paidEvent(sessionId, paymentId);
    const raw = Buffer.from(JSON.stringify(event));
    const signature = signBody(raw, env.XPAY_WEBHOOK_SECRET ?? "whsec_missing");

    const res = await request(app)
      .post("/api/webhooks/xpay")
      .set("XPay-Signature", signature)
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ ...event, type: "charge.refunded" }));
    expect(res.status).toBe(400);

    await stillShut("an altered body");
  });

  it("leaves them shut when the amount does not match", async () => {
    const { paymentId, sessionId } = await anAttempt();
    fake.pay(sessionId);

    const res = await deliver(paidEvent(sessionId, paymentId, { amountTotal: 100 }));
    expect(res.status).toBe(200);

    await stillShut("a wrong amount");
  });

  it("leaves them shut when the currency does not match", async () => {
    const { paymentId, sessionId } = await anAttempt();
    fake.pay(sessionId);

    const res = await deliver(paidEvent(sessionId, paymentId, { currency: "USD" }));
    expect(res.status).toBe(200);

    await stillShut("a wrong currency");
  });

  it("leaves them shut when the metadata names another payment", async () => {
    const { sessionId } = await anAttempt();
    fake.pay(sessionId);

    const res = await deliver(paidEvent(sessionId, "some-other-payment-id"));
    expect(res.status).toBe(200);

    await stillShut("metadata naming another payment");
  });

  it("leaves them shut for a live event on a test server", async () => {
    const { paymentId, sessionId } = await anAttempt();
    fake.pay(sessionId);

    const res = await deliver({ ...paidEvent(sessionId, paymentId), livemode: true });
    expect(res.status).toBe(200);

    await stillShut("a live event in test mode");
  });

  it("leaves them shut when the session completed without being paid", async () => {
    const { paymentId, sessionId } = await anAttempt();

    const res = await deliver(paidEvent(sessionId, paymentId, { paymentStatus: "unpaid" }));
    expect(res.status).toBe(200);

    await stillShut("completed but unpaid");
  });

  it("leaves them shut when a browser sends an amount, a price or “paid”", async () => {
    for (const body of [
      { payCents: 1 },
      { code: null, amountCents: 1 },
      { code: null, priceCents: 1 },
      { code: null, status: "PAID" },
      { code: null, paid: true },
    ]) {
      for (const route of ["/api/checkout/card", "/api/checkout/instapay"]) {
        const res = await request(app).post(route).set("Cookie", hopefulCookies).send(body);
        expect(res.status, `${route} ${JSON.stringify(body)}`).toBe(422);
      }
    }

    await stillShut("a browser sending its own figures");
  });

  it("leaves them shut while a transfer is only waiting", async () => {
    const res = await request(app)
      .post("/api/checkout/instapay")
      .set("Cookie", hopefulCookies)
      .send({ code: null });
    expect(res.status).toBe(200);

    // Saying "I have paid" is not paying.
    await stillShut("a transfer waiting for review");
  });

  it("leaves them shut after the owner says the transfer did not arrive", async () => {
    await request(app)
      .post("/api/checkout/instapay")
      .set("Cookie", hopefulCookies)
      .send({ code: null });

    const payment = await prisma.payment.findFirstOrThrow({ where: { userId: hopeful.id } });
    await refuseTransfer(payment.id, "No transfer under that name", {
      actorId: owner.id,
      origin: {},
    });

    await stillShut("a refused transfer");
  });

  it("shuts them again after a full refund", async () => {
    const { paymentId, sessionId } = await anAttempt();
    fake.pay(sessionId);
    await deliver(paidEvent(sessionId, paymentId));

    // It really did open first — otherwise this test would pass against a
    // server that never opened anything.
    expect(
      await prisma.enrollment.count({ where: { userId: hopeful.id, revokedAt: null } }),
    ).toBe(1);
    expect(
      (await request(app).get(`/api/learn/lessons/${paid.lesson.id}`).set("Cookie", hopefulCookies))
        .status,
    ).toBe(200);

    await deliver({
      id: `evt_test_${Math.random().toString(36).slice(2, 10)}`,
      object: "event",
      type: "charge.refunded",
      livemode: false,
      data: {
        object: {
          id: "ch_test_1",
          object: "charge",
          amount: 250_000,
          amountRefunded: 250_000,
          paymentIntentId: "pi_test_0001",
        },
      },
    });

    const live = await prisma.enrollment.count({
      where: { userId: hopeful.id, revokedAt: null },
    });
    expect(live).toBe(0);

    for (const path of filmRoutes(paid.lesson.id)) {
      refused(
        await request(app).get(path).set("Cookie", hopefulCookies),
        `a refunded student at ${path}`,
      );
    }
  }, 60_000);
});

/**
 * The home page is the one public thing that serves files, so it is the one
 * place a lesson's film could escape through.
 *
 * `/api/site/media/:assetId` hands any asset to anybody, on one condition:
 * a row on the home page points at it. That rule is right — the front page
 * has to show its pictures — but it makes the home page's rows the edge of
 * the paywall. A lesson video that became one of those rows would be public
 * to the whole internet, and the owner would do it by choosing the wrong
 * file from a list rather than by meaning any harm.
 *
 * So there are two locks, and these tests are about both:
 *
 * 1. The **save** refuses an asset that was not uploaded for the home page
 *    (`site-media.ts`). A lesson's video can never become a row.
 * 2. The **route** refuses anything no row points at. Even if the first
 *    lock were somehow passed, nothing is served until a row exists.
 */
describe("a lesson's film cannot be let out through the home page", () => {
  /** The asset id of the paid lesson's video — the thing worth stealing. */
  async function lessonVideoAssetId(): Promise<string> {
    const lesson = await prisma.lesson.findUniqueOrThrow({
      where: { id: paid.lesson.id },
      select: { videoAssetId: true },
    });
    expect(lesson.videoAssetId).not.toBeNull();
    return lesson.videoAssetId ?? "";
  }

  it("is not served by the public picture route, because nothing points at it", async () => {
    const assetId = await lessonVideoAssetId();

    for (const path of [
      `/api/site/media/${assetId}`,
      `/api/site/media/${assetId}/poster`,
    ]) {
      // A visitor, a student who paid for a different course, and the owner:
      // the route has no notion of who is asking, and must not grow one.
      const res = await request(app).get(path);
      expect(res.status, `a visitor at ${path}`).toBe(404);
    }
  });

  it("cannot be made into a film on the home page, however it is asked for", async () => {
    const assetId = await lessonVideoAssetId();
    const owner = await setUpOwner();
    const jar = await adminCookies(owner);

    const base = {
      heroKicker: { en: "A course", ar: "كورس" },
      heroTitle: { en: "Headline", ar: "عنوان" },
      heroSubtitle: { en: "", ar: "" },
      heroCtaLabel: { en: "Join", ar: "اشترك" },
      mentorName: { en: "Mohamed Fayed", ar: "محمد فايد" },
      mentorRole: { en: "", ar: "" },
      mentorBio: { en: "", ar: "" },
      footerDescription: { en: "Footer.", ar: "تذييل." },
      galleryLead: { en: "Lead.", ar: "مقدمة." },
      audiences: [
        { heading: { en: "A", ar: "أ" }, body: { en: "x", ar: "س" } },
        { heading: { en: "B", ar: "ب" }, body: { en: "y", ar: "ص" } },
      ],
      numbers: [
        { value: 1, suffix: "+", label: { en: "one", ar: "واحد" } },
        { value: 2, suffix: "+", label: { en: "two", ar: "اتنين" } },
      ],
      trailerAssetId: null,
      trailerPosterAssetId: null,
      mentorPhotoAssetId: null,
      films: [],
      logos: [],
      questions: [],
    };

    // Every slot the lesson's asset could be smuggled into.
    const attempts: { what: string; home: Record<string, unknown> }[] = [
      { what: "the trailer", home: { ...base, trailerAssetId: assetId } },
      { what: "the trailer's poster", home: { ...base, trailerPosterAssetId: assetId } },
      { what: "the mentor's photo", home: { ...base, mentorPhotoAssetId: assetId } },
      {
        what: "a showcase film",
        home: {
          ...base,
          films: [
            {
              id: null,
              assetId,
              caption: { en: "Work", ar: "عمل" },
              isVisible: true,
              isInScene: true,
            },
          ],
        },
      },
      {
        what: "a client logo",
        home: {
          ...base,
          logos: [{ id: null, assetId, name: { en: "Brand", ar: "براند" }, isVisible: true }],
        },
      },
    ];

    for (const attempt of attempts) {
      const res = await request(app)
        .put("/api/admin/site/home")
        .set("Cookie", jar)
        .send({ savedAt: null, home: attempt.home });

      expect(res.status, `as ${attempt.what}`).toBe(422);
      expect(
        (res.body as { error: { code: string } }).error.code,
        `as ${attempt.what}`,
      ).toBe("NOT_A_HOME_PAGE_FILE");

      // And nothing was written on the way to being refused.
      expect(await prisma.showcaseItem.count(), `as ${attempt.what}`).toBe(0);
      expect(await prisma.clientLogo.count(), `as ${attempt.what}`).toBe(0);

      // Still 404, which is the second lock: no row points at it.
      const served = await request(app).get(`/api/site/media/${assetId}`);
      expect(served.status, `served after trying ${attempt.what}`).toBe(404);
    }
  }, 60_000);

  it("stays refused even when a row is forced into the database directly", async () => {
    /*
     * The save is the lock, but suppose it were bypassed entirely — a bad
     * migration, a fixture, a future route that forgets. The asset would
     * then be served, because the public route's rule is "a row points at
     * it" and a row would.
     *
     * That is worth knowing and worth writing down rather than pretending
     * otherwise: this test states the limit exactly. What it proves is that
     * the paywalled *lesson* routes still refuse — the film being public
     * does not grant anybody the lesson, its key or its other renditions.
     */
    const assetId = await lessonVideoAssetId();

    await prisma.clientLogo.create({
      data: { name: "Forced", assetId, position: 1, isVisible: true },
    });

    // The lesson itself is as shut as it ever was.
    for (const stranger of strangers) {
      for (const path of filmRoutes(paid.lesson.id)) {
        const res = await request(app).get(path).set("Cookie", stranger.cookies);
        refused(res, `${stranger.who} at ${path}`);
      }
    }
  }, 120_000);
});
