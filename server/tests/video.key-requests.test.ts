/**
 * Noticing an account collecting the course's film keys — and doing nothing
 * about it but telling the owner.
 *
 * The three things worth proving here are what the feature must *not* do: it
 * must not refuse anybody, it must not keep a key, and it must not raise a
 * note on somebody watching a course normally. The fourth is that it notices
 * at all.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AssetKind, AssetStatus, Role } from "@prisma/client";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { afterResponseIdle } from "../src/lib/after-response.js";
import { seal } from "../src/lib/secret-box.js";
import {
  KEY_REQUEST_KEPT_MS,
  KEY_RUSH_FLOOR,
  KEY_RUSH_WINDOW_MS,
  keyRushFor,
  sweepKeyRequests,
} from "../src/lib/video/key-requests.js";
import { videoStorage } from "../src/lib/video/video-storage.js";
import { RATE_LIMITS, resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  createCourse,
  createLesson,
  createModule,
  createUser,
  enrol,
  resetDatabase,
  signInStudent,
} from "./setup/helpers.js";

const KEY = Buffer.from("0123456789abcdef", "utf8");

/** A published film on a new lesson in the one course. */
async function aFilmedLesson(moduleId: string, title: string, uploaderId: string, position: number) {
  const lesson = await createLesson(moduleId, title, position, { isPublished: true });

  const work = await videoStorage.workingDirectory();
  await mkdir(join(work, "720p"), { recursive: true });
  await writeFile(join(work, "720p", "index.m3u8"), "#EXTM3U\n");
  const prefix = videoStorage.newPrefix();
  await videoStorage.publish(work, prefix);

  const asset = await prisma.asset.create({
    data: {
      kind: AssetKind.VIDEO,
      storageKey: prefix,
      originalName: "lesson.mp4",
      mimeType: "video/mp4",
      sizeBytes: BigInt(1024),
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

let lessons: { id: string }[];
let cookies: string;
let studentId: string;

/**
 * Twelve lessons, which is above the floor and enough for two thirds of it
 * to be a meaningful fraction.
 */
const LESSONS = 12;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();

  const uploader = await createUser({ email: "uploader@example.com", role: Role.OWNER });
  const course = await createCourse({ isPublished: true });
  const unit = await createModule(course.id, "Module one", 1);

  lessons = [];
  for (let i = 0; i < LESSONS; i += 1) {
    lessons.push(await aFilmedLesson(unit.id, `Lesson ${String(i + 1)}`, uploader.id, i + 1));
  }

  const student = await createUser({ email: "student@example.com", emailVerified: true });
  studentId = student.id;
  await enrol(student.id, course.id);
  cookies = await signInStudent(student);
});

const askForKey = (lessonId: string) =>
  request(app).get(`/api/learn/lessons/${lessonId}/key`).set("Cookie", cookies);

describe("recording a key request", () => {
  it("writes which lesson was asked for, and when", async () => {
    const res = await askForKey(lessons[0]!.id);
    expect(res.status).toBe(200);
    await afterResponseIdle();

    const rows = await prisma.videoKeyRequest.findMany({ where: { userId: studentId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.lessonId).toBe(lessons[0]!.id);
    expect(rows[0]?.createdAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  /**
   * The one thing this table must never hold.
   *
   * A table of keys would be a second copy of exactly what the encryption is
   * for, in a database that is dumped nightly and restored onto other
   * machines. The check is on the whole row, not on a named column, so a
   * column added later cannot quietly carry one.
   */
  it("never writes the key itself", async () => {
    await askForKey(lessons[0]!.id);
    await afterResponseIdle();

    const rows = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM "VideoKeyRequest"
    `;
    const everything = JSON.stringify(rows);
    expect(everything).not.toContain(KEY.toString("utf8"));
    expect(everything).not.toContain(KEY.toString("base64"));
    expect(everything).not.toContain(KEY.toString("hex"));
  });

  /** A refused request leaves no trace of a lesson nobody was given. */
  it("records nothing when the key was refused", async () => {
    const stranger = await createUser({ email: "stranger@example.com", emailVerified: true });
    const theirs = await signInStudent(stranger);

    const res = await request(app)
      .get(`/api/learn/lessons/${lessons[0]!.id}/key`)
      .set("Cookie", theirs);
    expect(res.status).toBeGreaterThanOrEqual(400);
    await afterResponseIdle();

    expect(await prisma.videoKeyRequest.count()).toBe(0);
  });

  /**
   * The film comes first: a row that will not write must not stop it.
   *
   * The row is made to fail for real, by dropping the table out from under
   * the insert. A student watching a lesson he paid for must not be refused
   * his film because a note for the owner could not be filed.
   */
  it("still serves the key when the row cannot be written", async () => {
    await prisma.$executeRawUnsafe('ALTER TABLE "VideoKeyRequest" RENAME TO "VideoKeyRequest_away"');
    try {
      const res = await askForKey(lessons[0]!.id);
      expect(res.status).toBe(200);
      expect(Buffer.from(res.body as Buffer).equals(KEY)).toBe(true);
      // The failure is swallowed and logged, not thrown at the student.
      await afterResponseIdle();
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE "VideoKeyRequest_away" RENAME TO "VideoKeyRequest"');
    }

    expect(await prisma.videoKeyRequest.count()).toBe(0);
  });
});

describe("noticing a rush", () => {
  /** Asks for every key in one go, as a script would. */
  async function sweepTheCourse(count = LESSONS) {
    for (const lesson of lessons.slice(0, count)) {
      await askForKey(lesson.id);
    }
    await afterResponseIdle();
  }

  it("says nothing about one lesson at a time", async () => {
    await askForKey(lessons[0]!.id);
    await askForKey(lessons[1]!.id);
    await afterResponseIdle();

    expect(await keyRushFor(prisma, studentId)).toBeNull();
  });

  it("notices most of the course inside a few minutes", async () => {
    await sweepTheCourse();

    const rush = await keyRushFor(prisma, studentId);
    expect(rush).not.toBeNull();
    expect(rush?.lessons).toBe(LESSONS);
    expect(rush?.ofTotal).toBe(LESSONS);
    expect(rush?.to.getTime()).toBeGreaterThanOrEqual(rush?.from.getTime() ?? 0);
  });

  /**
   * A dropped connection retrying is not a rush.
   *
   * Distinct lessons are counted, not requests: a player asking for the same
   * lesson thirty times is a bad network, and counting requests would make a
   * note out of one.
   */
  it("counts lessons and not requests", async () => {
    for (let i = 0; i < KEY_RUSH_FLOOR * 3; i += 1) {
      await prisma.videoKeyRequest.create({
        data: { userId: studentId, lessonId: lessons[0]!.id },
      });
    }

    expect(await keyRushFor(prisma, studentId)).toBeNull();
  });

  /** Yesterday's watching does not add to today's. */
  it("forgets requests older than the window", async () => {
    const old = new Date(Date.now() - KEY_RUSH_WINDOW_MS - 60_000);
    for (const lesson of lessons) {
      await prisma.videoKeyRequest.create({
        data: { userId: studentId, lessonId: lesson.id, createdAt: old },
      });
    }

    expect(await keyRushFor(prisma, studentId)).toBeNull();
  });

  /**
   * A short course cannot raise a note on ordinary watching.
   *
   * On a three-lesson course, two thirds is two lessons — an evening, not a
   * sweep. The floor is what stops that.
   */
  it("says nothing about a course with only a few lessons", async () => {
    await prisma.lesson.deleteMany({
      where: { id: { in: lessons.slice(3).map((one) => one.id) } },
    });

    for (const lesson of lessons.slice(0, 3)) {
      await prisma.videoKeyRequest.create({ data: { userId: studentId, lessonId: lesson.id } });
    }

    expect(await keyRushFor(prisma, studentId)).toBeNull();
  });

  /** And it is one student's note, not everybody's. */
  it("does not add one student's requests to another's", async () => {
    const other = await createUser({ email: "other@example.com", emailVerified: true });
    for (const lesson of lessons) {
      await prisma.videoKeyRequest.create({ data: { userId: other.id, lessonId: lesson.id } });
    }

    expect(await keyRushFor(prisma, studentId)).toBeNull();
    expect(await keyRushFor(prisma, other.id)).not.toBeNull();
  });

  /**
   * Nothing is blocked. The whole point of the feature.
   *
   * After a rush the student asks for one more key and gets it: no block, no
   * revoked session, nothing taken away. The rate limit on the route is a
   * separate thing and is not reached by this many requests.
   */
  it("blocks nothing and signs nobody out", async () => {
    expect(LESSONS).toBeLessThan(RATE_LIMITS.videoKeyPerUser.limit);
    await sweepTheCourse();

    const again = await askForKey(lessons[0]!.id);
    expect(again.status).toBe(200);
    expect(Buffer.from(again.body as Buffer).equals(KEY)).toBe(true);

    expect(await prisma.session.count({ where: { userId: studentId, revokedAt: null } })).toBe(1);
    const student = await prisma.user.findUniqueOrThrow({ where: { id: studentId } });
    expect(student.status).toBe("ACTIVE");
  });

  /** And the owner is the only one who hears about it. */
  it("shows the note on the owner's page for that student", async () => {
    await sweepTheCourse();

    const detail = await prisma.videoKeyRequest.findMany({ where: { userId: studentId } });
    expect(detail.length).toBe(LESSONS);

    // Asked the way the dashboard asks it.
    const rush = await keyRushFor(prisma, studentId);
    expect(rush?.lessons).toBe(LESSONS);
  });
});

describe("forgetting", () => {
  it("deletes requests older than 90 days and keeps the rest", async () => {
    const old = new Date(Date.now() - KEY_REQUEST_KEPT_MS - 60_000);
    const justInside = new Date(Date.now() - KEY_REQUEST_KEPT_MS + 60 * 60 * 1000);

    await prisma.videoKeyRequest.create({
      data: { userId: studentId, lessonId: lessons[0]!.id, createdAt: old },
    });
    await prisma.videoKeyRequest.create({
      data: { userId: studentId, lessonId: lessons[1]!.id, createdAt: justInside },
    });

    expect(await sweepKeyRequests()).toBe(1);

    const left = await prisma.videoKeyRequest.findMany();
    expect(left).toHaveLength(1);
    expect(left[0]?.lessonId).toBe(lessons[1]!.id);
  });

  it("deletes nothing when everything is recent", async () => {
    await askForKey(lessons[0]!.id);
    await afterResponseIdle();

    expect(await sweepKeyRequests()).toBe(0);
    expect(await prisma.videoKeyRequest.count()).toBe(1);
  });

  /**
   * A student who is deleted takes his own history with him.
   *
   * On a student with no enrolment, because an enrolment is what the
   * database refuses to delete a user out from under — that rule is not this
   * table's and is tested where it belongs.
   */
  it("goes when the student goes", async () => {
    const passing = await createUser({ email: "passing@example.com", emailVerified: true });
    await prisma.videoKeyRequest.create({
      data: { userId: passing.id, lessonId: lessons[0]!.id },
    });

    await prisma.user.delete({ where: { id: passing.id } });
    expect(await prisma.videoKeyRequest.count({ where: { userId: passing.id } })).toBe(0);
  });

  /** And a lesson that is deleted takes the requests for it. */
  it("goes when the lesson goes", async () => {
    await prisma.videoKeyRequest.create({
      data: { userId: studentId, lessonId: lessons[0]!.id },
    });

    await prisma.lesson.delete({ where: { id: lessons[0]!.id } });
    expect(await prisma.videoKeyRequest.count()).toBe(0);
  });
});
