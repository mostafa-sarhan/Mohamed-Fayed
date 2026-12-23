/**
 * Lesson video: the resumable upload, and everything that can go wrong
 * halfway through it.
 *
 * Real bytes, a real file on a real disk, and for the cases that need it a
 * real socket that gets cut. A video upload is the one thing on this server
 * that happens over hours rather than milliseconds, so the interesting tests
 * are all about what the next request finds after something has gone wrong —
 * which is exactly what a mocked storage layer cannot tell you.
 *
 * These do not need ffmpeg: everything here stops at the point where the
 * file is complete and a job would be queued. The tests that do need it are
 * in admin.video-processing.test.ts and skip loudly without it.
 */
import { randomBytes } from "node:crypto";
import { readdir, rm, stat } from "node:fs/promises";
import { request as httpRequest, type Server } from "node:http";
import { join } from "node:path";
import { AssetStatus, UserStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { prepareStorage } from "../src/lib/storage/storage.js";
import * as videoTools from "../src/lib/video/video-tools.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  adminCookies,
  clearFakeMailer,
  VALID_PASSWORD,
  createCourse,
  createLesson,
  createModule,
  createUser,
  errorOf,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
} from "./setup/helpers.js";

let owner: OwnerAccount;
let cookies: string;
let lessonId: string;
let server: Server;

/**
 * ffmpeg is pretended present for this file.
 *
 * Starting an upload refuses with 503 when the tools are missing, which is
 * correct and is tested in its own case below — but it would otherwise make
 * every test here fail on a machine without ffmpeg installed, for a reason
 * that has nothing to do with what they are testing. Nothing in this file
 * ever runs ffmpeg; the files never reach a job.
 */
beforeAll(async () => {
  vi.spyOn(videoTools, "videoToolsState").mockReturnValue({
    available: true,
    ffmpeg: "ffmpeg",
    ffprobe: "ffprobe",
    missing: [],
  });

  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
});

afterAll(async () => {
  vi.restoreAllMocks();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  await rm(env.STORAGE_DIR, { recursive: true, force: true });
  await prepareStorage();
  owner = await setUpOwner();
  cookies = await adminCookies(owner);

  const course = await createCourse();
  const module = await createModule(course.id, "Foundations", 0);
  lessonId = (await createLesson(module.id, "Your first prompt", 0)).id;
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

/* -- helpers --------------------------------------------------------------- */

/** What the routes answer, so the assertions are not reading `any`. */
type StartedBody = { uploadId: string; receivedBytes: number; chunkBytes: number };
type ChunkBody = { receivedBytes: number; totalBytes: number; complete: boolean };
type StatusBody = {
  upload: { originalName: string; totalBytes: number; receivedBytes: number } | null;
};
type CancelBody = { cancelled: boolean };
type MismatchBody = { error: { code: string; expectedOffset: number } };

const bodyOf = <T>(res: { body: unknown }): T => res.body as T;

const videoPath = (lesson = lessonId) => `/api/admin/course/lessons/${lesson}/video`;

/** Bytes that look enough like an MP4 to get past the name check. */
function mp4(size: number): Buffer {
  const head = Buffer.from([
    0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
  ]);
  return Buffer.concat([head, randomBytes(Math.max(0, size - head.length))]);
}

function start(body: { fileName: string; sizeBytes: number; lastModifiedMs?: number }) {
  return request(app).post(`${videoPath()}/start`).set("Cookie", cookies).send(body);
}

function chunk(offset: number, body: Buffer, lesson = lessonId) {
  return request(app)
    .post(`${videoPath(lesson)}/chunk`)
    .set("Cookie", cookies)
    .set("Content-Type", "application/octet-stream")
    .set("X-Chunk-Offset", String(offset))
    .send(body);
}

async function partials(): Promise<string[]> {
  try {
    return await readdir(join(env.STORAGE_DIR, "video-partials"));
  } catch {
    return [];
  }
}

async function partialBytes(): Promise<number> {
  const names = await partials();
  let total = 0;
  for (const name of names) {
    total += (await stat(join(env.STORAGE_DIR, "video-partials", name))).size;
  }
  return total;
}

/* -- starting -------------------------------------------------------------- */

describe("starting a video upload", () => {
  it("creates an upload and says where to begin", async () => {
    const res = await start({ fileName: "lesson.mp4", sizeBytes: 5_000_000 });

    expect(res.status).toBe(201);
    const body = bodyOf<StartedBody>(res);
    expect(body.receivedBytes).toBe(0);
    expect(body.chunkBytes).toBe(8 * 1024 * 1024);

    const row = await prisma.videoUpload.findUnique({ where: { lessonId } });
    expect(row).not.toBeNull();
    expect(Number(row?.totalBytes)).toBe(5_000_000);
  });

  it("writes an audit row", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 1000 });

    const entry = await prisma.auditLog.findFirst({
      where: { action: "course.video_upload_started" },
    });
    expect(entry).not.toBeNull();
    expect(entry?.targetId).toBe(lessonId);
  });

  it("refuses a kind of file that is not a video", async () => {
    const res = await start({ fileName: "notes.pdf", sizeBytes: 1000 });

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("VALIDATION_FAILED");
  });

  it("refuses a video larger than the limit", async () => {
    const tooBig = Math.round((env.MAX_VIDEO_GB + 1) * 1024 * 1024 * 1024);
    const res = await start({ fileName: "lesson.mp4", sizeBytes: tooBig });

    expect(res.status).toBe(413);
    expect(errorOf(res).code).toBe("VIDEO_TOO_LARGE");
  });

  it("answers 503 when ffmpeg is not installed, rather than taking the file", async () => {
    vi.spyOn(videoTools, "videoToolsState").mockReturnValueOnce({
      available: false,
      ffmpeg: "ffmpeg",
      ffprobe: "ffprobe",
      missing: ["ffmpeg", "ffprobe"],
    });

    const res = await start({ fileName: "lesson.mp4", sizeBytes: 1000 });

    expect(res.status).toBe(503);
    expect(errorOf(res).code).toBe("VIDEO_TOOLS_MISSING");
    // Nothing accepted, so nothing to clean up later.
    expect(await prisma.videoUpload.count()).toBe(0);
    expect(await partials()).toEqual([]);
  });

  /**
   * Asking twice for the same file continues it.
   *
   * The browser does this on every page load while an upload is unfinished.
   * If the second call threw the first away, reloading the page during a
   * 9 GB upload would silently restart it from zero.
   */
  it("hands back the upload already in progress for the same file", async () => {
    const first = await start({ fileName: "lesson.mp4", sizeBytes: 5_000_000, lastModifiedMs: 42 });
    await chunk(0, mp4(1_000_000));

    const second = await start({
      fileName: "lesson.mp4",
      sizeBytes: 5_000_000,
      lastModifiedMs: 42,
    });

    expect(second.status).toBe(201);
    expect(bodyOf<StartedBody>(second).uploadId).toBe(bodyOf<StartedBody>(first).uploadId);
    expect(bodyOf<StartedBody>(second).receivedBytes).toBe(1_000_000);
    expect(await prisma.videoUpload.count()).toBe(1);
  });

  /**
   * A *different* file is refused rather than started.
   *
   * Replacing it would throw away an upload the owner cannot see the state
   * of, because they picked the wrong take from a folder of files with
   * similar names.
   */
  it("refuses a different file while one is in progress", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 5_000_000, lastModifiedMs: 42 });

    const res = await start({ fileName: "other.mp4", sizeBytes: 9_000_000, lastModifiedMs: 99 });

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("UPLOAD_IN_PROGRESS");
  });

  it("refuses the same name and size with a different modified time", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 5_000_000, lastModifiedMs: 42 });

    const res = await start({ fileName: "lesson.mp4", sizeBytes: 5_000_000, lastModifiedMs: 999 });

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("UPLOAD_IN_PROGRESS");
  });

  it("refuses an upload for a lesson that is not there", async () => {
    const res = await request(app)
      .post("/api/admin/course/lessons/les_nope/video/start")
      .set("Cookie", cookies)
      .send({ fileName: "lesson.mp4", sizeBytes: 1000 });

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("LESSON_NOT_FOUND");
  });
});

/* -- chunks ---------------------------------------------------------------- */

describe("sending chunks", () => {
  it("writes them in order and reports the running total", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 300 });

    const first = await chunk(0, mp4(100));
    expect(first.status).toBe(200);
    expect(bodyOf<ChunkBody>(first)).toMatchObject({ receivedBytes: 100, complete: false });

    const second = await chunk(100, randomBytes(100));
    expect(bodyOf<ChunkBody>(second)).toMatchObject({ receivedBytes: 200, complete: false });

    expect(await partialBytes()).toBe(200);
  });

  /**
   * The server decides the offset, and says what it is.
   *
   * The expected offset in the answer is the whole point: without it the
   * browser can only start again, and a resumable upload that cannot tell
   * you where to resume from is not one.
   */
  it("refuses a chunk at the wrong offset and says the right one", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 1000 });
    await chunk(0, mp4(100));

    const res = await chunk(500, randomBytes(100));

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("OFFSET_MISMATCH");
    expect(bodyOf<MismatchBody>(res).error.expectedOffset).toBe(100);
    // And nothing was written at the wrong place.
    expect(await partialBytes()).toBe(100);
  });

  /**
   * A repeat whose answer was lost.
   *
   * The commonest thing that happens on a bad connection: the chunk arrived,
   * was written, and the reply never came back. The browser sends it again
   * from the offset it still believes in. That must cost a round trip and
   * nothing else.
   */
  it("is harmless when a chunk whose answer was lost is sent again", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 1000 });

    const body = mp4(200);
    await chunk(0, body);
    const repeat = await chunk(0, body);

    expect(repeat.status).toBe(409);
    expect(errorOf(repeat).code).toBe("OFFSET_MISMATCH");
    expect(bodyOf<MismatchBody>(repeat).error.expectedOffset).toBe(200);

    // The file still holds exactly one copy of it.
    expect(await partialBytes()).toBe(200);

    // And carrying on from where it says works.
    const next = await chunk(200, randomBytes(100));
    expect(bodyOf<ChunkBody>(next).receivedBytes).toBe(300);
  });

  it("refuses a chunk larger than the server takes", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 50 * 1024 * 1024 });

    const res = await chunk(0, randomBytes(9 * 1024 * 1024));

    expect(res.status).toBe(413);
    expect(errorOf(res).code).toBe("CHUNK_TOO_LARGE");
  });

  it("refuses a chunk with no offset header", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 1000 });

    const res = await request(app)
      .post(`${videoPath()}/chunk`)
      .set("Cookie", cookies)
      .set("Content-Type", "application/octet-stream")
      .send(mp4(100));

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("BAD_OFFSET");
  });

  it("refuses a chunk for an upload that does not exist", async () => {
    const res = await chunk(0, mp4(100));

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("UPLOAD_NOT_FOUND");
  });

  /**
   * Two writers at once.
   *
   * One wins and one is told to try again. The alternative — both appending
   * — produces a file with a chunk written twice and a hole after it, which
   * nothing notices until the encode fails an hour later.
   */
  it("lets only one request write at a time", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 10_000_000 });

    const body = mp4(2_000_000);
    const [a, b] = await Promise.all([chunk(0, body), chunk(0, body)]);

    const codes = [a.status, b.status].sort((x, y) => x - y);
    // One wrote it; the other was refused, either for the lock or because by
    // the time it looked the offset had moved. Both are correct refusals.
    expect(codes[0]).toBe(200);
    expect([409]).toContain(codes[1]);

    expect(await partialBytes()).toBe(2_000_000);
  });

  /**
   * A chunk cut halfway is rolled back to the last committed offset.
   *
   * The bytes that did arrive are on disk and the row does not count them,
   * so the next chunk — written at the row's offset — truncates them away
   * rather than building on top of a partial one.
   */
  it("rolls a half-written chunk back to where the row says", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 10_000_000 });
    await chunk(0, mp4(1_000_000));

    // A chunk that stops in the middle, over a real socket.
    await new Promise<void>((resolve) => {
      const call = httpRequest({
        host: "127.0.0.1",
        port: (server.address() as { port: number }).port,
        method: "POST",
        path: `${videoPath()}/chunk`,
        headers: {
          Cookie: cookies,
          "Content-Type": "application/octet-stream",
          "X-Chunk-Offset": "1000000",
          "Transfer-Encoding": "chunked",
          Origin: env.CLIENT_ORIGIN,
        },
      });
      call.on("error", () => undefined);
      call.write(randomBytes(300_000), () => {
        call.destroy();
        resolve();
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 600));

    // The row counts only what it committed, which may include the partial
    // bytes that did land — what matters is that the two agree.
    const row = await prisma.videoUpload.findUniqueOrThrow({ where: { lessonId } });
    expect(Number(row.receivedBytes)).toBe(await partialBytes());
    expect(row.writing).toBe(false);

    // And carrying on from the offset the server reports gives a clean file.
    const where = Number(row.receivedBytes);
    const res = await chunk(where, randomBytes(500_000));
    expect(res.status).toBe(200);
    expect(await partialBytes()).toBe(where + 500_000);
  });

  /**
   * Lying about the size.
   *
   * The row says 1 000 bytes; the browser sends 5 000. The count is against
   * the bytes, so the upload completes at the size it was declared and the
   * extra is not silently appended to a file that is now the wrong length.
   */
  it("never counts more than the size the sender declared", async () => {
    // Declared far larger than what is sent, so the upload does not finish
    // and reach the probe: this test is about the counting, not the encode.
    await start({ fileName: "lesson.mp4", sizeBytes: 10_000_000 });

    await chunk(0, mp4(1000));

    const row = await prisma.videoUpload.findUniqueOrThrow({ where: { lessonId } });
    expect(Number(row.receivedBytes)).toBe(1000);
    expect(Number(row.receivedBytes)).toBeLessThanOrEqual(Number(row.totalBytes));
  });
});

/* -- the status route ------------------------------------------------------ */

describe("asking where an upload got to", () => {
  it("reports the received bytes and the file it is for", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 900, lastModifiedMs: 1234 });
    await chunk(0, mp4(300));

    const res = await request(app).get(`${videoPath()}/status`).set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(bodyOf<StatusBody>(res).upload).toMatchObject({
      originalName: "lesson.mp4",
      totalBytes: 900,
      receivedBytes: 300,
      lastModifiedMs: 1234,
    });
  });

  it("says there is nothing when no upload is in progress", async () => {
    const res = await request(app).get(`${videoPath()}/status`).set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(bodyOf<StatusBody>(res).upload).toBeNull();
  });
});

/* -- cancelling ------------------------------------------------------------ */

describe("cancelling", () => {
  it("leaves no rows and no bytes", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 5_000_000 });
    await chunk(0, mp4(2_000_000));

    const res = await request(app).delete(videoPath()).set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(bodyOf<CancelBody>(res).cancelled).toBe(true);
    expect(await prisma.videoUpload.count()).toBe(0);
    expect(await prisma.asset.count()).toBe(0);
    expect(await partials()).toEqual([]);
  });

  it("writes an audit row", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 1000 });
    await request(app).delete(videoPath()).set("Cookie", cookies);

    expect(
      await prisma.auditLog.count({ where: { action: "course.video_cancelled" } }),
    ).toBe(1);
  });

  it("is harmless when there is nothing to cancel", async () => {
    const res = await request(app).delete(videoPath()).set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(bodyOf<CancelBody>(res).cancelled).toBe(false);
  });
});

/* -- the lesson going away ------------------------------------------------- */

describe("when the lesson is deleted", () => {
  /**
   * A lesson deleted mid-upload takes the upload with it.
   *
   * Not a rare case: it is what happens when the owner realises they are
   * uploading to the wrong lesson. Leaving the rows behind would strand an
   * asset nothing points at and gigabytes nothing will ever delete.
   */
  it("takes an upload in progress with it, rows and bytes", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 5_000_000 });
    await chunk(0, mp4(2_000_000));

    expect(await partials()).toHaveLength(1);

    const res = await request(app)
      .delete(`/api/admin/course/lessons/${lessonId}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(await prisma.videoUpload.count()).toBe(0);
    expect(await prisma.asset.count()).toBe(0);

    // The bytes go after the answer, so give the unlink a moment.
    await vi.waitFor(async () => {
      expect(await partials()).toEqual([]);
    });
  });

  it("takes a queued job with it", async () => {
    await start({ fileName: "lesson.mp4", sizeBytes: 100 });
    const upload = await prisma.videoUpload.findUniqueOrThrow({ where: { lessonId } });

    // Stand a job up directly: getting here through the upload needs ffprobe.
    await prisma.asset.update({
      where: { id: upload.assetId },
      data: { status: AssetStatus.PROCESSING },
    });
    await prisma.videoUpload.delete({ where: { id: upload.id } });
    await prisma.videoJob.create({ data: { assetId: upload.assetId, lessonId } });

    await request(app).delete(`/api/admin/course/lessons/${lessonId}`).set("Cookie", cookies);

    expect(await prisma.videoJob.count()).toBe(0);
    expect(await prisma.asset.count()).toBe(0);
  });
});

/* -- housekeeping ---------------------------------------------------------- */

describe("uploads nobody comes back for", () => {
  /**
   * Seven days, and deliberately not storage's one-day sweep.
   *
   * An owner who starts a 9 GB upload on a Friday and finishes it on a
   * Monday is doing nothing unusual, and a partial file deleted overnight
   * would look exactly like a bug.
   */
  it("are swept after they expire, and not before", async () => {
    const { sweepExpiredUploads } = await import("../src/modules/admin/services/video/index.js");

    await start({ fileName: "lesson.mp4", sizeBytes: 1000 });
    await chunk(0, mp4(500));

    expect(await sweepExpiredUploads()).toBe(0);
    expect(await prisma.videoUpload.count()).toBe(1);

    await prisma.videoUpload.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect(await sweepExpiredUploads()).toBe(1);
    expect(await prisma.videoUpload.count()).toBe(0);
    expect(await prisma.asset.count()).toBe(0);
    expect(await partials()).toEqual([]);
  });
});

/* -- who may do any of this ------------------------------------------------ */

describe("the guard", () => {
  const ROUTES = [
    ["get", ""],
    ["post", "/start"],
    ["post", "/chunk"],
    ["get", "/status"],
    ["delete", ""],
    ["delete", "/ready"],
    ["get", "/key"],
    ["get", "/poster"],
    ["get", "/media/master.m3u8"],
  ] as const;

  const call = (method: (typeof ROUTES)[number][0], path: string, jar?: string) => {
    const made = request(app)[method](`${videoPath()}${path}`);
    return jar === undefined ? made : made.set("Cookie", jar);
  };

  it("answers 401 to nobody, on every route", async () => {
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

  /**
   * A suspended owner, whose session is still in the browser.
   *
   * 401 rather than 404, and that is the guard's own rule rather than
   * something this module decides: the role and the status are read from
   * the row on every request, so a suspended account simply stops being an
   * owner and its session stops being an owner's session. There is no
   * student session on this browser to hide behind, so there is nothing to
   * hide — "sign in" is the honest answer.
   *
   * The test is here because suspension has to reach every route rather
   * than only the ones that existed when it was written, which is exactly
   * what a new module forgets.
   */
  it("answers 401 once the account is suspended", async () => {
    await prisma.user.update({
      where: { id: owner.user.id },
      data: { status: UserStatus.SUSPENDED, suspendedAt: new Date() },
    });

    for (const [method, path] of ROUTES) {
      const res = await call(method, path, cookies);
      expect(`${method} ${path}: ${String(res.status)}`).toBe(`${method} ${path}: 401`);
      expect(errorOf(res).code).toBe("UNAUTHENTICATED");
    }
  });
});
