/**
 * Who may reach /api/learn at all.
 *
 * The first and most important test file in this module, and the one whose
 * failure would matter most: everything behind these routes is what somebody
 * paid for. Each route is tried five ways — signed out, wrong role, enrolled
 * in nothing, enrolment revoked, and enrolled — and the answers have to be
 * the same shape every time, because a route that is stricter or looser than
 * its neighbours is the one an attacker will find.
 */

import { Role } from "@prisma/client";
import { SignJWT } from "jose";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  createCourse,
  createLesson,
  createModule,
  createUser,
  enrol,
  errorOf,
  giveLessonVideo,
  cookieHeader,
  createSession,
  resetDatabase,
  revokeEnrolment,
  signInStudent,
  VALID_PASSWORD,
} from "./setup/helpers.js";

/**
 * A real access token for a session that already exists.
 *
 * Needed for one test only: the student sign-in endpoint refuses an owner
 * outright, so the only way to find out what the router's own role guard
 * would do with one is to put an owner behind a student session by hand. If
 * that guard were ever removed, this is the test that would notice.
 */
async function accessTokenFor(userId: string, sessionId: string): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(new Date(Date.now() + 15 * 60 * 1000))
    .sign(new TextEncoder().encode(env.JWT_SECRET));
}

/** Every route this module answers, as a method and a path. */
function routesFor(lessonId: string, fileId: string) {
  return [
    { method: "get", path: "/api/learn/course" },
    { method: "get", path: `/api/learn/lessons/${lessonId}` },
    { method: "put", path: `/api/learn/lessons/${lessonId}/position`, body: { positionSec: 10 } },
    {
      method: "put",
      path: `/api/learn/lessons/${lessonId}/completion`,
      body: { completed: true },
    },
    { method: "get", path: `/api/learn/lessons/${lessonId}/poster` },
    { method: "get", path: `/api/learn/lessons/${lessonId}/key` },
    { method: "get", path: `/api/learn/lessons/${lessonId}/media/720p/index.m3u8` },
    { method: "get", path: `/api/learn/files/${fileId}` },
  ] as const;
}

async function aCourseWithALesson(uploaderId: string) {
  const course = await createCourse({ isPublished: true });
  const module = await createModule(course.id, "Module one", 1);
  const lesson = await createLesson(module.id, "Lesson one", 1, { isPublished: true });
  await giveLessonVideo(lesson.id, uploaderId);
  return { course, module, lesson };
}

let lessonId: string;
let courseId: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();

  const uploader = await createUser({ email: "uploader@example.com", role: Role.OWNER });
  const built = await aCourseWithALesson(uploader.id);
  lessonId = built.lesson.id;
  courseId = built.course.id;
});

describe("signed out", () => {
  it("refuses every route with the same 401", async () => {
    for (const route of routesFor(lessonId, "any-file-id")) {
      const call = request(app)[route.method](route.path);
      const res = await call.send("body" in route ? route.body : undefined);

      expect(res.status, `${route.method.toUpperCase()} ${route.path}`).toBe(401);
      expect(errorOf(res).code).toBe("UNAUTHENTICATED");
    }
  });
});

describe("signed in, but not a student", () => {
  it("will not even let an owner sign in at the student's door", async () => {
    // The first line, and the one that fires in practice: the student login
    // endpoint refuses an owner's account altogether. The two doors are
    // separate on purpose, with separate cookies and separate rules.
    const owner = await createUser({ email: "owner@example.com", role: Role.OWNER });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: owner.email, password: VALID_PASSWORD });

    expect(res.status).toBe(401);
  });

  it("refuses an owner behind a student session", async () => {
    // The second line, which the first makes unreachable through the front
    // door — so it is reached here by hand. The router's role guard has to
    // refuse an owner even when everything else about the request is valid,
    // enrolment included.
    const owner = await createUser({ email: "owner2@example.com", role: Role.OWNER });
    await enrol(owner.id, courseId);

    const session = await createSession(owner.id, "an-owners-device");
    const cookies = cookieHeader({ at: await accessTokenFor(owner.id, session.id) });

    const res = await request(app).get("/api/learn/course").set("Cookie", cookies);

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("FORBIDDEN");
  });
});

describe("a student with no enrolment", () => {
  it("is refused every route with one stable code", async () => {
    const student = await createUser({ email: "nobody@example.com" });
    const cookies = await signInStudent(student);

    for (const route of routesFor(lessonId, "any-file-id")) {
      const call = request(app)[route.method](route.path).set("Cookie", cookies);
      const res = await call.send("body" in route ? route.body : undefined);

      expect(res.status, `${route.method.toUpperCase()} ${route.path}`).toBe(403);
      expect(errorOf(res).code).toBe("NOT_ENROLLED");
    }
  });

  it("is told nothing about whether the lesson exists", async () => {
    // The refusal for a real lesson and for an invented one must be the same
    // answer: otherwise walking ids maps out a course nobody has bought.
    const student = await createUser({ email: "nobody2@example.com" });
    const cookies = await signInStudent(student);

    const real = await request(app).get(`/api/learn/lessons/${lessonId}`).set("Cookie", cookies);
    const invented = await request(app)
      .get("/api/learn/lessons/clnotarealone")
      .set("Cookie", cookies);

    expect(real.status).toBe(invented.status);
    expect(errorOf(real).code).toBe(errorOf(invented).code);
    expect(errorOf(real).message).toBe(errorOf(invented).message);
  });
});

describe("a student whose enrolment was revoked", () => {
  it("is refused as though it had never existed", async () => {
    const student = await createUser({ email: "refunded@example.com" });
    const enrolment = await enrol(student.id, courseId);
    const cookies = await signInStudent(student);

    // It works first.
    const before = await request(app).get("/api/learn/course").set("Cookie", cookies);
    expect(before.status).toBe(200);

    await revokeEnrolment(enrolment.id);

    // And stops on the very next request, with no new sign-in in between.
    for (const route of routesFor(lessonId, "any-file-id")) {
      const call = request(app)[route.method](route.path).set("Cookie", cookies);
      const res = await call.send("body" in route ? route.body : undefined);

      expect(res.status, `${route.method.toUpperCase()} ${route.path}`).toBe(403);
      expect(errorOf(res).code).toBe("NOT_ENROLLED");
    }
  });

  it("stops the film mid-lesson, not at the next sign-in", async () => {
    // The case this whole design is for: access taken away while somebody is
    // watching. The player asks for its next segment and is refused.
    const student = await createUser({ email: "midwatch@example.com" });
    const enrolment = await enrol(student.id, courseId);
    const cookies = await signInStudent(student);

    const playing = await request(app)
      .get(`/api/learn/lessons/${lessonId}/key`)
      .set("Cookie", cookies);
    expect(playing.status).not.toBe(403);

    await revokeEnrolment(enrolment.id);

    const next = await request(app)
      .get(`/api/learn/lessons/${lessonId}/media/720p/00042.ts`)
      .set("Cookie", cookies);
    expect(next.status).toBe(403);
    expect(errorOf(next).code).toBe("NOT_ENROLLED");
  });
});

describe("somebody else's course", () => {
  it("is not here, even for a student enrolled in another", async () => {
    const uploader = await createUser({ email: "uploader2@example.com", role: Role.OWNER });
    const theirs = await aCourseWithALesson(uploader.id);

    const student = await createUser({ email: "mine@example.com" });
    await enrol(student.id, courseId);
    const cookies = await signInStudent(student);

    // A live enrolment, so the guard passes — and then the lesson itself is
    // simply not theirs. 404 rather than 403: "not here" says nothing about
    // what exists elsewhere.
    const res = await request(app)
      .get(`/api/learn/lessons/${theirs.lesson.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("NOT_FOUND");
  });

  it("will not serve its film either", async () => {
    const uploader = await createUser({ email: "uploader3@example.com", role: Role.OWNER });
    const theirs = await aCourseWithALesson(uploader.id);

    const student = await createUser({ email: "mine2@example.com" });
    await enrol(student.id, courseId);
    const cookies = await signInStudent(student);

    for (const path of ["key", "poster", "media/720p/index.m3u8"]) {
      const res = await request(app)
        .get(`/api/learn/lessons/${theirs.lesson.id}/${path}`)
        .set("Cookie", cookies);
      expect(res.status, path).toBe(404);
    }
  });
});

describe("a suspended account", () => {
  it("loses the course on its next request", async () => {
    const student = await createUser({ email: "suspended@example.com" });
    await enrol(student.id, courseId);
    const cookies = await signInStudent(student);

    expect((await request(app).get("/api/learn/course").set("Cookie", cookies)).status).toBe(200);

    const { prisma } = await import("../src/config/prisma.js");
    await prisma.user.update({ where: { id: student.id }, data: { status: "SUSPENDED" } });

    const res = await request(app).get("/api/learn/course").set("Cookie", cookies);

    // 403 ACCOUNT_SUSPENDED, which is what `requireAuth` has always answered
    // and what the client already knows how to show. The session is revoked
    // on the way out, so the next request is a plain 401.
    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("ACCOUNT_SUSPENDED");

    const after = await request(app).get("/api/learn/course").set("Cookie", cookies);
    expect(after.status).toBe(401);
  });
});
