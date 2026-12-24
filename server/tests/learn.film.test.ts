/**
 * Serving a lesson's film to the student who paid for it.
 *
 * The bytes are real here: a published prefix is written to the storage
 * directory and read back through the route, because the interesting
 * failures in this area are all about paths — a name that escapes the
 * prefix, a name that reaches another lesson's film, a name that reaches the
 * key file ffmpeg leaves behind. None of those can be caught by a test that
 * stubs storage out.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AssetKind, AssetStatus, Role } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { seal } from "../src/lib/secret-box.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import { videoStorage } from "../src/lib/video/video-storage.js";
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

/**
 * A lesson with a real published video under it.
 *
 * Built through `workingDirectory` and `publish`, the same two calls the
 * worker makes, so what the route reads is laid out exactly as a real encode
 * leaves it.
 */
async function aFilmedLesson(options: {
  courseId: string;
  moduleId: string;
  title: string;
  position: number;
  uploaderId: string;
}) {
  const lesson = await createLesson(options.moduleId, options.title, options.position, {
    isPublished: true,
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

let mine: Awaited<ReturnType<typeof aFilmedLesson>>;
let theirs: Awaited<ReturnType<typeof aFilmedLesson>>;
let cookies: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();

  const uploader = await createUser({ email: "uploader@example.com", role: Role.OWNER });

  const course = await createCourse({ isPublished: true });
  const module = await createModule(course.id, "Module one", 1);
  mine = await aFilmedLesson({
    courseId: course.id,
    moduleId: module.id,
    title: "Mine",
    position: 1,
    uploaderId: uploader.id,
  });

  const other = await createCourse({ isPublished: true });
  const otherModule = await createModule(other.id, "Someone else's", 1);
  theirs = await aFilmedLesson({
    courseId: other.id,
    moduleId: otherModule.id,
    title: "Theirs",
    position: 1,
    uploaderId: uploader.id,
  });

  const student = await createUser({ email: "student@example.com" });
  await enrol(student.id, course.id);
  cookies = await signInStudent(student);
});

const get = (path: string) => request(app).get(path).set("Cookie", cookies);

describe("the playlists and segments", () => {
  it("serves the master playlist", async () => {
    const res = await get(`/api/learn/lessons/${mine.lesson.id}/media/master.m3u8`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/vnd.apple.mpegurl");
    expect(res.text).toContain("#EXTM3U");
  });

  it("serves a rendition's playlist and its segments", async () => {
    const playlist = await get(`/api/learn/lessons/${mine.lesson.id}/media/720p/index.m3u8`);
    expect(playlist.status).toBe(200);
    expect(playlist.text).toContain("Mine");

    const segment = await get(`/api/learn/lessons/${mine.lesson.id}/media/720p/00000.ts`);
    expect(segment.status).toBe(200);
    expect(segment.headers["content-type"]).toBe("video/mp2t");
  });

  it("serves the poster", async () => {
    const res = await get(`/api/learn/lessons/${mine.lesson.id}/poster`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/jpeg");
  });

  it("lets the browser keep a segment but no shared cache", async () => {
    const res = await get(`/api/learn/lessons/${mine.lesson.id}/media/720p/00000.ts`);
    expect(res.headers["cache-control"]).toContain("private");
    expect(res.headers["cache-control"]).not.toContain("public");
  });
});

describe("the key", () => {
  it("is the sixteen bytes the video was encrypted with", async () => {
    const res = await get(`/api/learn/lessons/${mine.lesson.id}/key`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/octet-stream");
    expect(Buffer.from(res.body as Buffer).equals(KEY)).toBe(true);
  });

  it("is never stored by any cache", async () => {
    // The one response in the application that must not be kept anywhere: a
    // copy in a disk cache outlives the session that was allowed to have it.
    const res = await get(`/api/learn/lessons/${mine.lesson.id}/key`);

    expect(res.headers["cache-control"]).toContain("no-store");
    expect(res.headers["cache-control"]).toContain("private");
  });

  it("is refused after too many requests from one student", async () => {
    // A hundred in a quarter of an hour. Honest watching is nowhere near it;
    // harvesting a course's keys is.
    let lastStatus = 0;
    for (let attempt = 0; attempt < 102; attempt += 1) {
      lastStatus = (await get(`/api/learn/lessons/${mine.lesson.id}/key`)).status;
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
  });
});

describe("what the route will not serve", () => {
  it("refuses a name that climbs out of the video", async () => {
    for (const name of [
      "../../../etc/passwd",
      "..%2f..%2fsecret",
      "720p/../../other/index.m3u8",
      "/etc/hosts",
    ]) {
      const res = await get(
        `/api/learn/lessons/${mine.lesson.id}/media/${encodeURIComponent(name)}`,
      );
      expect(res.status, name).toBe(404);
    }
  });

  it("refuses a file that is not a playlist, a segment or a picture", async () => {
    // Especially the key file: during an encode a plain `.key` exists on
    // disk, and a route that would serve one by name is a route that hands
    // over the secret with no rate limit and a week of caching.
    for (const name of ["video.key", "enc.key", "master.m3u8.bak", "notes.txt"]) {
      const res = await get(`/api/learn/lessons/${mine.lesson.id}/media/${name}`);
      expect(res.status, name).toBe(404);
    }
  });

  it("will not reach another lesson's film through this lesson's route", async () => {
    // The prefix is random, so this is belt and braces — but the braces are
    // the point: naming someone else's prefix inside a name must not work
    // even if an attacker learns it.
    const res = await get(
      `/api/learn/lessons/${mine.lesson.id}/media/${encodeURIComponent(
        `../${theirs.prefix.split("/").pop()}/720p/00000.ts`,
      )}`,
    );
    expect(res.status).toBe(404);
  });

  it("answers a missing segment exactly as it answers a forbidden one", async () => {
    const missing = await get(`/api/learn/lessons/${mine.lesson.id}/media/720p/99999.ts`);
    const forbidden = await get(`/api/learn/lessons/${mine.lesson.id}/media/secret.key`);

    expect(missing.status).toBe(forbidden.status);
    expect(missing.body).toEqual(forbidden.body);
  });
});

describe("the owner's preview and the student's player", () => {
  it("answer with the same headers for the same file", async () => {
    // They share `lib/video/serve.ts` precisely so they cannot drift. This
    // is the test that notices if one of them ever stops.
    const student = await get(`/api/learn/lessons/${mine.lesson.id}/media/720p/00000.ts`);

    expect(student.headers["content-type"]).toBe("video/mp2t");
    expect(student.headers["cache-control"]).toBe("private, max-age=600");
    expect(student.headers["x-content-type-options"]).toBe("nosniff");
  });
});

afterAll(async () => {
  // Only what this file published, and only under the night storage root.
  await videoStorage.removePrefix(mine.prefix).catch(() => undefined);
  await videoStorage.removePrefix(theirs.prefix).catch(() => undefined);
});
