/**
 * The course section: modules, lessons, order and lesson files.
 *
 * Video upload and playback are a later stage. What is here is everything
 * around them — the structure the owner arranges, and the files that hang off
 * a lesson.
 */
import { AssetStatus } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  adminCookies,
  clearFakeMailer,
  createCourse,
  createLesson,
  createModule,
  createUser,
  errorOf,
  giveLessonVideo,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
  VALID_PASSWORD,
} from "./setup/helpers.js";

let owner: OwnerAccount;
let cookies: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  owner = await setUpOwner();
  cookies = await adminCookies(owner);
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

const get = (path: string) => request(app).get(`/api/admin/course${path}`).set("Cookie", cookies);
const post = (path: string) => request(app).post(`/api/admin/course${path}`).set("Cookie", cookies);
const patch = (path: string) => request(app).patch(`/api/admin/course${path}`).set("Cookie", cookies);
const del = (path: string) => request(app).delete(`/api/admin/course${path}`).set("Cookie", cookies);

type CourseBody = {
  id: string;
  isPublished: boolean;
  moduleCount: number;
  lessonCount: number;
  previewCount: number;
  modules: {
    id: string;
    title: string;
    position: number;
    lessons: {
      id: string;
      title: string;
      position: number;
      isPublished: boolean;
      isPreview: boolean;
      fileCount: number;
      videoStatus: string | null;
      visibleToStudents: boolean;
      durationSec: number | null;
    }[];
  }[];
};

const courseOf = (res: { body: unknown }) => res.body as CourseBody;

/* -- 1. reading ------------------------------------------------------------ */

describe("reading the course", () => {
  it("says clearly when there is no course at all", async () => {
    const res = await get("/");

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("NO_COURSE");
  });

  it("returns modules and lessons in order, with their counts", async () => {
    const course = await createCourse();
    const second = await createModule(course.id, "AI visuals", 1);
    const first = await createModule(course.id, "Foundations", 0);
    await createLesson(first.id, "Second lesson", 1);
    const opener = await createLesson(first.id, "First lesson", 0, { isPreview: true });
    await createLesson(second.id, "Prompt structure", 0);
    await giveLessonVideo(opener.id, owner.user.id);

    const body = courseOf(await get("/"));

    expect(body.moduleCount).toBe(2);
    expect(body.lessonCount).toBe(3);
    expect(body.previewCount).toBe(1);
    expect(body.modules.map((m) => m.title)).toEqual(["Foundations", "AI visuals"]);
    expect(body.modules[0]!.lessons.map((l) => l.title)).toEqual(["First lesson", "Second lesson"]);
    expect(body.modules[0]!.lessons[0]!.videoStatus).toBe("READY");
    expect(body.modules[0]!.lessons[0]!.durationSec).toBe(742);
    expect(body.modules[0]!.lessons[1]!.videoStatus).toBeNull();
  });

  /**
   * The thing that decides whether this page stays fast. A course is read on
   * every visit to the section, and the obvious shape — ask each lesson how
   * many files it has — is a query per row.
   */
  it("reads the whole course without a query per lesson", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    for (let n = 0; n < 12; n += 1) await createLesson(module.id, `Lesson ${String(n)}`, n);

    const queries: string[] = [];
    const count = (event: { query: string }) => queries.push(event.query);
    // @ts-expect-error -- $on("query") needs the client built with the event,
    // which the test database URL does; the types do not know that here.
    prisma.$on("query", count);

    await get("/");

    const reads = queries.filter((q) => /^SELECT/i.test(q.trim()));
    // The course, the modules-with-lessons, and the grouped file counts. A
    // per-lesson shape would be fifteen or more.
    expect(reads.length).toBeLessThanOrEqual(6);
  });

  it("returns one lesson with its files and its module list", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    const other = await createModule(course.id, "AI visuals", 1);
    const lesson = await createLesson(module.id, "Your first prompt", 0);

    const res = await get(`/lessons/${lesson.id}`);

    expect(res.status).toBe(200);
    const body = res.body as {
      title: string;
      moduleTitle: string;
      lessonNumber: number;
      moduleNumber: number;
      modules: { id: string }[];
      files: unknown[];
      studentsWithProgress: number;
      isPublished: boolean;
    };
    expect(body.title).toBe("Your first prompt");
    expect(body.moduleTitle).toBe("Foundations");
    expect(body.lessonNumber).toBe(1);
    expect(body.moduleNumber).toBe(1);
    expect(body.modules.map((m) => m.id)).toEqual([module.id, other.id]);
    expect(body.files).toEqual([]);
    expect(body.studentsWithProgress).toBe(0);
  });

  it("answers 404 for a lesson that is not there, without signing anyone out", async () => {
    await createCourse();

    const res = await get("/lessons/no-such-lesson");

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("LESSON_NOT_FOUND");
    // Still signed in: a missing lesson is not a reason to lose the session.
    expect((await get("/")).status).toBe(200);
  });

  it("will not reach a lesson belonging to another course", async () => {
    await createCourse();
    const elsewhere = await prisma.course.create({
      data: { slug: "another", title: "Another course", priceCents: 1000 },
    });
    const module = await createModule(elsewhere.id, "Theirs", 0);
    const lesson = await createLesson(module.id, "Not yours", 0);

    expect((await get(`/lessons/${lesson.id}`)).status).toBe(404);
  });
});

/* -- 2. modules ------------------------------------------------------------ */

describe("modules", () => {
  it("creates, renames and deletes", async () => {
    await createCourse();

    const created = courseOf(await post("/modules").send({ title: "Foundations" }));
    expect(created.modules).toHaveLength(1);
    const id = created.modules[0]!.id;
    expect(created.modules[0]!.position).toBe(0);

    const renamed = courseOf(await patch(`/modules/${id}`).send({ title: "The basics" }));
    expect(renamed.modules[0]!.title).toBe("The basics");

    const gone = courseOf(await del(`/modules/${id}`));
    expect(gone.modules).toEqual([]);
  });

  it("adds each new module after the last", async () => {
    await createCourse();

    await post("/modules").send({ title: "One" });
    await post("/modules").send({ title: "Two" });
    const body = courseOf(await post("/modules").send({ title: "Three" }));

    expect(body.modules.map((m) => m.position)).toEqual([0, 1, 2]);
    expect(body.modules.map((m) => m.title)).toEqual(["One", "Two", "Three"]);
  });

  /**
   * The schema cascades, so without the check inside the transaction this
   * would quietly take the lessons, their files and every student's progress.
   */
  it("refuses to delete a module that still has lessons, and changes nothing", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    await createLesson(module.id, "Still here", 0);

    const res = await del(`/modules/${module.id}`);

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("MODULE_NOT_EMPTY");
    expect((errorOf(res) as unknown as { lessons: number }).lessons).toBe(1);
    expect(await prisma.module.count()).toBe(1);
    expect(await prisma.lesson.count()).toBe(1);
  });

  it("closes the gap when a module in the middle goes", async () => {
    const course = await createCourse();
    await createModule(course.id, "One", 0);
    const middle = await createModule(course.id, "Two", 1);
    await createModule(course.id, "Three", 2);

    const body = courseOf(await del(`/modules/${middle.id}`));

    expect(body.modules.map((m) => m.title)).toEqual(["One", "Three"]);
    expect(body.modules.map((m) => m.position)).toEqual([0, 1]);
  });

  it("answers 404 for a module that is not there", async () => {
    await createCourse();
    expect((await patch("/modules/nope").send({ title: "x" })).status).toBe(404);
    expect((await del("/modules/nope")).status).toBe(404);
  });
});

/* -- 3. lessons ------------------------------------------------------------ */

describe("lessons", () => {
  it("creates one from a title alone, hidden", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);

    const res = await post("/lessons").send({ moduleId: module.id, title: "Your first prompt" });

    expect(res.status).toBe(201);
    const lesson = (res.body as { course: CourseBody }).course.modules[0]!.lessons[0]!;
    expect(lesson.title).toBe("Your first prompt");
    // The whole point of the schema change: a new lesson is not live.
    expect(lesson.isPublished).toBe(false);
    expect(lesson.visibleToStudents).toBe(false);
  });

  it("leaves lessons that were already published alone", async () => {
    // What the migration promises: the default changed, the rows did not.
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    const old = await createLesson(module.id, "From before", 0, { isPublished: true });

    const body = courseOf(await get("/"));
    expect(body.modules[0]!.lessons[0]!.isPublished).toBe(true);
    expect(old.isPublished).toBe(true);
  });

  it("edits the title, description and both switches", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    const lesson = await createLesson(module.id, "Draft", 0);

    const res = await patch(`/lessons/${lesson.id}`).send({
      title: "Your first prompt",
      description: "What a prompt is and how to write one.",
      isPreview: true,
      isPublished: true,
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      title: "Your first prompt",
      description: "What a prompt is and how to write one.",
      isPreview: true,
      isPublished: true,
    });
  });

  it("stores a cleared description as nothing, not as blank text", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    const lesson = await createLesson(module.id, "Draft", 0);

    await patch(`/lessons/${lesson.id}`).send({ description: "Something" });
    const res = await patch(`/lessons/${lesson.id}`).send({ description: "   " });

    expect((res.body as { description: string | null }).description).toBeNull();
  });

  it("moves a lesson to another module, at the end, and closes the gap behind it", async () => {
    const course = await createCourse();
    const from = await createModule(course.id, "Foundations", 0);
    const to = await createModule(course.id, "AI visuals", 1);
    await createLesson(from.id, "Stays", 0);
    const moving = await createLesson(from.id, "Moves", 1);
    await createLesson(from.id, "Shifts up", 2);
    await createLesson(to.id, "Already there", 0);

    await patch(`/lessons/${moving.id}`).send({ moduleId: to.id });

    const body = courseOf(await get("/"));
    expect(body.modules[0]!.lessons.map((l) => l.title)).toEqual(["Stays", "Shifts up"]);
    expect(body.modules[0]!.lessons.map((l) => l.position)).toEqual([0, 1]);
    expect(body.modules[1]!.lessons.map((l) => l.title)).toEqual(["Already there", "Moves"]);
    expect(body.modules[1]!.lessons.map((l) => l.position)).toEqual([0, 1]);
  });

  it("refuses a move into a module that is not in this course", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    const lesson = await createLesson(module.id, "Here", 0);
    const elsewhere = await prisma.course.create({
      data: { slug: "another", title: "Another", priceCents: 1 },
    });
    const foreign = await createModule(elsewhere.id, "Theirs", 0);

    const res = await patch(`/lessons/${lesson.id}`).send({ moduleId: foreign.id });

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("MODULE_NOT_FOUND");
  });

  it("deletes a lesson and closes the gap", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    await createLesson(module.id, "One", 0);
    const middle = await createLesson(module.id, "Two", 1);
    await createLesson(module.id, "Three", 2);

    const body = courseOf(await del(`/lessons/${middle.id}`));

    expect(body.modules[0]!.lessons.map((l) => l.title)).toEqual(["One", "Three"]);
    expect(body.modules[0]!.lessons.map((l) => l.position)).toEqual([0, 1]);
  });
});

/* -- 5. visibility --------------------------------------------------------- */

describe("what a student can see", () => {
  async function lessonWith(options: { published: boolean; video: AssetStatus | null }) {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    const lesson = await createLesson(module.id, "A lesson", 0, { isPublished: options.published });
    if (options.video !== null) await giveLessonVideo(lesson.id, owner.user.id, options.video);
    return lesson;
  }

  it("needs both halves: published, and a video that is ready", async () => {
    await lessonWith({ published: true, video: AssetStatus.READY });
    expect(courseOf(await get("/")).modules[0]!.lessons[0]!.visibleToStudents).toBe(true);
  });

  it("is not visible when it is published but has no video", async () => {
    const lesson = await lessonWith({ published: true, video: null });
    expect(courseOf(await get("/")).modules[0]!.lessons[0]!.visibleToStudents).toBe(false);

    const detail = (await get(`/lessons/${lesson.id}`)).body as { hiddenReason: string };
    expect(detail.hiddenReason).toBe("no_video");
  });

  it("is not visible while the video is still processing", async () => {
    const lesson = await lessonWith({ published: true, video: AssetStatus.PROCESSING });
    const detail = (await get(`/lessons/${lesson.id}`)).body as { hiddenReason: string };
    expect(detail.hiddenReason).toBe("video_not_ready");
  });

  it("is not visible when it is hidden, however ready the video is", async () => {
    const lesson = await lessonWith({ published: false, video: AssetStatus.READY });
    const detail = (await get(`/lessons/${lesson.id}`)).body as {
      hiddenReason: string;
      visibleToStudents: boolean;
    };
    expect(detail.visibleToStudents).toBe(false);
    expect(detail.hiddenReason).toBe("unpublished");
  });

  /** Publishing is a decision about the lesson, not a claim about the video. */
  it("lets a lesson be published before it has a video", async () => {
    const lesson = await lessonWith({ published: false, video: null });

    const res = await patch(`/lessons/${lesson.id}`).send({ isPublished: true });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ isPublished: true, hiddenReason: "no_video" });
  });

  /**
   * Unpublishing the course closes the shop. It does not reach inside and
   * take back what students already bought.
   */
  it("closes buying when the course is unpublished, and leaves the lessons alone", async () => {
    const course = await createCourse({ isPublished: true });
    const module = await createModule(course.id, "Foundations", 0);
    const lesson = await createLesson(module.id, "A lesson", 0, { isPublished: true });
    await giveLessonVideo(lesson.id, owner.user.id);

    const body = courseOf(await patch("/").send({ isPublished: false }));

    expect(body.isPublished).toBe(false);
    expect(body.modules[0]!.lessons[0]!.isPublished).toBe(true);
    expect(body.modules[0]!.lessons[0]!.visibleToStudents).toBe(true);

    const row = await prisma.course.findUnique({ where: { id: course.id } });
    expect(row?.isEnrollmentOpen).toBe(false);
  });
});

/* -- 8. input rules -------------------------------------------------------- */

describe("what the routes accept", () => {
  it("refuses a NUL character with a 422, not a 500", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    const lesson = await createLesson(module.id, "A lesson", 0);

    const answers = [
      await post("/modules").send({ title: "Bad\u0000title" }),
      await post("/lessons").send({ moduleId: module.id, title: "Bad\u0000title" }),
      await patch(`/lessons/${lesson.id}`).send({ description: "Bad\u0000text" }),
    ];

    for (const res of answers) {
      expect(res.status).toBe(422);
      expect(errorOf(res).code).toBe("VALIDATION_FAILED");
    }
  });

  it("holds a title to 120 characters and a description to 2000", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);
    const lesson = await createLesson(module.id, "A lesson", 0);

    expect((await post("/modules").send({ title: "x".repeat(121) })).status).toBe(422);
    expect((await post("/modules").send({ title: "x".repeat(120) })).status).toBe(201);
    expect((await patch(`/lessons/${lesson.id}`).send({ description: "x".repeat(2001) })).status).toBe(422);
    expect((await patch(`/lessons/${lesson.id}`).send({ description: "x".repeat(2000) })).status).toBe(200);
  });

  it("refuses an empty title and an unknown field", async () => {
    await createCourse();
    expect((await post("/modules").send({ title: "   " })).status).toBe(422);
    expect((await post("/modules").send({ title: "Fine", colour: "red" })).status).toBe(422);
  });

  it("writes an audit row for every change", async () => {
    const course = await createCourse();
    const module = await createModule(course.id, "Foundations", 0);

    await post("/modules").send({ title: "New" });
    const created = await post("/lessons").send({ moduleId: module.id, title: "New lesson" });
    const lessonId = (created.body as { lessonId: string }).lessonId;
    await patch(`/lessons/${lessonId}`).send({ title: "Renamed" });
    await del(`/lessons/${lessonId}`);
    await patch("/").send({ isPublished: true });

    const actions = (
      await prisma.auditLog.findMany({ where: { action: { startsWith: "course." } } })
    ).map((row) => row.action);

    expect(actions).toEqual(
      expect.arrayContaining([
        "course.module_created",
        "course.lesson_created",
        "course.lesson_updated",
        "course.lesson_deleted",
        "course.published",
      ]),
    );
  });
});

/* -- the guard ------------------------------------------------------------- */

describe("who may reach these routes", () => {
  const ROUTES = [
    ["get", "/"],
    ["patch", "/"],
    ["put", "/order"],
    ["post", "/modules"],
    ["patch", "/modules/x"],
    ["delete", "/modules/x"],
    ["post", "/lessons"],
    ["get", "/lessons/x"],
    ["patch", "/lessons/x"],
    ["delete", "/lessons/x"],
    ["post", "/lessons/x/files"],
    ["get", "/lessons/x/files/y"],
    ["patch", "/lessons/x/files/y"],
    ["delete", "/lessons/x/files/y"],
  ] as const;

  function call(method: string, path: string, cookie?: string) {
    const url = `/api/admin/course${path}`;
    const base = (request(app) as unknown as Record<string, (u: string) => request.Test>)[method]!(url);
    return cookie === undefined ? base : base.set("Cookie", cookie);
  }

  it("answers 401 to everyone signed out", async () => {
    await createCourse();

    for (const [method, path] of ROUTES) {
      const res = await call(method, path);
      expect(`${method} ${path}: ${String(res.status)}`).toBe(`${method} ${path}: 401`);
      expect(errorOf(res).code).toBe("UNAUTHENTICATED");
    }
  });

  /**
   * A student holds a real session, so "sign in" would be nonsense and
   * "not allowed" would confirm there is something here. 404 is the honest
   * answer to the only question they are entitled to ask.
   */
  it("answers 404 to a signed-in student, as if the routes were not there", async () => {
    await createCourse();
    const student = await createUser({ email: "student@example.com", emailVerified: true });
    const signIn = await request(app)
      .post("/api/auth/login")
      .send({ email: student.email, password: VALID_PASSWORD });
    const header = signIn.headers["set-cookie"] as unknown as string[] | undefined;
    const at = header?.map((line) => /(^|;\s*)at=([^;]+)/.exec(line)?.[2]).find(Boolean);
    const studentCookies = `at=${at ?? ""}`;

    for (const [method, path] of ROUTES) {
      const res = await call(method, path, studentCookies);
      expect(`${method} ${path}: ${String(res.status)}`).toBe(`${method} ${path}: 404`);
    }
  });
});

describe("the course's Arabic name", () => {
  it("saves it, and hands it back", async () => {
    await createCourse({ isPublished: true });

    const res = await patch("/").send({ titleAr: "صناعة الإعلانات بالذكاء الاصطناعي" });
    expect(res.status).toBe(200);
    expect((res.body as { titleAr: string | null }).titleAr).toBe(
      "صناعة الإعلانات بالذكاء الاصطناعي",
    );
  });

  it("stores an empty name as none at all", async () => {
    // "He has not written one" and "he wrote nothing" are the same fact, and
    // only one of them makes the fallback to the English name read properly.
    await createCourse({ isPublished: true });

    await patch("/").send({ titleAr: "صناعة الإعلانات" }).expect(200);
    const res = await patch("/").send({ titleAr: "  " });

    expect(res.status).toBe(200);
    expect((res.body as { titleAr: string | null }).titleAr).toBeNull();
  });

  it("does not publish the course as a side effect of being named", async () => {
    // The field used to be required on this route. Had it stayed required,
    // saving a name would have meant re-sending the publish state, which is
    // how a form publishes a course by accident.
    await createCourse({ isPublished: false });

    await patch("/").send({ titleAr: "صناعة الإعلانات" }).expect(200);

    const course = await prisma.course.findFirstOrThrow({ select: { isPublished: true } });
    expect(course.isPublished).toBe(false);
  });

  it("refuses a body that asks for nothing", async () => {
    await createCourse({ isPublished: true });
    expect((await patch("/").send({})).status).toBe(422);
  });
});
