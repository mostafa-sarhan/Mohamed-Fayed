/**
 * The course page's own route: what a visitor is told is inside the course.
 *
 * What these tests are really protecting is what is **not** in the answer. A
 * hidden lesson, a lesson whose video is still encoding, a storage key, a
 * file name — any of those reaching a signed-out visitor is a leak, and all
 * of them are one careless `select` away.
 */

import { AssetStatus, Role } from "@prisma/client";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  createCourse,
  createLesson,
  createModule,
  createUser,
  giveLessonVideo,
  resetDatabase,
} from "./setup/helpers.js";

type OutlineBody = {
  course: { id: string; title: string; subtitle: string | null };
  modules: { id: string; title: string; lessons: Lesson[] }[];
  lessonsTotal: number;
  freeLessonsTotal: number;
  secondsTotal: number | null;
};

type Lesson = { id: string; title: string; durationSec: number | null; isFree: boolean };

let owner: { id: string };
let courseId: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  owner = await createUser({ role: Role.OWNER });
  const course = await createCourse({ isPublished: true });
  courseId = course.id;
});

/** A lesson that a visitor is allowed to be told about. */
async function visibleLesson(
  moduleId: string,
  title: string,
  position: number,
  options: { isPreview?: boolean } = {},
) {
  const lesson = await createLesson(moduleId, title, position, {
    isPublished: true,
    ...(options.isPreview === undefined ? {} : { isPreview: options.isPreview }),
  });
  await giveLessonVideo(lesson.id, owner.id);
  return lesson;
}

describe("GET /api/course", () => {
  it("gives the modules and lessons to somebody with no account", async () => {
    const first = await createModule(courseId, "Introduction", 0);
    const second = await createModule(courseId, "AI Fundamentals", 1);
    await visibleLesson(first.id, "Program overview", 0, { isPreview: true });
    await visibleLesson(first.id, "Learning approach", 1);
    await visibleLesson(second.id, "LLMs", 0);

    const res = await request(app).get("/api/course").expect(200);
    const body = res.body as OutlineBody;

    expect(body.modules.map((m) => m.title)).toStrictEqual([
      "Introduction",
      "AI Fundamentals",
    ]);
    expect(body.modules[0]?.lessons.map((l) => l.title)).toStrictEqual([
      "Program overview",
      "Learning approach",
    ]);
    expect(body.lessonsTotal).toBe(3);
    expect(body.freeLessonsTotal).toBe(1);
  });

  it("says which lessons are free and which are not", async () => {
    const module = await createModule(courseId, "Introduction", 0);
    await visibleLesson(module.id, "Free one", 0, { isPreview: true });
    await visibleLesson(module.id, "Paid one", 1);

    const body = (await request(app).get("/api/course").expect(200)).body as OutlineBody;
    const lessons = body.modules[0]?.lessons ?? [];

    expect(lessons.find((l) => l.title === "Free one")?.isFree).toBe(true);
    expect(lessons.find((l) => l.title === "Paid one")?.isFree).toBe(false);
  });

  it("leaves out a lesson that is not published", async () => {
    const module = await createModule(courseId, "Introduction", 0);
    await visibleLesson(module.id, "Shown", 0);
    const hidden = await createLesson(module.id, "Being written", 1, { isPublished: false });
    await giveLessonVideo(hidden.id, owner.id);

    const body = (await request(app).get("/api/course").expect(200)).body as OutlineBody;

    expect(JSON.stringify(body)).not.toContain("Being written");
    expect(body.lessonsTotal).toBe(1);
  });

  it("leaves out a lesson whose video is still encoding", async () => {
    const module = await createModule(courseId, "Introduction", 0);
    const waiting = await createLesson(module.id, "Still encoding", 0, { isPublished: true });
    await giveLessonVideo(waiting.id, owner.id, AssetStatus.PROCESSING);

    const body = (await request(app).get("/api/course").expect(200)).body as OutlineBody;

    expect(JSON.stringify(body)).not.toContain("Still encoding");
    expect(body.lessonsTotal).toBe(0);
  });

  it("leaves out a module that is not published", async () => {
    const shown = await createModule(courseId, "Introduction", 0);
    await visibleLesson(shown.id, "Program overview", 0);
    const hidden = await prisma.module.create({
      data: { courseId, title: "Unfinished module", position: 1, isPublished: false },
    });
    await visibleLesson(hidden.id, "Inside the hidden module", 0);

    const body = (await request(app).get("/api/course").expect(200)).body as OutlineBody;

    expect(JSON.stringify(body)).not.toContain("Unfinished module");
    expect(JSON.stringify(body)).not.toContain("Inside the hidden module");
  });

  it("is not there at all while the course is unpublished", async () => {
    const module = await createModule(courseId, "Introduction", 0);
    await visibleLesson(module.id, "Program overview", 0, { isPreview: true });

    await prisma.course.update({ where: { id: courseId }, data: { isPublished: false } });

    const res = await request(app).get("/api/course");
    expect(res.status).toBe(404);
    expect(res.text).not.toContain("Program overview");
  });

  it("answers the same 404 when there is no course at all", async () => {
    await prisma.course.deleteMany({});

    const res = await request(app).get("/api/course");
    expect(res.status).toBe(404);
  });

  it("says nothing about storage, files or anybody's progress", async () => {
    const module = await createModule(courseId, "Introduction", 0);
    const lesson = await visibleLesson(module.id, "Program overview", 0, { isPreview: true });

    const asset = await prisma.lesson.findUnique({
      where: { id: lesson.id },
      select: { videoAsset: { select: { storageKey: true } } },
    });
    const storageKey = asset?.videoAsset?.storageKey ?? "";
    expect(storageKey).not.toBe("");

    const res = await request(app).get("/api/course").expect(200);

    expect(res.text).not.toContain(storageKey);
    expect(res.text).not.toContain("storageKey");
    expect(res.text).not.toContain("videoAsset");
    expect(res.text).not.toContain("lastPositionSec");
    expect(res.text).not.toContain("lesson.mp4");
  });

  it("adds up the time across the lessons it names", async () => {
    const module = await createModule(courseId, "Introduction", 0);
    await visibleLesson(module.id, "One", 0);
    await visibleLesson(module.id, "Two", 1);

    const body = (await request(app).get("/api/course").expect(200)).body as OutlineBody;

    // giveLessonVideo writes 742 seconds on each.
    expect(body.secondsTotal).toBe(742 * 2);
  });

  it("carries an ETag and answers 304 to the same one", async () => {
    const module = await createModule(courseId, "Introduction", 0);
    await visibleLesson(module.id, "Program overview", 0);

    const first = await request(app).get("/api/course").expect(200);
    const tag = first.headers.etag;
    expect(tag).toBeTruthy();

    await request(app).get("/api/course").set("If-None-Match", tag ?? "").expect(304);
  });

  it("changes its ETag when a lesson is published", async () => {
    const module = await createModule(courseId, "Introduction", 0);
    await visibleLesson(module.id, "Program overview", 0);
    const before = (await request(app).get("/api/course").expect(200)).headers.etag;

    await visibleLesson(module.id, "A second lesson", 1);
    const after = (await request(app).get("/api/course").expect(200)).headers.etag;

    expect(after).not.toBe(before);
  });
});
