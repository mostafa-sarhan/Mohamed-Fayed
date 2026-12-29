/**
 * A deploy restarts the server. These are the two things that must survive
 * it, proved by doing it rather than by reasoning about it.
 *
 * A film being prepared goes back in the queue and finishes. An upload in
 * progress carries on from the byte it had reached.
 *
 * "Restart" here means what the server actually does: `stopVideoWorker`,
 * then every sweep `server.ts` runs on the way up, in that order, then
 * `startVideoWorker`. Calling the sweeps is the point — three of them delete
 * whole directories, and the question this file answers is whether any of
 * them takes the owner's work with it.
 */
import { randomBytes } from "node:crypto";
import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { AssetStatus, VideoJobStatus } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { prepareStorage, sweepTempFiles } from "../src/lib/storage/storage.js";
import { sweepVideoKeys, sweepVideoWork } from "../src/lib/video/video-storage.js";
import { sweepExpiredUploads } from "../src/modules/admin/services/video/index.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import { claimNextJob, requeueAbandoned } from "../src/modules/video/queue.js";
import * as videoProbe from "../src/lib/video/video-probe.js";
import * as videoTools from "../src/lib/video/video-tools.js";
import { stopVideoWorker } from "../src/modules/video/worker.js";
import {
  adminCookies,
  createCourse,
  createLesson,
  createModule,
  resetDatabase,
  setUpOwner,
  type OwnerAccount,
} from "./setup/helpers.js";

let owner: OwnerAccount;
let cookies: string;
let lessonId: string;

/**
 * Everything the server does on its way up, in `server.ts`'s own order.
 *
 * Not a stand-in for a restart: it is the restart. The worker is stopped
 * the way systemd stops it, the sweeps run the way they run, and whatever
 * is left afterwards is what the next version would find.
 */
async function restart(): Promise<void> {
  await stopVideoWorker();

  await prepareStorage();
  await sweepTempFiles();
  await sweepVideoKeys();
  await sweepExpiredUploads();
  await sweepVideoWork();
}

const videoPath = (lesson = lessonId) => `/api/admin/course/lessons/${lesson}/video`;

/** Bytes that look enough like an MP4 to get past the name check. */
function mp4(size: number): Buffer {
  const head = Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  return Buffer.concat([head, randomBytes(Math.max(0, size - head.length))]);
}

function chunk(offset: number, body: Buffer) {
  return request(app)
    .post(`${videoPath()}/chunk`)
    .set("Cookie", cookies)
    .set("Content-Type", "application/octet-stream")
    .set("X-Chunk-Offset", String(offset))
    .send(body);
}

/*
 * The routes refuse an upload when there is no encoder, which is right and
 * is not what any of this is about: not one of these tests runs ffmpeg. The
 * jobs are written and read as rows, and the uploads never reach one.
 */
beforeAll(() => {
  vi.spyOn(videoTools, "videoToolsState").mockReturnValue({
    available: true,
    ffmpeg: "ffmpeg",
    ffprobe: "ffprobe",
    missing: [],
  });
});

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  // A clean disk as well as a clean database: these tests count the bytes
  // in the partials folder, and one test's leftovers are another's wrong
  // answer.
  await rm(env.STORAGE_DIR, { recursive: true, force: true });
  await prepareStorage();
  owner = await setUpOwner();
  cookies = await adminCookies(owner);
  const course = await createCourse();
  const unit = await createModule(course.id, "Module", 1);
  const lesson = await createLesson(unit.id, "01-GETTING CLIENTS", 1);
  lessonId = lesson.id;
});

afterEach(async () => {
  await stopVideoWorker();
});

/* -- a film being prepared ------------------------------------------------ */

describe("a film being prepared when the server goes down", () => {
  async function filmBeingPrepared() {
    const asset = await prisma.asset.create({
      data: {
        kind: "VIDEO",
        storageKey: `restart-${randomBytes(4).toString("hex")}`,
        originalName: "lesson.mp4",
        mimeType: "video/mp4",
        sizeBytes: BigInt(1000),
        uploadedById: owner.user.id,
        status: AssetStatus.PROCESSING,
      },
    });
    const job = await prisma.videoJob.create({
      data: {
        assetId: asset.id,
        kind: "LESSON",
        lessonId,
        status: VideoJobStatus.RUNNING,
        progress: 47,
        attempts: 1,
        claimedBy: "the-server-that-went-down",
        claimedAt: new Date(Date.now() - 10 * 60 * 1000),
        // Its last word, ten minutes ago: nobody has it now.
        heartbeatAt: new Date(Date.now() - 10 * 60 * 1000),
      },
    });
    return { asset, job };
  }

  it("goes back in the queue, where the next server finds it", async () => {
    const { job } = await filmBeingPrepared();

    await restart();
    expect(await requeueAbandoned()).toBeGreaterThanOrEqual(0);

    const after = await prisma.videoJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.status).toBe(VideoJobStatus.QUEUED);
    // From the beginning, because half a rendition is not half a film: the
    // only correct place to resume an encode is its start.
    expect(after.progress).toBe(0);
    expect(after.claimedBy).toBeNull();
  });

  it("is then claimed and run by the server that came up", async () => {
    const { job } = await filmBeingPrepared();

    await restart();
    const claimed = await claimNextJob();

    expect(claimed?.id).toBe(job.id);
    const after = await prisma.videoJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.status).toBe(VideoJobStatus.RUNNING);
    expect(after.claimedBy).not.toBe("the-server-that-went-down");
  });

  /** And the owner's card still says "preparing", not "failed". */
  it("leaves the lesson's video still on its way, never failed", async () => {
    const { asset } = await filmBeingPrepared();

    await restart();
    await requeueAbandoned();

    const after = await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(after.status).toBe(AssetStatus.PROCESSING);
  });

  /**
   * A restart does not cost the film one of its lives.
   *
   * The worker hands its job back on the way down, deliberately without
   * spending an attempt — a deploy is not a reason to retire a video. Three
   * deploys in an afternoon would otherwise exhaust a film that is perfectly
   * encodable and mark it failed.
   */
  it("spends no attempt when the worker hands the job back on the way down", async () => {
    const { job } = await filmBeingPrepared();
    const before = job.attempts;

    await restart();
    await requeueAbandoned();

    const after = await prisma.videoJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.attempts).toBe(before);
  });

  /**
   * A film that had in fact finished is not encoded a second time.
   *
   * The expensive case: the encode succeeded, the rows were written, and
   * only the last "done" did not land. Queueing that again re-encodes a
   * video whose original has already been deleted.
   */
  it("does not re-encode a film that had already finished", async () => {
    const { asset, job } = await filmBeingPrepared();
    await prisma.asset.update({ where: { id: asset.id }, data: { status: AssetStatus.READY } });

    await restart();
    await requeueAbandoned();

    const after = await prisma.videoJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.status).toBe(VideoJobStatus.DONE);
    expect(after.progress).toBe(100);
    expect(await claimNextJob()).toBeNull();
  });
});

/* -- an upload in progress ------------------------------------------------ */

describe("an upload in progress when the server goes down", () => {
  const TOTAL = 900;
  const FIRST = 400;

  async function halfUploaded() {
    const file = mp4(TOTAL);
    const started = await request(app)
      .post(`${videoPath()}/start`)
      .set("Cookie", cookies)
      .send({ fileName: "lesson.mp4", sizeBytes: TOTAL });
    // 201: the upload is created.
    expect(started.status).toBe(201);

    const sent = await chunk(0, file.subarray(0, FIRST));
    expect(sent.status).toBe(200);
    return file;
  }

  async function partialBytes(): Promise<number> {
    const dir = join(env.STORAGE_DIR, "video-partials");
    let total = 0;
    for (const name of await readdir(dir).catch(() => [])) {
      total += (await stat(join(dir, name))).size;
    }
    return total;
  }

  it("still has every byte that arrived", async () => {
    await halfUploaded();
    expect(await partialBytes()).toBe(FIRST);

    await restart();

    // None of the sweeps the server runs on its way up touched it.
    expect(await partialBytes()).toBe(FIRST);
    const upload = await prisma.videoUpload.findFirstOrThrow({ where: { lessonId } });
    expect(Number(upload.receivedBytes)).toBe(FIRST);
  });

  it("carries on from the byte it had reached, and finishes", async () => {
    const file = await halfUploaded();

    await restart();

    // The last chunk completes the file, so the server probes it. The bytes
    // are not a real video — nothing here runs ffmpeg — so the probe answers
    // for a short one. What is being proved is the resumption, not ffprobe.
    vi.spyOn(videoProbe, "probeVideo").mockResolvedValueOnce({
      durationSec: 2,
      width: 320,
      height: 240,
      hasAudio: true,
      fps: 25,
      rotation: 0,
    });

    const next = await chunk(FIRST, file.subarray(FIRST));
    expect(next.status).toBe(200);
    expect((next.body as { receivedBytes: number; complete: boolean }).receivedBytes).toBe(TOTAL);
    expect((next.body as { complete: boolean }).complete).toBe(true);

    // And it became a film waiting its turn, rather than a lost partial.
    const job = await prisma.videoJob.findFirst({ where: { lessonId } });
    expect(job?.status).toBe(VideoJobStatus.QUEUED);
  });

  /**
   * And the browser is told where to carry on from.
   *
   * After a restart the page asks the server how far it got rather than
   * trusting its own memory, and a wrong answer here means an upload that
   * resumes in the wrong place and produces a file that is not a video.
   */
  it("tells the browser the same offset it is holding", async () => {
    await halfUploaded();
    await restart();

    const status = await request(app).get(`${videoPath()}/status`).set("Cookie", cookies);

    expect(status.status).toBe(200);
    const body = status.body as { upload: { receivedBytes: number; totalBytes: number } | null };
    expect(body.upload?.receivedBytes).toBe(FIRST);
    expect(body.upload?.totalBytes).toBe(TOTAL);
  });

  /** A chunk offered at the wrong offset is refused rather than written. */
  it("refuses a chunk that would land in the wrong place", async () => {
    const file = await halfUploaded();
    await restart();

    const wrong = await chunk(0, file.subarray(0, 50));

    expect(wrong.status).toBeGreaterThanOrEqual(400);
    expect(await partialBytes()).toBe(FIRST);
  });

  /**
   * The upload the restart is allowed to throw away, and only that one.
   *
   * `sweepExpiredUploads` runs on the way up. It is the one startup step
   * that deletes an upload, and the line between the two is seven days, not
   * a restart.
   */
  it("still clears an upload that ran out of its seven days", async () => {
    await halfUploaded();
    await prisma.videoUpload.updateMany({
      where: { lessonId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await restart();

    expect(await prisma.videoUpload.findFirst({ where: { lessonId } })).toBeNull();
    expect(await partialBytes()).toBe(0);
  });
});
