/**
 * A film prepared by the version that is on the server today, played by the
 * version about to replace it — with no re-encoding.
 *
 * Proved by doing it. The encoder is the real one from 540b408, kept
 * verbatim in `fixtures/transcode-540b408.ts`; everything around it — the
 * queue, the publish, the rows, the routes a student's player calls — is
 * this branch's. If the new version needed anything the old one did not
 * write, the player would find it missing here.
 *
 * Why it is believed to be safe, and what this checks is still true:
 *
 *  - the reading side (`lib/video/video-storage.ts` and the learn services)
 *    has not changed a byte since 540b408;
 *  - the writing side changed only ffmpeg's settings — two threads instead
 *    of one, `medium` instead of `slow`, progress read off stdout instead of
 *    stderr, and a progress bar weighted by rendition cost. None of those
 *    changes a file name, the playlists, the segments or the key.
 *
 * That is an argument. This is a test.
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AssetStatus, VideoJobStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { prepareStorage } from "../src/lib/storage/storage.js";
import { checkVideoTools, runTool } from "../src/lib/video/video-tools.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import * as transcoder from "../src/modules/video/transcode.js";
import { startVideoWorker, stopVideoWorker } from "../src/modules/video/worker.js";
import { transcode as transcodeAsOnTheServer } from "./fixtures/transcode-540b408.js";
import {
  adminCookies,
  createCourse,
  createLesson,
  createModule,
  createUser,
  enrol,
  resetDatabase,
  setUpOwner,
  signInStudent,
  type OwnerAccount,
} from "./setup/helpers.js";

const tools = await checkVideoTools();
const haveTools = tools.available;

let owner: OwnerAccount;
let cookies: string;
let lessonId: string;
let courseId: string;
let fixtures: string;

beforeAll(async () => {
  fixtures = await mkdtemp(join(tmpdir(), "course-old-films-"));
});

afterAll(async () => {
  await rm(fixtures, { recursive: true, force: true });
});

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  await rm(env.STORAGE_DIR, { recursive: true, force: true });
  await prepareStorage();

  owner = await setUpOwner();
  cookies = await adminCookies(owner);
  const course = await createCourse({ isPublished: true });
  courseId = course.id;
  const unit = await createModule(course.id, "Module", 1);
  const lesson = await createLesson(unit.id, "01-GETTING CLIENTS", 1, { isPublished: true });
  lessonId = lesson.id;
});

afterEach(async () => {
  await stopVideoWorker();
  vi.restoreAllMocks();
});

/** Two seconds of colour bars with a tone, as a real file. */
async function clip(name: string): Promise<string> {
  const path = join(fixtures, name);
  await runTool(tools.ffmpeg, [
    "-y",
    "-f", "lavfi", "-i", "testsrc=size=320x240:rate=25:duration=2",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-shortest", path,
  ], { timeoutMs: 120_000 });
  return path;
}

/** Uploads a file the way the dashboard does, chunk by chunk. */
async function uploadThrough(path: string): Promise<void> {
  const bytes = await readFile(path);
  const started = await request(app)
    .post(`/api/admin/course/lessons/${lessonId}/video/start`)
    .set("Cookie", cookies)
    .send({ fileName: "lesson.mp4", sizeBytes: bytes.length });
  expect(started.status).toBe(201);

  const size = (started.body as { chunkBytes: number }).chunkBytes;
  for (let offset = 0; offset < bytes.length; offset += size) {
    const res = await request(app)
      .post(`/api/admin/course/lessons/${lessonId}/video/chunk`)
      .set("Cookie", cookies)
      .set("Content-Type", "application/octet-stream")
      .set("X-Chunk-Offset", String(offset))
      .send(bytes.subarray(offset, Math.min(offset + size, bytes.length)));
    expect(res.status).toBe(200);
  }
}

async function runTheQueue(): Promise<void> {
  startVideoWorker();
  const until = Date.now() + 180_000;
  for (;;) {
    const pending = await prisma.videoJob.count({
      where: { status: { in: [VideoJobStatus.QUEUED, VideoJobStatus.RUNNING] } },
    });
    if (pending === 0) break;
    if (Date.now() > until) throw new Error("the queue did not finish");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  await stopVideoWorker();
}

/**
 * Makes the server encode with the old code.
 *
 * Only the encoder is swapped: the claim, the heartbeat, the publish, the
 * rows and every route stay this branch's. The old result carries no
 * `stages`, which this branch added for one log line and nothing reads, so
 * zeros stand in for it — the alternative is editing the fixture, and the
 * fixture's whole value is being untouched.
 */
function encodeAsTheServerDoesToday(): void {
  vi.spyOn(transcoder, "transcode").mockImplementation(async (options) => {
    const result = await transcodeAsOnTheServer(options);
    return { ...result, stages: { probe: 0, encode: 0, poster: 0 } };
  });
}

/** A student who has paid, with a session. */
async function payingStudent(): Promise<string> {
  const student = await createUser({ email: "paid@example.com", emailVerified: true });
  await enrol(student.id, courseId);
  return signInStudent({ email: "paid@example.com" });
}

describe.runIf(haveTools)("a film prepared by the version on the server", () => {
  it("is published by the new code without being encoded again", async () => {
    encodeAsTheServerDoesToday();
    await uploadThrough(await clip("old.mp4"));
    await runTheQueue();

    const lesson = await prisma.lesson.findUniqueOrThrow({
      where: { id: lessonId },
      include: { videoAsset: true },
    });
    expect(lesson.videoAsset?.status).toBe(AssetStatus.READY);
    expect(lesson.videoAsset?.durationSec).toBe(2);

    // One job, run once. Nothing re-encoded it on the way.
    const jobs = await prisma.videoJob.findMany();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.status).toBe(VideoJobStatus.DONE);
    expect(jobs[0]?.attempts).toBe(1);
  });

  it("plays: every piece the player asks for is served", async () => {
    encodeAsTheServerDoesToday();
    await uploadThrough(await clip("old-play.mp4"));
    await runTheQueue();

    const jar = await payingStudent();
    const base = `/api/learn/lessons/${lessonId}`;

    const master = await request(app).get(`${base}/media/master.m3u8`).set("Cookie", jar);
    expect(master.status).toBe(200);
    expect(master.text).toContain("#EXTM3U");

    // Every rendition the master names, and the first segment of each.
    const renditions = [...master.text.matchAll(/^([^#\s]+)\/index\.m3u8/gmu)].map((m) => m[1]);
    expect(renditions.length).toBeGreaterThan(0);

    for (const rendition of renditions) {
      const index = await request(app)
        .get(`${base}/media/${rendition ?? ""}/index.m3u8`)
        .set("Cookie", jar);
      expect(index.status, `${rendition ?? ""} playlist`).toBe(200);

      // The old encoder wrote AES-128 into the playlist, and the new code
      // serves the key the playlist points at.
      expect(index.text).toContain("#EXT-X-KEY:METHOD=AES-128");

      const first = /^([^#\s]+\.ts)$/mu.exec(index.text)?.[1];
      expect(first, `${rendition ?? ""} has a segment`).toBeTruthy();
      const segment = await request(app)
        .get(`${base}/media/${rendition ?? ""}/${first ?? ""}`)
        .set("Cookie", jar);
      expect(segment.status, `${rendition ?? ""} segment`).toBe(200);
      expect((segment.body as Buffer).length).toBeGreaterThan(0);
    }

    // The key itself: sixteen bytes, as AES-128 needs.
    const key = await request(app).get(`${base}/key`).set("Cookie", jar);
    expect(key.status).toBe(200);
    expect((key.body as Buffer).length).toBe(16);

    const poster = await request(app).get(`${base}/poster`).set("Cookie", jar);
    expect(poster.status).toBe(200);
    expect((poster.body as Buffer).length).toBeGreaterThan(0);
  });

  /**
   * And the segments really are the film: decrypted with the served key,
   * ffprobe reads two seconds of video out of them.
   *
   * A 200 with bytes in it is not proof that a student can watch. This is.
   */
  it("decrypts and probes as two seconds of video", async () => {
    encodeAsTheServerDoesToday();
    await uploadThrough(await clip("old-probe.mp4"));
    await runTheQueue();

    const jar = await payingStudent();
    const base = `/api/learn/lessons/${lessonId}`;

    const master = await request(app).get(`${base}/media/master.m3u8`).set("Cookie", jar);
    const rendition = /^([^#\s]+)\/index\.m3u8/mu.exec(master.text)?.[1] ?? "";
    const index = await request(app).get(`${base}/media/${rendition}/index.m3u8`).set("Cookie", jar);
    const key = await request(app).get(`${base}/key`).set("Cookie", jar);

    // Rebuild the stream on disk, as a player would hold it in memory, with
    // the key fetched from the route rather than from anywhere privileged.
    const played = await mkdtemp(join(tmpdir(), "course-play-"));
    try {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(join(played, "key.bin"), key.body as Buffer);
      const names = [...index.text.matchAll(/^([^#\s]+\.ts)$/gmu)].map((m) => m[1] ?? "");
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) {
        const segment = await request(app)
          .get(`${base}/media/${rendition}/${name}`)
          .set("Cookie", jar);
        await writeFile(join(played, name), segment.body as Buffer);
      }
      await writeFile(
        join(played, "index.m3u8"),
        index.text.replace(/URI="[^"]*"/u, 'URI="key.bin"'),
      );

      const probe = await runTool(
        tools.ffprobe,
        [
          "-v", "error",
          "-allowed_extensions", "ALL",
          "-show_entries", "format=duration",
          "-of", "default=noprint_wrappers=1:nokey=1",
          join(played, "index.m3u8"),
        ],
        { timeoutMs: 60_000 },
      );
      expect(Number.parseFloat(probe.stdout.trim())).toBeGreaterThan(1.5);
    } finally {
      await rm(played, { recursive: true, force: true });
    }
  });
});
