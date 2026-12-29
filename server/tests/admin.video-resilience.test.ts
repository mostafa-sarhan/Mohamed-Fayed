/**
 * What the video pipeline does when something underneath it goes wrong.
 *
 * Every test here stands for a way the server used to lose work or fall over:
 * a database blip during an encode taking the whole process with it, a
 * restart leaving an orphaned ffmpeg to encode a video twice, a crash looping
 * on one file for ever, a published folder nothing points at, and an upload
 * that arrived in full and could never be finished.
 *
 * The ones that need a real encode say so with `describe.runIf(haveTools)`,
 * the same as the processing suite. The rest need no ffmpeg at all: a failure
 * nobody can reproduce without a video encoder installed is a failure that
 * will not be noticed.
 */
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { AssetStatus, VideoJobStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { prepareStorage } from "../src/lib/storage/storage.js";
import * as videoProbe from "../src/lib/video/video-probe.js";
import { sweepVideoWork, videoStorage, WORK_DIR } from "../src/lib/video/video-storage.js";
import * as videoTools from "../src/lib/video/video-tools.js";
import { checkVideoTools, runTool } from "../src/lib/video/video-tools.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import * as queue from "../src/modules/video/queue.js";
import { MAX_ATTEMPTS, requeueAbandoned } from "../src/modules/video/queue.js";
import * as transcoder from "../src/modules/video/transcode.js";
import { heartbeatTick, startVideoWorker, stopVideoWorker } from "../src/modules/video/worker.js";
import {
  adminCookies,
  createCourse,
  createLesson,
  createModule,
  clearFakeMailer,
  errorOf,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
  waitFor,
} from "./setup/helpers.js";

const tools = await checkVideoTools();
const haveTools = tools.available;

let owner: OwnerAccount;
let cookies: string;
let lessonId: string;
let fixtures: string;

beforeAll(async () => {
  fixtures = await mkdtemp(join(tmpdir(), "course-video-resilience-"));
});

afterAll(async () => {
  if (fixtures !== undefined) await rm(fixtures, { recursive: true, force: true });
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
  vi.restoreAllMocks();
  await settleEmail();
  clearFakeMailer();
});

/** An asset and a job for it, in whatever state the test needs. */
async function jobFor(
  state: {
    status?: VideoJobStatus;
    attempts?: number;
    heartbeatAt?: Date | null;
    claimedBy?: string;
  } = {},
) {
  const asset = await prisma.asset.create({
    data: {
      kind: "VIDEO",
      storageKey: "video-partials/whatever",
      originalName: "lecture.mp4",
      mimeType: "video/mp4",
      sizeBytes: 1n,
      status: AssetStatus.PROCESSING,
      uploadedById: owner.user.id,
    },
  });

  const job = await prisma.videoJob.create({
    data: {
      assetId: asset.id,
      lessonId,
      status: state.status ?? VideoJobStatus.RUNNING,
      attempts: state.attempts ?? 0,
      claimedBy: state.claimedBy ?? "a-worker-that-died",
      claimedAt: new Date(Date.now() - queue.HEARTBEAT_STALE_MS * 2),
      heartbeatAt:
        state.heartbeatAt === undefined
          ? new Date(Date.now() - queue.HEARTBEAT_STALE_MS * 2)
          : state.heartbeatAt,
    },
  });

  return { asset, job };
}

/* -- 1. the heartbeat ------------------------------------------------------ */

/**
 * A failed heartbeat used to be an unhandled rejection.
 *
 * `void heartbeat(...).then(...)` with no catch: one database call that did
 * not come back — a dropped pool connection, a database restarted underneath
 * a long encode — and Node ends the process over it. The server went down in
 * the middle of other people's requests because an UPDATE timed out.
 */
describe("a heartbeat that cannot be written", () => {
  it("is caught rather than left to take the process down", async () => {
    const { job } = await jobFor();
    const stopper = new AbortController();
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);

    vi.spyOn(queue, "heartbeat").mockRejectedValueOnce(new Error("the pool went away"));

    // The assertion is that this resolves at all. Unhandled, the rejection
    // would escape the interval callback with nobody to catch it.
    await expect(heartbeatTick(job.id, 40, stopper)).resolves.toBeUndefined();
    expect(quiet).toHaveBeenCalled();
  });

  /**
   * And the encode carries on.
   *
   * A beat that could not be written says nothing about the job, so the
   * alternative — treating silence as death — would abort a two-hour encode
   * because one statement timed out.
   */
  it("treats the job as still alive, so the encode is not aborted", async () => {
    const { job } = await jobFor();
    const stopper = new AbortController();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(queue, "heartbeat").mockRejectedValueOnce(new Error("the pool went away"));

    await heartbeatTick(job.id, 40, stopper);

    expect(stopper.signal.aborted).toBe(false);
  });

  /** A beat that was written and came back false still means stop. */
  it("still aborts when the job has really gone", async () => {
    const { job } = await jobFor();
    const stopper = new AbortController();
    vi.spyOn(queue, "heartbeat").mockResolvedValueOnce(false);

    await heartbeatTick(job.id, 40, stopper);

    expect(stopper.signal.aborted).toBe(true);
  });
});

/* -- 2. where an encode does its work -------------------------------------- */

/**
 * Working directories belong on the disk that was measured.
 *
 * The free-space check that guards an upload measures STORAGE_DIR. While the
 * encode wrote to the system temporary folder, that check was measuring a
 * different filesystem from the one being filled — and on a server whose
 * /tmp is a small partition or a RAM disk, a 9 GB video could pass the check
 * and then run out of room at 90%.
 */
describe("where an encode assembles its output", () => {
  it("is inside the storage directory, not the system temporary folder", async () => {
    const dir = await videoStorage.workingDirectory();

    try {
      /*
       * Its parent, exactly, rather than "starts with".
       *
       * The suite's own STORAGE_DIR is a folder under the system temporary
       * one — deliberately, so a test run cannot touch a developer's real
       * storage — so "is not under tmpdir" is not the thing to assert here.
       * What distinguishes the two behaviours is the parent: this used to be
       * a direct child of the temporary folder, and is now a child of
       * video-work inside the root.
       */
      expect(dirname(dir)).toBe(resolve(env.STORAGE_DIR, WORK_DIR));
      expect(dirname(dir)).not.toBe(tmpdir());
      // Really there, and a directory.
      expect((await stat(dir)).isDirectory()).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  /**
   * Publishing is then a rename on one filesystem.
   *
   * Which is what makes a video appear complete or not at all. Across a
   * boundary it is a copy of every segment, and the fallback that does it
   * has to stage and rename to keep the same guarantee.
   */
  it("is on the same filesystem as the published videos, so publishing is one move", async () => {
    const dir = await videoStorage.workingDirectory();
    await writeFile(join(dir, "master.m3u8"), "#EXTM3U\n");

    const prefix = videoStorage.newPrefix();
    await videoStorage.publish(dir, prefix);

    expect(await videoStorage.sizeUnder(prefix, "master.m3u8")).toBeGreaterThan(0);
    // The working directory is gone: moved, not copied and left behind.
    await expect(stat(dir)).rejects.toThrow();
  });

  it("clears what an earlier run left behind, at startup", async () => {
    const abandoned = await videoStorage.workingDirectory();
    await writeFile(join(abandoned, "00000.ts"), "half an encode");

    expect(await sweepVideoWork()).toBe(1);

    await expect(stat(abandoned)).rejects.toThrow();
    // The folder itself stays; it is the next encode's home.
    expect(await readdir(join(env.STORAGE_DIR, WORK_DIR))).toEqual([]);
  });

  it("says nothing and does nothing when there is no such folder", async () => {
    await rm(join(env.STORAGE_DIR, WORK_DIR), { recursive: true, force: true });
    expect(await sweepVideoWork()).toBe(0);
  });
});

/* -- 4. a job that keeps crashing the server ------------------------------- */

/**
 * `requeueAbandoned` is the crash path, and it used to have no ceiling.
 *
 * A file that takes the process down with it never reaches `failJob`, so the
 * attempt count was never consulted: the job was found stale, queued, claimed,
 * and brought the server down again — for ever, on a loop, with every restart
 * spending its first minutes on the one video that cannot be encoded.
 */
describe("a job that has used every attempt", () => {
  it("is given up on rather than queued again for ever", async () => {
    const { asset, job } = await jobFor({ attempts: MAX_ATTEMPTS });

    expect(await requeueAbandoned()).toBe(0);

    const after = await prisma.videoJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.status).toBe(VideoJobStatus.FAILED);
    expect(after.claimedBy).toBeNull();

    // A reason in the owner's words, not a stack trace.
    expect(after.reason).toBeTruthy();
    expect(after.reason!.length).toBeLessThan(200);
    expect(after.reason).not.toContain("Error:");

    // And the asset with it: the card reads the asset for "failed", so a
    // failed job beside a PROCESSING asset shows a video for ever nearly done.
    const assetAfter = await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(assetAfter.status).toBe(AssetStatus.FAILED);
  });

  it("is not claimed again afterwards", async () => {
    await jobFor({ attempts: MAX_ATTEMPTS });

    await requeueAbandoned();

    expect(await queue.claimNextJob()).toBeNull();
  });

  /** One attempt short of the ceiling is still a job worth retrying. */
  it("leaves a job with attempts to spare in the queue", async () => {
    const { asset, job } = await jobFor({ attempts: MAX_ATTEMPTS - 1 });

    expect(await requeueAbandoned()).toBe(1);

    const after = await prisma.videoJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.status).toBe(VideoJobStatus.QUEUED);
    expect(after.progress).toBe(0);

    const assetAfter = await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(assetAfter.status).toBe(AssetStatus.PROCESSING);
  });
});

/* -- 6. an upload that arrived in full ------------------------------------- */

const videoRoute = (suffix = "") => `/api/admin/course/lessons/${lessonId}/video${suffix}`;

/** An upload row at 100%, with a real file on disk, and no job. */
async function completedUpload(bytes = 2048) {
  const storageKey = videoStorage.newPartialKey();
  await videoStorage.writeChunkAt(storageKey, 0, Readable.from([Buffer.alloc(bytes, 7)]));

  const asset = await prisma.asset.create({
    data: {
      kind: "VIDEO",
      storageKey,
      originalName: "lecture.mp4",
      mimeType: "video/mp4",
      sizeBytes: BigInt(bytes),
      status: AssetStatus.UPLOADING,
      uploadedById: owner.user.id,
    },
  });

  const upload = await prisma.videoUpload.create({
    data: {
      lessonId,
      assetId: asset.id,
      originalName: "lecture.mp4",
      totalBytes: BigInt(bytes),
      receivedBytes: BigInt(bytes),
      lastModifiedMs: 1n,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  return { asset, upload, storageKey, bytes };
}

const facts = {
  durationSec: 2,
  width: 320,
  height: 240,
  hasAudio: true,
  fps: 25,
  rotation: 0,
};

/**
 * The server died between the last chunk and the job being created.
 *
 * The row says 100%, the file is whole, and nothing is queued — and the
 * browser has nothing left to send, so it can never finish this itself. It
 * sat at 100% for ever, and the only sign anything was wrong was a video that
 * never started processing.
 */
describe("an upload that is already complete when the browser comes back", () => {
  it("is finished by the server, and the answer says so", async () => {
    const { asset, upload, bytes } = await completedUpload();
    vi.spyOn(videoProbe, "probeVideo").mockResolvedValueOnce(facts);

    const res = await request(app)
      .post(videoRoute("/start"))
      .set("Cookie", cookies)
      .send({ fileName: "lecture.mp4", sizeBytes: bytes, lastModifiedMs: 1 });

    expect(res.status).toBe(201);
    const body = res.body as { receivedBytes: number; complete: boolean };
    expect(body.complete).toBe(true);
    // Nothing left to send, which is what ends the browser's loop.
    expect(body.receivedBytes).toBe(bytes);

    // A job exists, the asset is being processed, and the upload row is done.
    const job = await prisma.videoJob.findUniqueOrThrow({ where: { assetId: asset.id } });
    expect(job.status).toBe(VideoJobStatus.QUEUED);
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } })).status).toBe(
      AssetStatus.PROCESSING,
    );
    expect(await prisma.videoUpload.findUnique({ where: { id: upload.id } })).toBeNull();
  });

  /**
   * The card stops showing 100% for ever.
   *
   * This is the state the owner actually sees, and the reason the fix is
   * worth having: before it, `percent` was 100 with `status` UPLOADING and
   * stayed there.
   */
  it("moves the card from uploading to processing", async () => {
    const { bytes } = await completedUpload();
    vi.spyOn(videoProbe, "probeVideo").mockResolvedValueOnce(facts);

    const before = await request(app).get(videoRoute()).set("Cookie", cookies);
    expect((before.body as { status: string; percent: number }).status).toBe("UPLOADING");
    expect((before.body as { percent: number }).percent).toBe(100);

    await request(app)
      .post(videoRoute("/start"))
      .set("Cookie", cookies)
      .send({ fileName: "lecture.mp4", sizeBytes: bytes, lastModifiedMs: 1 });

    const after = await request(app).get(videoRoute()).set("Cookie", cookies);
    expect((after.body as { status: string }).status).toBe("PROCESSING");
  });

  /**
   * How long the encode has been going, measured by the server's own clock.
   *
   * The card turns this and `percent` into "about twenty minutes left". It
   * used to be the moment the job was claimed, which the browser subtracted
   * from *its* clock — so a laptop a few minutes fast reported minutes of
   * encoding that had not happened, and one set wrongly by an hour showed
   * nothing at all. A duration cannot be read against the wrong clock.
   */
  it("reports how long the running encode has been going", async () => {
    const { job } = await jobFor({ status: VideoJobStatus.RUNNING });
    await prisma.videoJob.update({
      where: { id: job.id },
      data: { claimedAt: new Date(Date.now() - 600_000), progress: 25 },
    });

    const res = await request(app).get(videoRoute()).set("Cookie", cookies);
    const body = res.body as { status: string; percent: number; preparingSeconds: number };

    expect(body.status).toBe("PROCESSING");
    expect(body.percent).toBe(25);
    // Ten minutes, give or take the time the test itself took.
    expect(body.preparingSeconds).toBeGreaterThanOrEqual(600);
    expect(body.preparingSeconds).toBeLessThan(620);
  });

  /** Nothing is claimed yet, so there is nothing to measure. */
  it("says nothing about elapsed time while the job is still queued", async () => {
    const { job } = await jobFor({ status: VideoJobStatus.QUEUED });
    await prisma.videoJob.update({ where: { id: job.id }, data: { claimedAt: null } });

    const res = await request(app).get(videoRoute()).set("Cookie", cookies);
    expect((res.body as { preparingSeconds: number | null }).preparingSeconds).toBeNull();
  });

  /** An upload still mid-flight is handed back as it always was. */
  it("still just reports the offset for an upload that is not finished", async () => {
    const { upload } = await completedUpload(4096);
    await prisma.videoUpload.update({
      where: { id: upload.id },
      data: { receivedBytes: 1024n },
    });
    const probe = vi.spyOn(videoProbe, "probeVideo");

    const res = await request(app)
      .post(videoRoute("/start"))
      .set("Cookie", cookies)
      .send({ fileName: "lecture.mp4", sizeBytes: 4096, lastModifiedMs: 1 });

    expect(res.status).toBe(201);
    const body = res.body as { receivedBytes: number; complete: boolean };
    expect(body.complete).toBe(false);
    expect(body.receivedBytes).toBe(1024);
    expect(probe).not.toHaveBeenCalled();
    expect(await prisma.videoJob.count()).toBe(0);
  });
});

/* -- 6b. a probe that reached no verdict ----------------------------------- */

/**
 * A timeout is not a verdict, and used to be treated as one.
 *
 * `finishUpload` deleted the upload on *any* probe failure — so a server busy
 * encoding something else, where ffprobe took more than its minute, answered a
 * complete nine-gigabyte upload by throwing it away. The owner's only recourse
 * was to send the whole file again, to a server just as busy.
 */
describe("a video the server could not check", () => {
  it("maps a timed-out probe to ProbeUnavailable rather than NotAVideo", async () => {
    vi.spyOn(videoTools, "runTool").mockResolvedValueOnce({
      code: null,
      stdout: "",
      stderr: "",
      timedOut: true,
    });

    await expect(videoProbe.probeVideo("/nowhere/lecture.mp4", "mov,mp4,m4a,3gp,3g2,mj2")).rejects
      .toBeInstanceOf(videoProbe.ProbeUnavailable);
  });

  it("maps an ffprobe that will not start to ProbeUnavailable", async () => {
    vi.spyOn(videoTools, "runTool").mockRejectedValueOnce(
      Object.assign(new Error("spawn ffprobe ENOENT"), { code: "ENOENT" }),
    );

    await expect(videoProbe.probeVideo("/nowhere/lecture.mp4", "mov,mp4,m4a,3gp,3g2,mj2")).rejects
      .toBeInstanceOf(videoProbe.ProbeUnavailable);
  });

  /** The bytes stay, which is the whole point. */
  it("keeps the upload and every byte of it, and says to try again", async () => {
    const { asset, upload, storageKey, bytes } = await completedUpload();
    vi.spyOn(videoProbe, "probeVideo").mockRejectedValueOnce(
      new videoProbe.ProbeUnavailable("busy"),
    );

    const res = await request(app)
      .post(videoRoute("/start"))
      .set("Cookie", cookies)
      .send({ fileName: "lecture.mp4", sizeBytes: bytes, lastModifiedMs: 1 });

    expect(res.status).toBe(503);
    expect(errorOf(res).code).toBe("VIDEO_CHECK_FAILED");

    // Row, asset and file all still there, and still complete.
    const kept = await prisma.videoUpload.findUniqueOrThrow({ where: { id: upload.id } });
    expect(Number(kept.receivedBytes)).toBe(bytes);
    expect(await prisma.asset.findUnique({ where: { id: asset.id } })).not.toBeNull();
    expect(await videoStorage.partialSize(storageKey)).toBe(bytes);
  });

  /** A second attempt then works, with nothing re-sent. */
  it("lets the owner finish the same upload once the server can check it", async () => {
    const { asset, bytes } = await completedUpload();
    vi.spyOn(videoProbe, "probeVideo")
      .mockRejectedValueOnce(new videoProbe.ProbeUnavailable("busy"))
      .mockResolvedValueOnce(facts);

    const body = { fileName: "lecture.mp4", sizeBytes: bytes, lastModifiedMs: 1 };
    const first = await request(app).post(videoRoute("/start")).set("Cookie", cookies).send(body);
    expect(first.status).toBe(503);

    const second = await request(app).post(videoRoute("/start")).set("Cookie", cookies).send(body);
    expect(second.status).toBe(201);
    expect((second.body as { complete: boolean }).complete).toBe(true);

    const job = await prisma.videoJob.findUniqueOrThrow({ where: { assetId: asset.id } });
    expect(job.status).toBe(VideoJobStatus.QUEUED);
  });

  /** A file that really is not a video is still thrown away. */
  it("still deletes an upload whose bytes are not a video at all", async () => {
    const { asset, upload, storageKey, bytes } = await completedUpload();
    vi.spyOn(videoProbe, "probeVideo").mockRejectedValueOnce(new videoProbe.NotAVideo());

    const res = await request(app)
      .post(videoRoute("/start"))
      .set("Cookie", cookies)
      .send({ fileName: "lecture.mp4", sizeBytes: bytes, lastModifiedMs: 1 });

    expect(res.status).toBe(415);
    expect(errorOf(res).code).toBe("NOT_A_VIDEO");

    expect(await prisma.videoUpload.findUnique({ where: { id: upload.id } })).toBeNull();
    expect(await prisma.asset.findUnique({ where: { id: asset.id } })).toBeNull();
    expect(await videoStorage.partialSize(storageKey)).toBeNull();
  });
});

/* -- 3 and 5: the cases that need a real encode ---------------------------- */

/** Builds a tiny real video with ffmpeg and returns its path. */
async function clip(name: string, seconds = 2): Promise<string> {
  const path = join(fixtures, name);
  const run = await runTool(
    env.FFMPEG_PATH,
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `testsrc=size=320x240:rate=25:duration=${String(seconds)}`,
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=440:duration=${String(seconds)}`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "ultrafast",
      "-c:a",
      "aac",
      "-shortest",
      path,
    ],
    { timeoutMs: 120_000 },
  );
  if (run.code !== 0) throw new Error(`could not build a fixture: ${run.stderr.slice(-500)}`);
  return path;
}

/** Uploads a file through the real routes, chunk by chunk. */
async function uploadThrough(path: string): Promise<void> {
  const bytes = await readFile(path);

  const started = await request(app)
    .post(videoRoute("/start"))
    .set("Cookie", cookies)
    .send({ fileName: "lesson.mp4", sizeBytes: bytes.length, lastModifiedMs: 1 });
  expect(started.status).toBe(201);

  const size = (started.body as { chunkBytes: number }).chunkBytes;
  for (let offset = 0; offset < bytes.length; offset += size) {
    const res = await request(app)
      .post(videoRoute("/chunk"))
      .set("Cookie", cookies)
      .set("Content-Type", "application/octet-stream")
      .set("X-Chunk-Offset", String(offset))
      .send(bytes.subarray(offset, Math.min(offset + size, bytes.length)));
    expect(res.status).toBe(200);
  }
}

/** Waits for the worker to have a job actually running. */
async function waitForRunning(): Promise<void> {
  const until = Date.now() + 60_000;
  for (;;) {
    const running = await prisma.videoJob.count({ where: { status: VideoJobStatus.RUNNING } });
    if (running > 0) return;
    if (Date.now() > until) throw new Error("no job ever started running");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * Stopping the server used to leave ffmpeg running.
 *
 * `stopVideoWorker` set a flag and returned, so the process exited with a
 * child of its own still encoding — holding its working directory and every
 * core it had. The next server found that job without a heartbeat, queued it,
 * and started a *second* ffmpeg on the same video beside the first.
 */
describe.runIf(haveTools)("stopping the server during an encode", () => {
  it("waits for ffmpeg, and leaves the job queued without spending an attempt", async () => {
    await uploadThrough(await clip("shutdown.mp4", 3));

    startVideoWorker();
    await waitForRunning();

    const during = await prisma.videoJob.findFirstOrThrow();
    expect(during.attempts).toBe(1);

    await stopVideoWorker();

    /*
     * Back in the queue, at once, with the attempt returned.
     *
     * Not left RUNNING for the staleness check to find two minutes later, and
     * not failed: three deploys during a long encode would otherwise retire a
     * video that ffmpeg had never once been allowed to finish.
     */
    const after = await prisma.videoJob.findFirstOrThrow();
    expect(after.status).toBe(VideoJobStatus.QUEUED);
    expect(after.attempts).toBe(0);
    expect(after.claimedBy).toBeNull();

    /*
     * And it waited. The working directory is removed in the worker's
     * `finally`, after ffmpeg has exited — so an empty folder here means the
     * encode was over before `stopVideoWorker` resolved, which is the thing
     * that cannot be asserted about a process this test cannot see.
     */
    expect(await readdir(join(env.STORAGE_DIR, WORK_DIR))).toEqual([]);
  });

  /** Nothing was published, so the retry starts from clean. */
  it("publishes nothing for the encode it stopped", async () => {
    await uploadThrough(await clip("shutdown-clean.mp4", 3));

    startVideoWorker();
    await waitForRunning();
    await stopVideoWorker();

    expect(await readdir(join(env.STORAGE_DIR, "videos")).catch(() => [])).toEqual([]);
    const asset = await prisma.asset.findFirstOrThrow();
    expect(asset.status).toBe(AssetStatus.PROCESSING);
  });
});

/**
 * A folder nothing points at is a folder nothing will ever delete.
 *
 * `publish` renames the finished directory into place and `publishAsset`
 * writes the rows that name it. If the second fails, the only record of where
 * those few gigabytes are is a local variable — no sweep, no size count and no
 * later delete will ever find them again.
 */
describe.runIf(haveTools)("a video published to the disk whose rows cannot be written", () => {
  it("has its folder removed rather than left unreachable", async () => {
    await uploadThrough(await clip("orphan.mp4"));

    // Fails the transaction in publishAsset, after publish() has moved the
    // finished directory into place.
    const real = prisma.$transaction.bind(prisma);
    let failed = false;
    vi.spyOn(prisma, "$transaction").mockImplementation(((...args: unknown[]) => {
      if (!failed && typeof args[0] === "function") {
        failed = true;
        return Promise.reject(new Error("the database went away mid-publish"));
      }
      return (real as (...a: unknown[]) => unknown)(...args);
    }) as typeof prisma.$transaction);

    vi.spyOn(console, "error").mockImplementation(() => undefined);

    startVideoWorker();

    // The job is retried, so wait for the publish to have been attempted.
    const until = Date.now() + 120_000;
    while (!failed && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await stopVideoWorker();
    vi.restoreAllMocks();

    expect(failed).toBe(true);

    /*
     * Nothing under videos/ that no row names.
     *
     * Every published prefix is a row's storageKey; a directory here that is
     * not one is a few gigabytes that can never be found again.
     */
    const published = await readdir(join(env.STORAGE_DIR, "videos")).catch(() => []);
    const known = new Set(
      (await prisma.asset.findMany({ select: { storageKey: true } })).map((asset) =>
        asset.storageKey.replace("videos/", ""),
      ),
    );
    expect(published.filter((name) => !known.has(name))).toEqual([]);
  });
});

/* -- 7. a job that finished but could not say so --------------------------- */

/**
 * `finishJob` is the last line, and it used to be able to undo everything.
 *
 * The encode is over, the folder is published, the rows are written and the
 * lesson plays. All that is left is one UPDATE setting the job to DONE — and
 * a dropped pool connection at that moment fell through to the ordinary
 * failure path: `failJob` queued the finished job to be encoded again, from
 * an original that had already been deleted, and on the third attempt marked
 * a perfectly playable video FAILED. One timed-out statement turned a ready
 * lesson into a broken one.
 */
describe.runIf(haveTools)("a video that is published but cannot be marked done", () => {
  it("is not queued again, not failed, and still plays", async () => {
    await uploadThrough(await clip("finish-fails.mp4"));

    // Both attempts — the call and the one retry — refused.
    const finish = vi
      .spyOn(queue, "finishJob")
      .mockRejectedValueOnce(new Error("the pool went away"))
      .mockRejectedValueOnce(new Error("the pool went away again"));
    const fail = vi.spyOn(queue, "failJob");
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    startVideoWorker();
    await waitFor(
      "the video to be published",
      async () => (await prisma.asset.findFirstOrThrow()).status === AssetStatus.READY,
      180_000,
    );
    await stopVideoWorker();

    expect(finish).toHaveBeenCalledTimes(2);

    /*
     * The one assertion that says it all: the failure path was never entered.
     *
     * `failJob` is what queues a job again and what marks it FAILED, so a
     * `finishJob` that cannot be written must never reach it.
     */
    expect(fail).not.toHaveBeenCalled();

    const job = await prisma.videoJob.findFirstOrThrow();
    expect(job.status).not.toBe(VideoJobStatus.QUEUED);
    expect(job.status).not.toBe(VideoJobStatus.FAILED);

    // And the video the student watches is untouched.
    const asset = await prisma.asset.findFirstOrThrow();
    expect(asset.status).toBe(AssetStatus.READY);
    expect(asset.variants.length).toBeGreaterThan(0);
    const lesson = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonId } });
    expect(lesson.videoAssetId).toBe(asset.id);
  });

  /**
   * And the sweep that finds it later agrees.
   *
   * The row is left RUNNING with a heartbeat that has stopped, which is
   * exactly what an abandoned job looks like. Without this, the next restart
   * would re-encode a video whose original is gone — or, finding it out of
   * attempts, mark it FAILED, which is the same damage arriving an hour late.
   */
  it("is settled by the sweep rather than queued or failed", async () => {
    const { asset, job } = await jobFor({ attempts: 1 });
    await prisma.asset.update({ where: { id: asset.id }, data: { status: AssetStatus.READY } });
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    // Nothing was requeued.
    expect(await requeueAbandoned()).toBe(0);

    const after = await prisma.videoJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.status).toBe(VideoJobStatus.DONE);
    expect(after.progress).toBe(100);
    expect(after.claimedBy).toBeNull();
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } })).status).toBe(
      AssetStatus.READY,
    );
  });

  /** Out of attempts makes no difference: a published video is not a failure. */
  it("is not given up on even with every attempt spent", async () => {
    const { asset, job } = await jobFor({ attempts: MAX_ATTEMPTS });
    await prisma.asset.update({ where: { id: asset.id }, data: { status: AssetStatus.READY } });
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    await requeueAbandoned();

    const after = await prisma.videoJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.status).toBe(VideoJobStatus.DONE);
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } })).status).toBe(
      AssetStatus.READY,
    );
  });

  /** An asset that is not READY is still an abandoned job, as before. */
  it("still queues an interrupted job whose video was never published", async () => {
    const { asset, job } = await jobFor({ attempts: 1 });
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    expect(await requeueAbandoned()).toBe(1);

    expect((await prisma.videoJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe(
      VideoJobStatus.QUEUED,
    );
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } })).status).toBe(
      AssetStatus.PROCESSING,
    );
  });
});

/* -- 8. a shutdown that lands on a job just claimed ------------------------ */

/**
 * The gap between claiming a job and having a handle on it.
 *
 * `stopVideoWorker` aborts whatever `inFlight` names and waits for it. While
 * that was registered further down — after the asset lookup, after the
 * heartbeat was set up — a shutdown arriving in between found `inFlight`
 * null, concluded there was nothing running, and returned. `runOne` then
 * carried on into `transcode` and started ffmpeg, in a process already
 * shutting down: the orphaned encode the whole shutdown path exists to
 * prevent, and the next server would find the job stale and start a second
 * ffmpeg on the same video beside it.
 */
describe.runIf(haveTools)("a shutdown that arrives while a job is being claimed", () => {
  it("does not start ffmpeg, and hands the job back with its attempt", async () => {
    await jobFor({ status: VideoJobStatus.QUEUED, attempts: 1, heartbeatAt: null });

    // ffmpeg must not be reached at all. If it is, this makes it loud.
    const encode = vi
      .spyOn(transcoder, "transcode")
      .mockRejectedValue(new Error("ffmpeg was started during a shutdown"));

    /*
     * The shutdown lands while the claim is in flight: the row is already
     * RUNNING and this process owns it, and `inFlight` is still null.
     */
    const realClaim = queue.claimNextJob;
    vi.spyOn(queue, "claimNextJob").mockImplementationOnce(async () => {
      const claimed = await realClaim();
      await stopVideoWorker();
      return claimed;
    });

    startVideoWorker();

    /*
     * Queued *and* unclaimed. The row starts queued, so status alone would be
     * satisfied by the state before the claim and prove nothing.
     */
    await waitFor("the job to be handed back", async () => {
      const job = await prisma.videoJob.findFirst();
      return job?.status === VideoJobStatus.QUEUED && job.claimedBy === null;
    });
    await stopVideoWorker();

    expect(encode).not.toHaveBeenCalled();

    /*
     * Back in the queue with the attempt returned, exactly as an interrupted
     * encode is: a job a deploy took away has not been tried.
     */
    const after = await prisma.videoJob.findFirstOrThrow();
    expect(after.status).toBe(VideoJobStatus.QUEUED);
    expect(after.attempts).toBe(1);
    expect(after.claimedBy).toBeNull();
    expect(after.heartbeatAt).toBeNull();

    // And nothing was left half-written.
    expect(await readdir(join(env.STORAGE_DIR, WORK_DIR)).catch(() => [])).toEqual([]);
  });

  /** A signal already aborted stops `transcode` before it spawns anything. */
  it("refuses to encode for a signal that has already been aborted", async () => {
    const stopper = new AbortController();
    stopper.abort();
    const spawn = vi.spyOn(videoTools, "runTool");

    await expect(
      transcoder.transcode({
        sourcePath: join(fixtures, "never-read.mp4"),
        demuxer: "mov,mp4,m4a,3gp,3g2,mj2",
        workDir: fixtures,
        signal: stopper.signal,
        onProgress: () => undefined,
      }),
    ).rejects.toBeInstanceOf(transcoder.TranscodeFailed);

    expect(spawn).not.toHaveBeenCalled();
  });
});

/* -- 9. two page loads finishing one upload -------------------------------- */

/**
 * Both tabs are right, and only one job may exist.
 *
 * The browser calls `start` on every page load while an upload is unfinished,
 * so a reload during the recovery case — the file complete, the job never
 * created — can put two of these in flight at once. With the job created
 * first the second tripped the unique constraint on `assetId`, and the owner
 * was shown a 500 for an upload that had in fact just succeeded.
 */
describe("two page loads finishing the same completed upload", () => {
  it("both get a sensible answer, and one job exists", async () => {
    const { asset, bytes } = await completedUpload();
    vi.spyOn(videoProbe, "probeVideo").mockResolvedValue(facts);

    const send = () =>
      request(app)
        .post(videoRoute("/start"))
        .set("Cookie", cookies)
        .send({ fileName: "lecture.mp4", sizeBytes: bytes, lastModifiedMs: 1 });

    const [first, second] = await Promise.all([send(), send()]);

    // Neither is told their upload went wrong, because neither did.
    for (const res of [first, second]) {
      expect(res.status).toBe(201);
      const body = res.body as { complete: boolean; receivedBytes: number };
      expect(body.complete).toBe(true);
      expect(body.receivedBytes).toBe(bytes);
    }

    // Exactly one job, and one is all the asset can have.
    expect(await prisma.videoJob.count()).toBe(1);
    const job = await prisma.videoJob.findUniqueOrThrow({ where: { assetId: asset.id } });
    expect(job.status).toBe(VideoJobStatus.QUEUED);
    expect(job.attempts).toBe(0);

    // And the upload row is gone exactly once.
    expect(await prisma.videoUpload.count()).toBe(0);
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } })).status).toBe(
      AssetStatus.PROCESSING,
    );
  });

  /** A third load afterwards finds nothing to finish, and says so plainly. */
  it("starts a fresh upload once the first has been handed to the worker", async () => {
    const { bytes } = await completedUpload();
    vi.spyOn(videoProbe, "probeVideo").mockResolvedValue(facts);

    const body = { fileName: "lecture.mp4", sizeBytes: bytes, lastModifiedMs: 1 };
    await request(app).post(videoRoute("/start")).set("Cookie", cookies).send(body);

    // The upload row has gone, so this is a new upload of the same file.
    const again = await request(app).post(videoRoute("/start")).set("Cookie", cookies).send(body);
    expect(again.status).toBe(201);
    expect((again.body as { receivedBytes: number }).receivedBytes).toBe(0);
    expect((again.body as { complete: boolean }).complete).toBe(false);
  });
});
