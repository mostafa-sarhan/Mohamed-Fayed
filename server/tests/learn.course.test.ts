/**
 * What a student sees of the course, and what they may change about it.
 *
 * The access rules are in `learn.access.test.ts`. This file assumes the door
 * is right and asks about the room: which lessons are listed, how far through
 * the course somebody is, what "done" means, and what happens when the same
 * account is open in two tabs.
 */

import { AssetStatus, Role } from "@prisma/client";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import type { Outline } from "../src/modules/learn/services/outline.js";
import type { Mark, StudentLesson } from "../src/modules/learn/services/lesson.js";
import {
  createCourse,
  createLesson,
  createModule,
  createUser,
  enrol,
  errorOf,
  giveLessonVideo,
  resetDatabase,
  signInStudent,
} from "./setup/helpers.js";

type Built = Awaited<ReturnType<typeof buildCourse>>;

/**
 * A course with two modules: three visible lessons in the first and one in
 * the second, plus three that a student must never see — unpublished, no
 * video, and a video still encoding.
 */
async function buildCourse(uploaderId: string) {
  const course = await createCourse({ isPublished: true });

  const one = await createModule(course.id, "Getting started", 1);
  const two = await createModule(course.id, "Going further", 2);

  const visible = [];
  for (const [index, title] of ["First", "Second", "Third"].entries()) {
    const lesson = await createLesson(one.id, title, index + 1, { isPublished: true });
    await giveLessonVideo(lesson.id, uploaderId);
    visible.push(lesson);
  }
  const fourth = await createLesson(two.id, "Fourth", 1, { isPublished: true });
  await giveLessonVideo(fourth.id, uploaderId);
  visible.push(fourth);

  const unpublished = await createLesson(one.id, "Not yet written", 4, { isPublished: false });
  await giveLessonVideo(unpublished.id, uploaderId);

  const noVideo = await createLesson(one.id, "Not yet filmed", 5, { isPublished: true });

  const encoding = await createLesson(one.id, "Still encoding", 6, { isPublished: true });
  await giveLessonVideo(encoding.id, uploaderId, AssetStatus.PROCESSING);

  return { course, modules: { one, two }, visible, hidden: { unpublished, noVideo, encoding } };
}

let built: Built;
let cookies: string;
let studentId: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();

  const uploader = await createUser({ email: "uploader@example.com", role: Role.OWNER });
  built = await buildCourse(uploader.id);

  const student = await createUser({ email: "student@example.com" });
  studentId = student.id;
  await enrol(student.id, built.course.id);
  cookies = await signInStudent(student);
});

const outline = () => request(app).get("/api/learn/course").set("Cookie", cookies);

/*
 * Supertest hands a body back as `any`, which turns every assertion below
 * into an unchecked one. These three read it as what the route promises, so
 * a field renamed in a service fails the typecheck here rather than quietly
 * reading `undefined` in a test that still passes.
 */
const asOutline = (res: { body: unknown }) => res.body as Outline;
const asLesson = (res: { body: unknown }) => res.body as StudentLesson;
const asMark = (res: { body: unknown }) => res.body as Mark;

describe("the outline", () => {
  it("lists the course and its modules in order", async () => {
    const res = await outline();

    expect(res.status).toBe(200);
    expect(asOutline(res).course.title).toBe("AI Commercials");
    expect(asOutline(res).modules.map((m) => m.title)).toEqual([
      "Getting started",
      "Going further",
    ]);
  });

  it("shows only lessons a student may see", async () => {
    const res = await outline();

    const titles = asOutline(res).modules.flatMap((m) => m.lessons.map((lesson) => lesson.title));
    expect(titles).toEqual(["First", "Second", "Third", "Fourth"]);
    expect(titles).not.toContain("Not yet written");
    expect(titles).not.toContain("Not yet filmed");
    expect(titles).not.toContain("Still encoding");
  });

  it("never hands out a storage key", async () => {
    // The outline is the one answer a player holds for a whole session. A
    // prefix in it would be a permanent map of where the files are.
    const res = await outline();
    expect(JSON.stringify(res.body)).not.toContain("videos/");
    expect(JSON.stringify(res.body)).not.toMatch(/storageKey|videoKeySealed/);
  });

  it("leaves out a module with nothing visible in it", async () => {
    const empty = await createModule(built.course.id, "Coming later", 3);
    await createLesson(empty.id, "Unfilmed", 1, { isPublished: true });

    const res = await outline();
    expect(asOutline(res).modules.map((m) => m.title)).not.toContain("Coming later");
  });

  it("counts progress over visible lessons only", async () => {
    // One of four done. If the three hidden ones counted, this would be 14%.
    await markDone(built.visible[0]!.id);

    const res = await outline();
    expect(asOutline(res).lessonsTotal).toBe(4);
    expect(asOutline(res).lessonsCompleted).toBe(1);
    expect(asOutline(res).progressPercent).toBe(25);
  });

  it("reads 100% when every visible lesson is done, unfilmed ones notwithstanding", async () => {
    // Somebody who has watched everything that exists has finished the
    // course as far as they can tell, and telling them they are at 57% sends
    // them looking for lessons nobody can see.
    for (const lesson of built.visible) await markDone(lesson.id);

    const res = await outline();
    expect(asOutline(res).progressPercent).toBe(100);
  });

  it("says 0% and no lesson to resume when there is nothing to watch yet", async () => {
    await prisma.lesson.updateMany({ data: { isPublished: false } });

    const res = await outline();
    expect(asOutline(res).modules).toEqual([]);
    expect(asOutline(res).progressPercent).toBe(0);
    expect(asOutline(res).resumeLessonId).toBeNull();
  });
});

describe("where continuing goes", () => {
  it("is the first lesson for somebody who has watched nothing", async () => {
    const res = await outline();
    expect(asOutline(res).resumeLessonId).toBe(built.visible[0]!.id);
  });

  it("is the last lesson touched", async () => {
    await savePosition(built.visible[2]!.id, 120);

    const res = await outline();
    expect(asOutline(res).resumeLessonId).toBe(built.visible[2]!.id);
  });
});

describe("one lesson", () => {
  it("carries what the player needs and nothing more", async () => {
    const res = await request(app)
      .get(`/api/learn/lessons/${built.visible[1]!.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(asLesson(res).title).toBe("Second");
    expect(asLesson(res).moduleTitle).toBe("Getting started");
    expect(asLesson(res).durationSec).toBe(742);
    expect(JSON.stringify(res.body)).not.toContain("videos/");
  });

  it("points at the lesson before and after, across module boundaries", async () => {
    // The last of module one is followed by the first of module two. A
    // "Next" that stops at a boundary is a dead end a third of the way in.
    const third = await request(app)
      .get(`/api/learn/lessons/${built.visible[2]!.id}`)
      .set("Cookie", cookies);

    expect(asLesson(third).previousLessonId).toBe(built.visible[1]!.id);
    expect(asLesson(third).nextLessonId).toBe(built.visible[3]!.id);
  });

  it("has nothing after the last one and nothing before the first", async () => {
    const first = await request(app)
      .get(`/api/learn/lessons/${built.visible[0]!.id}`)
      .set("Cookie", cookies);
    const last = await request(app)
      .get(`/api/learn/lessons/${built.visible[3]!.id}`)
      .set("Cookie", cookies);

    expect(asLesson(first).previousLessonId).toBeNull();
    expect(asLesson(last).nextLessonId).toBeNull();
  });

  it("skips a hidden lesson when chaining", async () => {
    // "Not yet written" sits at position 4 in module one. Next from the
    // third visible lesson must step over it to module two.
    const third = await request(app)
      .get(`/api/learn/lessons/${built.visible[2]!.id}`)
      .set("Cookie", cookies);
    expect(asLesson(third).nextLessonId).not.toBe(built.hidden.unpublished.id);
  });

  it("is not here when it is hidden", async () => {
    for (const lesson of Object.values(built.hidden)) {
      const res = await request(app)
        .get(`/api/learn/lessons/${lesson.id}`)
        .set("Cookie", cookies);
      expect(res.status, lesson.title).toBe(404);
    }
  });
});

describe("saving where you got to", () => {
  it("keeps whole seconds", async () => {
    const res = await savePosition(built.visible[0]!.id, 95);
    expect(asMark(res).lastPositionSec).toBe(95);
  });

  it("will not go past the end of the lesson", async () => {
    // The lesson is 742 seconds. A player reporting 9000 — a stale number
    // after a source change, or a hand-made request — must not leave a
    // position that can only ever show a black frame.
    const res = await savePosition(built.visible[0]!.id, 9000);
    expect(asMark(res).lastPositionSec).toBe(741);
  });

  it("refuses a position that is not a whole number of seconds", async () => {
    const res = await request(app)
      .put(`/api/learn/lessons/${built.visible[0]!.id}/position`)
      .set("Cookie", cookies)
      .send({ positionSec: 12.5 });

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
  });

  it("refuses a negative position and an unknown field", async () => {
    const negative = await request(app)
      .put(`/api/learn/lessons/${built.visible[0]!.id}/position`)
      .set("Cookie", cookies)
      .send({ positionSec: -5 });
    expect(negative.status).toBe(422);

    const extra = await request(app)
      .put(`/api/learn/lessons/${built.visible[0]!.id}/position`)
      .set("Cookie", cookies)
      .send({ positionSec: 5, completed: true });
    expect(extra.status).toBe(422);
  });

  it("marks the lesson done once past nine tenths of it", async () => {
    // 742 seconds, so 667 onwards. The server decides, not the player: a tab
    // closed at 95% would otherwise never count.
    const nearly = await savePosition(built.visible[0]!.id, 660);
    expect(asMark(nearly).isCompleted).toBe(false);

    const past = await savePosition(built.visible[0]!.id, 670);
    expect(asMark(past).isCompleted).toBe(true);
  });
});

describe("marking a lesson done", () => {
  it("can be done and undone by the button", async () => {
    const done = await markDone(built.visible[0]!.id);
    expect(asMark(done).isCompleted).toBe(true);

    const undone = await markDone(built.visible[0]!.id, false);
    expect(asMark(undone).isCompleted).toBe(false);
  });

  it("keeps the moment it was first finished", async () => {
    await markDone(built.visible[0]!.id);
    const first = await completedAt(built.visible[0]!.id);

    await new Promise((resolve) => setTimeout(resolve, 20));
    await markDone(built.visible[0]!.id);

    expect(await completedAt(built.visible[0]!.id)).toEqual(first);
  });

  it("does not forget the position", async () => {
    await savePosition(built.visible[0]!.id, 300);
    const res = await markDone(built.visible[0]!.id);
    expect(asMark(res).lastPositionSec).toBe(300);
  });
});

describe("two tabs", () => {
  it("cannot un-finish a lesson between them", async () => {
    // The real sequence: one tab watches to the end, another was left open
    // near the start and saves its own older position. The older tab must
    // not be able to report "not done" and wipe what the first one earned.
    await savePosition(built.visible[0]!.id, 700); // finishes it
    expect(asOutline(await outline()).lessonsCompleted).toBe(1);

    const stale = await savePosition(built.visible[0]!.id, 42);

    expect(asMark(stale).lastPositionSec).toBe(42);
    expect(asMark(stale).isCompleted).toBe(true);
    expect(asOutline(await outline()).lessonsCompleted).toBe(1);
  });

  it("writes one completion when both cross the line at once", async () => {
    const lessonId = built.visible[0]!.id;

    const [a, b] = await Promise.all([savePosition(lessonId, 700), savePosition(lessonId, 705)]);

    expect(asMark(a).isCompleted).toBe(true);
    expect(asMark(b).isCompleted).toBe(true);
    expect(
      await prisma.lessonProgress.count({ where: { userId: studentId, lessonId } }),
    ).toBe(1);
  });
});

/* -- helpers --------------------------------------------------------------- */

function savePosition(lessonId: string, positionSec: number) {
  return request(app)
    .put(`/api/learn/lessons/${lessonId}/position`)
    .set("Cookie", cookies)
    .send({ positionSec });
}

function markDone(lessonId: string, completed = true) {
  return request(app)
    .put(`/api/learn/lessons/${lessonId}/completion`)
    .set("Cookie", cookies)
    .send({ completed });
}

async function completedAt(lessonId: string): Promise<Date | null> {
  const mark = await prisma.lessonProgress.findUnique({
    where: { userId_lessonId: { userId: studentId, lessonId } },
    select: { completedAt: true },
  });
  return mark?.completedAt ?? null;
}
