/**
 * Playing a free lesson without an account — and never playing anything else.
 *
 * The bytes are real, as in `learn.film.test.ts`, because the failures that
 * matter here are about paths and about conditions dropped from a query. A
 * test that stubbed storage out would pass while the route served another
 * lesson's segments.
 *
 * The rule this file exists to hold: **a paid lesson must never play for
 * somebody who has not bought it, by any of its addresses.** Every refusal is
 * therefore checked on all four — playlist, segment, poster and key — rather
 * than on the one that happens to be easiest to call.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AssetKind, AssetStatus, Role } from "@prisma/client";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { seal } from "../src/lib/secret-box.js";
import { videoStorage } from "../src/lib/video/video-storage.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  createCourse,
  createLesson,
  createModule,
  createUser,
  enrol,
  resetDatabase,
  signInStudent,
} from "./setup/helpers.js";

/** Sixteen bytes, as the encoder would have produced. */
const KEY = Buffer.from("0123456789abcdef", "utf8");

type Options = {
  moduleId: string;
  title: string;
  position: number;
  uploaderId: string;
  isPreview?: boolean;
  isPublished?: boolean;
};

/** A lesson with a real published video under it. */
async function aFilmedLesson(options: Options) {
  const lesson = await createLesson(options.moduleId, options.title, options.position, {
    isPublished: options.isPublished ?? true,
    isPreview: options.isPreview ?? false,
  });

  const work = await videoStorage.workingDirectory();
  await mkdir(join(work, "720p"), { recursive: true });
  await writeFile(join(work, "master.m3u8"), "#EXTM3U\n#EXT-X-VERSION:3\n");
  await writeFile(join(work, "720p", "index.m3u8"), `#EXTM3U\n# ${options.title}\n`);
  await writeFile(join(work, "720p", "00000.ts"), Buffer.from(`segment of ${options.title}`));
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
      uploadedById: options.uploaderId,
    },
  });

  await prisma.lesson.update({
    where: { id: lesson.id },
    data: { videoAssetId: asset.id, durationSec: 600 },
  });

  return { lesson, prefix };
}

/** Every address a lesson's film can be asked for, as this router draws them. */
function everyAddress(lessonId: string): string[] {
  return [
    `/api/course/lessons/${lessonId}/media/master.m3u8`,
    `/api/course/lessons/${lessonId}/media/720p/index.m3u8`,
    `/api/course/lessons/${lessonId}/media/720p/00000.ts`,
    `/api/course/lessons/${lessonId}/poster`,
    `/api/course/lessons/${lessonId}/key`,
  ];
}

let owner: { id: string };
let courseId: string;
let moduleId: string;
let free: Awaited<ReturnType<typeof aFilmedLesson>>;
let paid: Awaited<ReturnType<typeof aFilmedLesson>>;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();

  owner = await createUser({ role: Role.OWNER });
  const course = await createCourse({ isPublished: true });
  courseId = course.id;
  const module = await createModule(courseId, "Introduction", 0);
  moduleId = module.id;

  free = await aFilmedLesson({
    moduleId,
    title: "Program overview",
    position: 0,
    uploaderId: owner.id,
    isPreview: true,
  });
  paid = await aFilmedLesson({
    moduleId,
    title: "Learning approach",
    position: 1,
    uploaderId: owner.id,
  });
});

describe("a free lesson, with no account at all", () => {
  it("serves the playlist", async () => {
    const res = await request(app)
      .get(`/api/course/lessons/${free.lesson.id}/media/master.m3u8`)
      .expect(200);

    expect(res.headers["content-type"]).toContain("application/vnd.apple.mpegurl");
    expect(res.text).toContain("#EXTM3U");
  });

  it("serves a rendition's playlist and its segments", async () => {
    await request(app)
      .get(`/api/course/lessons/${free.lesson.id}/media/720p/index.m3u8`)
      .expect(200);

    const segment = await request(app)
      .get(`/api/course/lessons/${free.lesson.id}/media/720p/00000.ts`)
      .expect(200);

    expect(segment.headers["content-type"]).toContain("video/mp2t");
  });

  it("serves the poster", async () => {
    const res = await request(app)
      .get(`/api/course/lessons/${free.lesson.id}/poster`)
      .expect(200);

    expect(res.headers["content-type"]).toContain("image/jpeg");
  });

  it("serves the key, and tells every cache not to keep it", async () => {
    const res = await request(app).get(`/api/course/lessons/${free.lesson.id}/key`).expect(200);

    expect(Buffer.from(res.body as Buffer)).toStrictEqual(KEY);
    expect(res.headers["cache-control"]).toContain("no-store");
    expect(res.headers["cache-control"]).toContain("private");
  });
});

describe("everything that is not a free lesson", () => {
  it("never plays a paid lesson, by any of its addresses", async () => {
    for (const address of everyAddress(paid.lesson.id)) {
      const res = await request(app).get(address);
      expect(res.status, address).toBe(404);
      expect(res.text, address).not.toContain("Learning approach");
    }
  });

  it("stops the moment the owner unticks free", async () => {
    await request(app).get(`/api/course/lessons/${free.lesson.id}/key`).expect(200);

    await prisma.lesson.update({ where: { id: free.lesson.id }, data: { isPreview: false } });

    for (const address of everyAddress(free.lesson.id)) {
      const res = await request(app).get(address);
      expect(res.status, address).toBe(404);
    }
  });

  it("never plays a free lesson that is not published", async () => {
    const hidden = await aFilmedLesson({
      moduleId,
      title: "Free but hidden",
      position: 2,
      uploaderId: owner.id,
      isPreview: true,
      isPublished: false,
    });

    for (const address of everyAddress(hidden.lesson.id)) {
      expect((await request(app).get(address)).status, address).toBe(404);
    }
  });

  it("never plays a free lesson inside a module that is not published", async () => {
    const quiet = await prisma.module.create({
      data: { courseId, title: "Not ready", position: 1, isPublished: false },
    });
    const inside = await aFilmedLesson({
      moduleId: quiet.id,
      title: "Free inside a hidden module",
      position: 0,
      uploaderId: owner.id,
      isPreview: true,
    });

    for (const address of everyAddress(inside.lesson.id)) {
      expect((await request(app).get(address)).status, address).toBe(404);
    }
  });

  it("stops when the course is unpublished", async () => {
    await prisma.course.update({ where: { id: courseId }, data: { isPublished: false } });

    for (const address of everyAddress(free.lesson.id)) {
      expect((await request(app).get(address)).status, address).toBe(404);
    }
  });

  it("answers a lesson that does not exist exactly as it answers a paid one", async () => {
    const missing = await request(app).get("/api/course/lessons/doesnotexist1234/key");
    const notFree = await request(app).get(`/api/course/lessons/${paid.lesson.id}/key`);

    expect(missing.status).toBe(404);
    expect(notFree.status).toBe(404);
    expect(missing.body).toStrictEqual(notFree.body);
  });

  it("refuses a name that climbs out of the film", async () => {
    for (const name of ["../../../etc/passwd", "..%2f..%2fsecret", "stream.key", "index.html"]) {
      const res = await request(app).get(
        `/api/course/lessons/${free.lesson.id}/media/${name}`,
      );
      expect(res.status, name).toBe(404);
    }
  });

  it("will not reach another lesson's film through a free one", async () => {
    // The prefix is per asset, so even a name that resolved would be under
    // the free lesson's own directory. Asking for the paid lesson's prefix
    // by name must get nowhere.
    const res = await request(app).get(
      `/api/course/lessons/${free.lesson.id}/media/${paid.prefix}/720p/00000.ts`,
    );

    expect(res.status).toBe(404);
  });
});

describe("the student's own routes are untouched", () => {
  it("still refuses a visitor the paid lesson under /api/learn", async () => {
    const res = await request(app).get(
      `/api/learn/lessons/${paid.lesson.id}/media/master.m3u8`,
    );
    expect(res.status).toBe(401);
  });

  it("still serves an enrolled student the paid lesson", async () => {
    const student = await createUser({ emailVerified: true });
    await enrol(student.id, courseId);
    const jar = await signInStudent(student);

    await request(app)
      .get(`/api/learn/lessons/${paid.lesson.id}/media/master.m3u8`)
      .set("Cookie", jar)
      .expect(200);
  });
});
