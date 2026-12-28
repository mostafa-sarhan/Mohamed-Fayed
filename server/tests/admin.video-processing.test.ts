/**
 * Encoding a video, and everything the queue has to survive.
 *
 * These are the only tests that need ffmpeg. They make their own fixtures
 * with it — a two-second clip of colour bars, a silent one, a portrait one —
 * so no video file is committed to the repository and no test depends on a
 * sample somebody has to remember to keep.
 *
 * Without ffmpeg they skip, loudly, with a line saying how to get it. Quietly
 * passing a suite that did not run the thing it is named after is worse than
 * failing: it is a green tick that means nothing.
 */
import { createDecipheriv, randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AssetStatus, VideoJobStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { openVideoKey, VIDEO_SEAL_VERSION } from "../src/lib/video-key.js";
import { prepareStorage } from "../src/lib/storage/storage.js";
import { videoStorage } from "../src/lib/video/video-storage.js";
import { checkVideoTools, runTool } from "../src/lib/video/video-tools.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import { claimNextJob, HEARTBEAT_STALE_MS, requeueAbandoned } from "../src/modules/video/queue.js";
import { RENDITIONS, transcode, weightsFor } from "../src/modules/video/transcode.js";
import {
  adminCookies,
  clearFakeMailer,
  createCourse,
  createLesson,
  createModule,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
} from "./setup/helpers.js";

/*
 * Looked for at module load, not in `beforeAll`.
 *
 * `describe.runIf` is read while the file is being collected, which happens
 * before any hook runs — so a flag set in `beforeAll` is still false when it
 * is read, and every test runs anyway. A top-level await costs one `ffmpeg
 * -version` per test file and gets the answer in time.
 */
const tools = await checkVideoTools();
const haveTools = tools.available;

let owner: OwnerAccount;
let cookies: string;
let lessonId: string;
let fixtures: string;

beforeAll(async () => {
  if (!haveTools) return;
  fixtures = await mkdtemp(join(tmpdir(), "course-video-fixtures-"));
});

afterAll(async () => {
  if (fixtures !== undefined) await rm(fixtures, { recursive: true, force: true });
});

beforeEach(async () => {
  if (!haveTools) return;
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
  if (!haveTools) return;
  await settleEmail();
  clearFakeMailer();
});

/*
 * The skip says so out loud, as a test.
 *
 * A `console.warn` at module scope is swallowed by the runner, and a file
 * reported as "24 skipped" with no reason is a green run that proves
 * nothing — the reader has to already know why to notice. A test that runs
 * only when the tools are missing puts the reason in the results, where it
 * cannot be missed.
 */
describe("video processing", () => {
  it.runIf(!haveTools)(
    `SKIPPED: ${tools.missing.join(" and ")} not found — install ffmpeg (macOS: brew install ffmpeg) or set FFMPEG_PATH and FFPROBE_PATH`,
    () => {
      console.warn(
        [
          "",
          `  ⚠  The video processing tests did not run: ${tools.missing.join(" and ")} not found.`,
          "     They are the only tests that need ffmpeg, and the only ones that",
          "     prove a video really is encrypted on disk.",
          "",
          "       macOS:  brew install ffmpeg",
          "       Debian: apt-get install ffmpeg",
          "",
          "     Or point FFMPEG_PATH and FFPROBE_PATH at them.",
          "",
        ].join("\n"),
      );
      expect(haveTools).toBe(false);
    },
  );
});

/* -- fixtures, made here rather than committed ----------------------------- */

type ClipOptions = {
  name: string;
  seconds?: number;
  size?: string;
  audio?: boolean;
  /** 90 for a phone held sideways. */
  rotate?: number;
  /** Variable frame rate, as a screen recording has. */
  vfr?: boolean;
  /**
   * How many sound tracks. Two is a real recording, not a curiosity: OBS
   * writes the microphone and the desktop as separate tracks, and so does a
   * camera with an external mic plugged in.
   */
  audioTracks?: number;
  /** `30000/1001`, the frame rate a camera actually writes. */
  rate?: string;
};

/** Builds a tiny real video with ffmpeg and returns its path. */
async function clip(options: ClipOptions): Promise<string> {
  const {
    name,
    seconds = 2,
    size = "320x240",
    audio = true,
    rotate = 0,
    vfr = false,
    audioTracks = 1,
    rate,
  } = options;
  const path = join(fixtures, name);

  const tracks = audio ? audioTracks : 0;

  const args = [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `testsrc=size=${size}:rate=${rate ?? (vfr ? "15" : "25")}:duration=${String(seconds)}`,
  ];

  for (let track = 0; track < tracks; track += 1) {
    const frequency = 440 + track * 220;
    args.push("-f", "lavfi", "-i", `sine=frequency=${String(frequency)}:duration=${String(seconds)}`);
  }

  // Mapped explicitly once there is more than one: ffmpeg's default picks a
  // single best audio stream, which would quietly drop the second track and
  // leave the fixture unable to prove anything.
  if (tracks > 1) {
    args.push("-map", "0:v:0");
    for (let track = 0; track < tracks; track += 1) args.push("-map", `${String(track + 1)}:a:0`);
  }

  args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast");
  if (tracks > 0) args.push("-c:a", "aac", "-shortest");
  args.push(path);

  const run = await runTool(env.FFMPEG_PATH, args, { timeoutMs: 120_000 });
  if (run.code !== 0) throw new Error(`could not build a fixture: ${run.stderr.slice(-500)}`);

  if (rotate !== 0) {
    /*
     * Rotation needs a second pass, and it took a while to find out why.
     *
     * `-metadata:s:v rotate=90` is the old spelling and modern ffmpeg
     * accepts it in silence and writes nothing: the fixture came out with no
     * rotation at all, so the test that checks rotation is applied was
     * really checking that an unrotated clip stays unrotated — it failed,
     * and the code it was blaming was correct.
     *
     * `-display_rotation` is the current spelling, and it is an *input*
     * option: it has to go before `-i`, which is why this cannot be folded
     * into the command above, whose input is a filter graph. So: make the
     * clip, then remux it with the rotation applied to the input.
     */
    const turned = `${path}.turned.mp4`;
    const turn = await runTool(
      env.FFMPEG_PATH,
      ["-y", "-nostdin", "-loglevel", "error", "-display_rotation", String(rotate), "-i", path,
        "-c", "copy", turned],
      { timeoutMs: 120_000 },
    );
    if (turn.code !== 0) {
      throw new Error(`could not rotate a fixture: ${turn.stderr.slice(-500)}`);
    }
    await rename(turned, path);
  }

  return path;
}

/** Uploads a file through the real routes, chunk by chunk. */
async function uploadThrough(path: string, as = "lesson.mp4"): Promise<void> {
  const bytes = await readFile(path);

  const started = await request(app)
    .post(`/api/admin/course/lessons/${lessonId}/video/start`)
    .set("Cookie", cookies)
    .send({ fileName: as, sizeBytes: bytes.length, lastModifiedMs: 1 });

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

/** Runs the queue's one job to completion, in this process. */
async function runTheQueue(): Promise<void> {
  const { startVideoWorker, stopVideoWorker } = await import("../src/modules/video/worker.js");
  startVideoWorker();

  // The encodes here are two-second clips at ultrafast; a minute is a
  // ceiling on something stuck, not a wait.
  const until = Date.now() + 120_000;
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

const route = (suffix = "") => `/api/admin/course/lessons/${lessonId}/video${suffix}`;

/* -- the whole way through ------------------------------------------------- */

describe.runIf(haveTools)("a video, end to end", () => {
  it("uploads, encodes and becomes ready with its own facts", async () => {
    await uploadThrough(await clip({ name: "bars.mp4" }));
    await runTheQueue();

    const lesson = await prisma.lesson.findUniqueOrThrow({
      where: { id: lessonId },
      include: { videoAsset: true },
    });

    expect(lesson.videoAsset?.status).toBe(AssetStatus.READY);
    expect(lesson.videoAsset?.durationSec).toBe(2);
    expect(lesson.videoAsset?.width).toBe(320);
    expect(lesson.durationSec).toBe(2);
    // 320x240 is below every rung, so one rendition at its own size rather
    // than three upscaled ones.
    expect(lesson.videoAsset?.variants).toHaveLength(1);
  });

  /**
   * The segments really are encrypted.
   *
   * The single most important assertion in this file: a `.ts` segment lifted
   * off the disk must be unplayable. Everything else about the key — where
   * it is stored, who it is handed to — is worthless if the bytes it is
   * supposed to protect are in the clear.
   */
  it("writes segments that are encrypted on disk", async () => {
    await uploadThrough(await clip({ name: "secret.mp4" }));
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    const dir = join(env.STORAGE_DIR, asset.storageKey);

    const rendition = (await readdir(dir, { withFileTypes: true })).find((entry) =>
      entry.isDirectory(),
    );
    expect(rendition).toBeDefined();

    const segments = (await readdir(join(dir, rendition!.name))).filter((name) =>
      name.endsWith(".ts"),
    );
    expect(segments.length).toBeGreaterThan(0);

    const bytes = await readFile(join(dir, rendition!.name, segments[0]!));

    /*
     * An MPEG-TS packet starts with 0x47 and they repeat every 188 bytes.
     * A plain segment matches that at every one of those offsets; an
     * encrypted one has no reason to match at any.
     */
    let aligned = 0;
    for (let at = 0; at + 188 < bytes.length && at < 188 * 20; at += 188) {
      if (bytes[at] === 0x47) aligned += 1;
    }
    expect(aligned).toBeLessThan(3);

    // And ffprobe cannot read it as a video either.
    const probe = await runTool(env.FFPROBE_PATH, [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_streams",
      join(dir, rendition!.name, segments[0]!),
    ]);
    expect(probe.stdout.includes('"codec_type"')).toBe(false);
  });

  /**
   * No plain key is left anywhere.
   *
   * It exists as a file for the length of one encode and nowhere else. A key
   * still on disk afterwards would mean every segment beside it is readable
   * by anyone who can list the directory.
   */
  it("leaves no plain key on disk, and none in the published folder", async () => {
    await uploadThrough(await clip({ name: "keys.mp4" }));
    await runTheQueue();

    const keyDir = join(env.STORAGE_DIR, "video-keys");
    const left = await readdir(keyDir).catch(() => []);
    expect(left).toEqual([]);

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    const published = await readdir(join(env.STORAGE_DIR, asset.storageKey), {
      recursive: true,
    });
    expect(published.filter((name) => String(name).endsWith(".key"))).toEqual([]);
    expect(published.filter((name) => String(name).includes("key_info"))).toEqual([]);

    /* The key is in the database, sealed — not in the clear, and sealed
       with VIDEO_ENC_KEY rather than with the owner's TOTP key, which is
       what the `vk1` marker says. See lib/video-key.ts. */
    expect(asset.videoKeySealed).not.toBeNull();
    expect(asset.videoKeySealed?.startsWith(`${VIDEO_SEAL_VERSION}.`)).toBe(true);
    expect(Buffer.from(openVideoKey(asset.videoKeySealed!), "base64")).toHaveLength(16);
  });

  it("serves the playlist, the segments and the key to the owner", async () => {
    await uploadThrough(await clip({ name: "play.mp4" }));
    await runTheQueue();

    const master = await request(app).get(route("/media/master.m3u8")).set("Cookie", cookies);
    expect(master.status).toBe(200);
    expect(master.headers["content-type"]).toContain("mpegurl");
    expect(master.text).toContain("#EXTM3U");

    const rendition = /^(\S+\/index\.m3u8)$/mu.exec(master.text)?.[1];
    expect(rendition).toBeDefined();

    const inner = await request(app)
      .get(route(`/media/${rendition!}`))
      .set("Cookie", cookies);
    expect(inner.status).toBe(200);
    // The playlist points at this server for the key, not at a file path.
    expect(inner.text).toContain("#EXT-X-KEY:METHOD=AES-128");

    const key = await request(app).get(route("/key")).set("Cookie", cookies);
    expect(key.status).toBe(200);
    expect(key.body).toHaveLength(16);
    // Never cached: it is the whole secret.
    expect(key.headers["cache-control"]).toContain("no-store");
  });

  /**
   * The key URI in the playlist resolves to the route that serves the key.
   *
   * The one the browser walk caught: written as the bare word `key`, the
   * player resolved it against the rendition playlist's own directory and
   * asked for `.../media/720p/key`, got a 404, and sat at readyState 0 with
   * no error for ever. Nothing on the server side was wrong — the segments
   * were there, the key route worked, the guard worked — so no server test
   * could have found it. This one can: it reads the URI out of the playlist
   * and fetches it the way a player would.
   */
  it("writes a key URI that fetches the key from where the playlist is", async () => {
    await uploadThrough(await clip({ name: "keyuri.mp4" }));
    await runTheQueue();

    const master = await request(app).get(route("/media/master.m3u8")).set("Cookie", cookies);
    const renditionPath = /^(\S+\/index\.m3u8)$/mu.exec(master.text)?.[1];
    expect(renditionPath).toBeDefined();

    const rendition = await request(app)
      .get(route(`/media/${renditionPath!}`))
      .set("Cookie", cookies);

    const uri = /URI="([^"]+)"/u.exec(rendition.text)?.[1];
    expect(uri).toBeDefined();

    // Resolve it the way a player does: against the playlist's own address.
    const playlistUrl = new URL(`http://x${route(`/media/${renditionPath!}`)}`);
    const resolved = new URL(uri!, playlistUrl);

    const key = await request(app).get(resolved.pathname).set("Cookie", cookies);
    expect(`${uri!} -> ${resolved.pathname} -> ${String(key.status)}`).toBe(
      `${uri!} -> ${route("/key")} -> 200`,
    );
    expect(key.body).toHaveLength(16);
  });

  it("saves a poster and serves it", async () => {
    await uploadThrough(await clip({ name: "poster.mp4" }));
    await runTheQueue();

    const res = await request(app).get(route("/poster")).set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("image/jpeg");
    expect((res.body as Buffer).length).toBeGreaterThan(500);
  });

  it("deletes the original once it has been encoded", async () => {
    await uploadThrough(await clip({ name: "original.mp4" }));
    await runTheQueue();

    const partials = await readdir(join(env.STORAGE_DIR, "video-partials")).catch(() => []);
    expect(partials).toEqual([]);
  });
});

/* -- the awkward sources --------------------------------------------------- */

describe.runIf(haveTools)("sources that are not a plain landscape clip", () => {
  it("encodes one with no audio track at all", async () => {
    await uploadThrough(await clip({ name: "silent.mp4", audio: false }));
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    expect(asset.status).toBe(AssetStatus.READY);
    expect(asset.durationSec).toBe(2);
  });

  /**
   * A phone held sideways.
   *
   * The frames are landscape and the file says "turn this 90°". HLS segments
   * carry no such metadata, so the rotation has to be baked in — otherwise
   * every student watches a sideways lecture.
   */
  it("applies a phone's rotation rather than passing it along", async () => {
    await uploadThrough(await clip({ name: "sideways.mp4", size: "640x360", rotate: 90 }));
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    // 640x360 rotated is 360 wide and 640 tall: taller than it is wide.
    expect(asset.height!).toBeGreaterThan(asset.width!);
  });

  it("never offers a rendition larger than the source", async () => {
    await uploadThrough(await clip({ name: "small.mp4", size: "640x480" }));
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    // 480p fits in 480; 720p and 1080p do not.
    expect(asset.variants).toEqual(["480p"]);
  });

  it("produces renditions whose segments line up across qualities", async () => {
    await uploadThrough(await clip({ name: "ladder.mp4", size: "1280x720", seconds: 14 }));
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    expect(asset.variants.length).toBeGreaterThan(1);

    const counts = await Promise.all(
      asset.variants.map(async (name) => {
        const files = await readdir(join(env.STORAGE_DIR, asset.storageKey, name));
        return files.filter((file) => file.endsWith(".ts")).length;
      }),
    );

    // Aligned keyframes mean the same number of segments in each rendition:
    // a player can switch between them at any boundary.
    expect(new Set(counts).size).toBe(1);
  });
});

/* -- what one encoding pass got wrong, kept wrong-proof ------------------- */

/**
 * Reads a published segment back as a video.
 *
 * Everything the owner is promised about a rendition — that it has sound,
 * that it is the size it says, that its pictures are its own and not the
 * next rung's — is a fact about the bytes on disk, and those bytes are
 * encrypted. Asserting on the playlist instead would pass just as happily
 * with three identical renditions in it, which is exactly the bug these
 * tests exist for.
 *
 * So: the key out of the database, the IV out of the rendition playlist
 * (where it is public by design), AES-128-CBC, and ffprobe on the result.
 */
async function probeRendition(
  storageKey: string,
  sealed: string,
  rendition: string,
): Promise<{ codec_type?: string; width?: number; height?: number; channels?: number }[]> {
  const dir = join(env.STORAGE_DIR, storageKey, rendition);
  const playlist = await readFile(join(dir, "index.m3u8"), "utf8");

  const iv = /IV=0x([0-9a-fA-F]{32})/.exec(playlist)?.[1];
  if (iv === undefined) throw new Error(`no IV in the ${rendition} playlist`);

  const segments = (await readdir(dir)).filter((name) => name.endsWith(".ts")).sort();
  expect(segments.length).toBeGreaterThan(0);

  const key = Buffer.from(openVideoKey(sealed), "base64");
  const decipher = createDecipheriv("aes-128-cbc", key, Buffer.from(iv, "hex"));
  const plain = Buffer.concat([
    decipher.update(await readFile(join(dir, segments[0]!))),
    decipher.final(),
  ]);

  const out = join(fixtures, `decrypted-${rendition}-${randomBytes(4).toString("hex")}.ts`);
  await writeFile(out, plain);

  const probe = await runTool(env.FFPROBE_PATH, [
    "-v", "error", "-print_format", "json", "-show_streams", out,
  ]);
  if (probe.code !== 0) throw new Error(`ffprobe refused ${rendition}: ${probe.stderr.slice(-400)}`);

  return (JSON.parse(probe.stdout) as { streams?: Record<string, never>[] }).streams ?? [];
}

/** How many bytes each rendition's segments add up to. */
async function bytesPerRendition(storageKey: string, names: string[]): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  for (const name of names) {
    const dir = join(env.STORAGE_DIR, storageKey, name);
    const files = (await readdir(dir)).filter((file) => file.endsWith(".ts"));
    let total = 0;
    for (const file of files) total += (await readFile(join(dir, file))).length;
    sizes.set(name, total);
  }
  return sizes;
}

describe.runIf(haveTools)("every rendition is its own rendition", () => {
  /**
   * The sound is in all of them, once.
   *
   * A ladder whose 480p rung is silent is a lesson that goes quiet the
   * moment a student's train enters a tunnel, and nothing about the
   * playlists would show it: `#EXT-X-STREAM-INF` says what the encoder was
   * asked for, not what it produced.
   */
  it("gives every rendition one sound track and one picture", async () => {
    await uploadThrough(await clip({ name: "sound.mp4", size: "1280x720", seconds: 4 }));
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    expect(asset.variants.length).toBeGreaterThan(1);

    for (const rendition of asset.variants) {
      const streams = await probeRendition(asset.storageKey, asset.videoKeySealed!, rendition);
      expect(streams.filter((s) => s.codec_type === "audio"), `audio in ${rendition}`).toHaveLength(1);
      expect(streams.filter((s) => s.codec_type === "video"), `video in ${rendition}`).toHaveLength(1);
      expect(streams.find((s) => s.codec_type === "audio")?.channels).toBe(2);
    }
  });

  /**
   * Each rung is really a different rung.
   *
   * The failure this guards against is specific and silent: write
   * `-maxrate` once per rendition on a single ffmpeg command and the last
   * one wins for all three, so 1080p is encoded at the 480p ceiling while
   * the master playlist goes on advertising 6000k. Every file is present,
   * every playlist parses, every test that counts segments passes, and the
   * owner's 1080p is a quarter of the bitrate it should be.
   *
   * Sizes are the only honest check. `testsrc` has enough motion to press
   * each rendition against its own ceiling, so with the ceilings separate
   * the three sizes separate too, and with them collapsed they do not.
   */
  it("keeps each rendition inside its own ceiling, not the smallest one's", async () => {
    await uploadThrough(await clip({ name: "ceiling.mp4", size: "1920x1080", seconds: 8 }));
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    expect(asset.variants).toEqual(["1080p", "720p", "480p"]);

    const sizes = await bytesPerRendition(asset.storageKey, asset.variants);
    const at = (name: string) => sizes.get(name)!;

    expect(at("1080p")).toBeGreaterThan(at("720p") * 1.3);
    expect(at("720p")).toBeGreaterThan(at("480p") * 1.3);

    // And the sizes match what the pictures claim to be.
    const streams = await probeRendition(asset.storageKey, asset.videoKeySealed!, "1080p");
    expect(streams.find((s) => s.codec_type === "video")?.height).toBe(1080);
  });

  /**
   * A recording with the microphone and the desktop on separate tracks.
   *
   * Mapping every audio stream into every rendition is the obvious thing to
   * write and it does not fail quietly: ffmpeg cannot match six audio
   * streams to three named variants and refuses the whole encode, so the
   * lesson fails, is retried twice more, and is given up on — for having
   * been recorded with two microphones.
   */
  it("encodes a recording that has two sound tracks", async () => {
    await uploadThrough(await clip({ name: "twomics.mp4", size: "640x480", audioTracks: 2 }));
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    expect(asset.status).toBe(AssetStatus.READY);

    // One track in the output, whatever the source had: a player offered two
    // would have to guess, and HLS gives it no way to let the student pick.
    const streams = await probeRendition(asset.storageKey, asset.videoKeySealed!, "480p");
    expect(streams.filter((s) => s.codec_type === "audio")).toHaveLength(1);
  });

  /** A film shot upright, which is most of what a phone produces. */
  it("encodes a film shot upright", async () => {
    await uploadThrough(await clip({ name: "upright.mp4", size: "720x1280", seconds: 4 }));
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    expect(asset.width!).toBeLessThan(asset.height!);
    expect(asset.variants).toEqual(["1080p", "720p", "480p"]);

    // The rung is named for its height, so upright 1080p is 1080 tall and
    // narrow — not 1080 wide, which would be an upscale of a 720-wide source.
    const streams = await probeRendition(asset.storageKey, asset.videoKeySealed!, "1080p");
    const video = streams.find((s) => s.codec_type === "video");
    expect(video?.height).toBe(1080);
    expect(video?.width).toBeLessThan(1080);
  });

  /**
   * 30000/1001, which is what a camera writes when it says 30.
   *
   * The keyframes are forced by time and the GOP is set in frames, so the
   * two have to agree about what a second is. They disagree by a thousandth
   * here, which is enough to drift a frame every thirty-odd seconds and pull
   * the renditions out of alignment if the rounding is wrong anywhere.
   */
  it("lines the renditions up at an awkward frame rate", async () => {
    await uploadThrough(
      await clip({ name: "ntsc.mp4", size: "1280x720", seconds: 14, rate: "30000/1001" }),
    );
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    expect(asset.variants.length).toBeGreaterThan(1);

    const counts = await Promise.all(
      asset.variants.map(async (name) => {
        const files = await readdir(join(env.STORAGE_DIR, asset.storageKey, name));
        return files.filter((file) => file.endsWith(".ts")).length;
      }),
    );
    expect(new Set(counts).size).toBe(1);
  });

  /** Shorter than one segment: one segment, and a playlist that ends. */
  it("encodes a film shorter than a single segment", async () => {
    await uploadThrough(await clip({ name: "blink.mp4", size: "640x480", seconds: 2 }));
    await runTheQueue();

    const asset = await prisma.asset.findFirstOrThrow({ where: { status: AssetStatus.READY } });
    expect(asset.durationSec).toBe(2);

    const dir = join(env.STORAGE_DIR, asset.storageKey, "480p");
    const segments = (await readdir(dir)).filter((file) => file.endsWith(".ts"));
    expect(segments).toHaveLength(1);
    expect(await readFile(join(dir, "index.m3u8"), "utf8")).toContain("#EXT-X-ENDLIST");
  });
});

describe.runIf(haveTools)("progress and errors do not share a pipe", () => {
  /**
   * What ffmpeg says when it fails has to survive to the log.
   *
   * `-progress pipe:2` puts a twelve-line block on stderr every second —
   * about 700 bytes per second of film, so two and a half megabytes over an
   * hour — through the same pipe whose last 64 KiB is all that is kept. The
   * sentence ffmpeg stopped on is then long gone, and what reaches the owner
   * and the log is a wall of `frame=` and `out_time_ms=`: an error report
   * that says everything except what went wrong.
   */
  it("keeps the progress out of what a failure reports", async () => {
    const source = await clip({ name: "pipes.mp4", seconds: 4 });
    const nowhere = join(fixtures, "no-such-directory", "out.mp4");

    const seen: string[] = [];
    const run = await runTool(
      env.FFMPEG_PATH,
      ["-nostdin", "-hide_banner", "-loglevel", "error", "-progress", "pipe:1",
        "-i", source, "-c:v", "libx264", "-preset", "ultrafast", "-an", "-y", nowhere],
      { timeoutMs: 120_000, onStdout: (chunk) => seen.push(chunk) },
    );

    expect(run.code).not.toBe(0);

    // ffmpeg's own words, and only its own words.
    expect(run.stderr).toMatch(/No such file or directory/i);
    expect(run.stderr).not.toContain("out_time");
    expect(run.stderr).not.toContain("frame=");
  });

  /** And the progress still arrives, on the pipe it was moved to. */
  it("still reports progress, on stdout", async () => {
    const source = await clip({ name: "pipes-ok.mp4", seconds: 4 });
    const out = join(fixtures, "pipes-ok-out.mp4");

    const seen: string[] = [];
    const run = await runTool(
      env.FFMPEG_PATH,
      ["-nostdin", "-hide_banner", "-loglevel", "error", "-progress", "pipe:1",
        "-i", source, "-c:v", "libx264", "-preset", "ultrafast", "-an", "-y", out],
      { timeoutMs: 120_000, onStdout: (chunk) => seen.push(chunk) },
    );

    expect(run.code).toBe(0);
    expect(seen.join("")).toContain("out_time_ms=");
  });
});

describe("the progress bar's arithmetic", () => {
  /**
   * The bar is weighted, because the renditions are not the same size of job.
   *
   * An equal third each is the comfortable version and it is a lie: 1080p is
   * over half the work. The owner sees the bar sit under a third for most of
   * an hour and then sprint, learns it means nothing, and stops looking —
   * which is the one outcome worse than no bar at all.
   */
  it("gives 1080p more of the bar than 480p", () => {
    const [big, middle, small] = weightsFor(RENDITIONS);
    const total = big! + middle! + small!;

    // The ten published videos on the live server encode in 1089s, 565s and
    // 307s. That is 55%, 29% and 16% of the work, and this is within a point.
    expect(big! / total).toBeCloseTo(0.55, 2);
    expect(middle! / total).toBeCloseTo(0.29, 2);
    expect(small! / total).toBeCloseTo(0.16, 2);
  });

  it("gives a short source's single rendition the whole bar", () => {
    expect(weightsFor([RENDITIONS[2]!])).toHaveLength(1);
  });
});

/* -- refusals -------------------------------------------------------------- */

describe.runIf(haveTools)("files that are not really videos", () => {
  /**
   * A playlist with a video's name.
   *
   * The attack ffmpeg is famous for: a file that claims to be an MP4 and is
   * really a playlist telling ffmpeg to read /etc/passwd or fetch a URL.
   * `-protocol_whitelist file` and a named demuxer stop it, and this proves
   * neither has been quietly dropped.
   */
  it("refuses a playlist dressed up as an mp4, and reads nothing it points at", async () => {
    const secret = join(fixtures, "secret.txt");
    await writeFile(secret, "this must never be read by ffmpeg");

    const playlist = join(fixtures, "evil.mp4");
    await writeFile(
      playlist,
      ["#EXTM3U", "#EXT-X-TARGETDURATION:10", "#EXTINF:10,", `file://${secret}`, "#EXT-X-ENDLIST"].join(
        "\n",
      ),
    );

    const bytes = await readFile(playlist);
    const started = await request(app)
      .post(route("/start"))
      .set("Cookie", cookies)
      .send({ fileName: "evil.mp4", sizeBytes: bytes.length, lastModifiedMs: 1 });
    expect(started.status).toBe(201);

    const res = await request(app)
      .post(route("/chunk"))
      .set("Cookie", cookies)
      .set("Content-Type", "application/octet-stream")
      .set("X-Chunk-Offset", "0")
      .send(bytes);

    expect(res.status).toBe(415);
    expect((res.body as { error: { code: string } }).error.code).toBe("NOT_A_VIDEO");

    // Nothing queued, nothing kept.
    expect(await prisma.videoJob.count()).toBe(0);
    expect(await prisma.videoUpload.count()).toBe(0);
    expect(await prisma.asset.count()).toBe(0);
  });

  it("refuses a file of random bytes with a video's name", async () => {
    const path = join(fixtures, "rubbish.mp4");
    await writeFile(path, randomBytes(50_000));

    const bytes = await readFile(path);
    await request(app)
      .post(route("/start"))
      .set("Cookie", cookies)
      .send({ fileName: "rubbish.mp4", sizeBytes: bytes.length, lastModifiedMs: 1 });

    const res = await request(app)
      .post(route("/chunk"))
      .set("Cookie", cookies)
      .set("Content-Type", "application/octet-stream")
      .set("X-Chunk-Offset", "0")
      .send(bytes);

    expect(res.status).toBe(415);
    expect(await prisma.asset.count()).toBe(0);
  });
});

/* -- replacing and removing ------------------------------------------------ */

describe.runIf(haveTools)("replacing a video", () => {
  /**
   * The old video keeps playing until the new one is ready.
   *
   * An owner replacing a video on a live course must not take the lesson
   * away from students for the forty minutes the new encode takes.
   */
  it("keeps the old one playing while the new one encodes, then swaps", async () => {
    await uploadThrough(await clip({ name: "first.mp4" }));
    await runTheQueue();

    const before = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonId } });
    const oldAssetId = before.videoAssetId;
    expect(oldAssetId).not.toBeNull();

    // A second upload starts. The lesson still points at the first.
    await uploadThrough(await clip({ name: "second.mp4", seconds: 3 }), "second.mp4");

    const during = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonId } });
    expect(during.videoAssetId).toBe(oldAssetId);
    // And it is still playable.
    const still = await request(app).get(route("/media/master.m3u8")).set("Cookie", cookies);
    expect(still.status).toBe(200);

    await runTheQueue();

    const after = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonId } });
    expect(after.videoAssetId).not.toBe(oldAssetId);
    expect(after.durationSec).toBe(3);

    // The replaced one is gone, rows and bytes.
    expect(await prisma.asset.findUnique({ where: { id: oldAssetId! } })).toBeNull();
    const videos = await readdir(join(env.STORAGE_DIR, "videos")).catch(() => []);
    expect(videos).toHaveLength(1);
  });

  /**
   * And if the replacement fails, the old one stays.
   *
   * The failure mode this prevents is the worst one available: a lesson that
   * had a working video, an owner who tried to improve it, and a course with
   * a hole in it.
   */
  it("leaves the old one in place when the new one fails", async () => {
    await uploadThrough(await clip({ name: "keeper.mp4" }));
    await runTheQueue();

    const before = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonId } });
    const oldAssetId = before.videoAssetId;

    // A second asset that will fail: a job pointing at a file that is not
    // there, which is what a failed encode looks like from the queue's side.
    const broken = await prisma.asset.create({
      data: {
        kind: "VIDEO",
        storageKey: "video-partials/not-a-real-file",
        originalName: "broken.mp4",
        mimeType: "video/mp4",
        sizeBytes: 100n,
        status: AssetStatus.PROCESSING,
        uploadedById: owner.user.id,
      },
    });
    await prisma.videoJob.create({ data: { assetId: broken.id, lessonId } });

    await runTheQueue();

    const after = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonId } });
    expect(after.videoAssetId).toBe(oldAssetId);

    const job = await prisma.videoJob.findUniqueOrThrow({ where: { assetId: broken.id } });
    expect(job.status).toBe(VideoJobStatus.FAILED);
    expect(job.reason).not.toBeNull();

    // Still playable.
    const still = await request(app).get(route("/media/master.m3u8")).set("Cookie", cookies);
    expect(still.status).toBe(200);
  });
});

describe.runIf(haveTools)("removing a video", () => {
  it("takes the rows and the bytes, and the lesson stops being visible", async () => {
    await uploadThrough(await clip({ name: "doomed.mp4" }));
    await runTheQueue();
    await prisma.lesson.update({ where: { id: lessonId }, data: { isPublished: true } });

    const res = await request(app).delete(route("/ready")).set("Cookie", cookies);
    expect(res.status).toBe(200);

    const lesson = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonId } });
    expect(lesson.videoAssetId).toBeNull();
    expect(lesson.durationSec).toBeNull();
    expect(await prisma.asset.count()).toBe(0);

    const videos = await readdir(join(env.STORAGE_DIR, "videos")).catch(() => []);
    expect(videos).toEqual([]);

    // The lesson is still published, and students cannot see it: the one
    // rule in visibility.ts, unchanged.
    const overview = await request(app).get("/api/admin/course").set("Cookie", cookies);
    const lessons = (overview.body as { modules: { lessons: { visibleToStudents: boolean }[] }[] })
      .modules[0]!.lessons;
    expect(lessons[0]!.visibleToStudents).toBe(false);

    expect(await prisma.auditLog.count({ where: { action: "course.video_removed" } })).toBe(1);
  });

  it("refuses when there is no video to remove", async () => {
    const res = await request(app).delete(route("/ready")).set("Cookie", cookies);

    expect(res.status).toBe(404);
    expect((res.body as { error: { code: string } }).error.code).toBe("NO_VIDEO");
  });
});

/* -- the queue ------------------------------------------------------------- */

describe.runIf(haveTools)("the queue", () => {
  /**
   * A restart during an encode.
   *
   * The job was RUNNING when the process died, its ffmpeg went with it and
   * its working directory was a temporary one. Queueing it again and running
   * it from the start is the only correct resumption point for an encode,
   * and leaving it RUNNING for ever is the failure this prevents.
   */
  it("puts an interrupted job back when its worker stops talking", async () => {
    const asset = await prisma.asset.create({
      data: {
        kind: "VIDEO",
        storageKey: "video-partials/whatever",
        originalName: "interrupted.mp4",
        mimeType: "video/mp4",
        sizeBytes: 1n,
        status: AssetStatus.PROCESSING,
        uploadedById: owner.user.id,
      },
    });

    await prisma.videoJob.create({
      data: {
        assetId: asset.id,
        lessonId,
        status: VideoJobStatus.RUNNING,
        claimedBy: "a-worker-that-died",
        claimedAt: new Date(Date.now() - HEARTBEAT_STALE_MS * 2),
        heartbeatAt: new Date(Date.now() - HEARTBEAT_STALE_MS * 2),
        progress: 40,
      },
    });

    expect(await requeueAbandoned()).toBe(1);

    const job = await prisma.videoJob.findUniqueOrThrow({ where: { assetId: asset.id } });
    expect(job.status).toBe(VideoJobStatus.QUEUED);
    expect(job.claimedBy).toBeNull();
    // From the beginning, because half an encode is not a resumption point.
    expect(job.progress).toBe(0);
  });

  it("does not take a job whose worker is still talking", async () => {
    const asset = await prisma.asset.create({
      data: {
        kind: "VIDEO",
        storageKey: "video-partials/busy",
        originalName: "busy.mp4",
        mimeType: "video/mp4",
        sizeBytes: 1n,
        status: AssetStatus.PROCESSING,
        uploadedById: owner.user.id,
      },
    });
    await prisma.videoJob.create({
      data: {
        assetId: asset.id,
        lessonId,
        status: VideoJobStatus.RUNNING,
        claimedBy: "a-live-worker",
        claimedAt: new Date(),
        heartbeatAt: new Date(),
      },
    });

    expect(await requeueAbandoned()).toBe(0);
    expect(await claimNextJob()).toBeNull();
  });

  /** Two workers racing for one job: one wins, the other is told nothing. */
  it("hands one job to one worker only", async () => {
    const asset = await prisma.asset.create({
      data: {
        kind: "VIDEO",
        storageKey: "video-partials/contested",
        originalName: "contested.mp4",
        mimeType: "video/mp4",
        sizeBytes: 1n,
        status: AssetStatus.PROCESSING,
        uploadedById: owner.user.id,
      },
    });
    await prisma.videoJob.create({ data: { assetId: asset.id, lessonId } });

    const [a, b] = await Promise.all([claimNextJob(), claimNextJob()]);

    expect([a, b].filter((claim) => claim !== null)).toHaveLength(1);
  });

  it("gives up after three attempts, with a reason in words", async () => {
    const asset = await prisma.asset.create({
      data: {
        kind: "VIDEO",
        storageKey: "video-partials/never-going-to-work",
        originalName: "broken.mp4",
        mimeType: "video/mp4",
        sizeBytes: 1n,
        status: AssetStatus.PROCESSING,
        uploadedById: owner.user.id,
      },
    });
    await prisma.videoJob.create({ data: { assetId: asset.id, lessonId } });

    await runTheQueue();

    const job = await prisma.videoJob.findUniqueOrThrow({ where: { assetId: asset.id } });
    expect(job.status).toBe(VideoJobStatus.FAILED);
    expect(job.attempts).toBe(3);
    expect(job.reason).toBeTruthy();
    // A sentence for the owner, not a stack trace or an ffmpeg dump.
    expect(job.reason!.length).toBeLessThan(200);
    expect(job.reason).not.toContain("Error:");

    const after = await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(after.status).toBe(AssetStatus.FAILED);

    expect(await prisma.auditLog.count({ where: { action: "course.video_failed" } })).toBe(1);
  });
});

/* -- cancelling mid-flight ------------------------------------------------- */

describe.runIf(haveTools)("cancelling while it is being prepared", () => {
  it("stops the encode and leaves no rows, files or published folder", async () => {
    await uploadThrough(await clip({ name: "cancelme.mp4", seconds: 4 }));

    // It is queued; cancel before the worker is ever started.
    expect(await prisma.videoJob.count()).toBe(1);

    const res = await request(app).delete(route()).set("Cookie", cookies);
    expect(res.status).toBe(200);
    expect((res.body as { cancelled: boolean }).cancelled).toBe(true);

    expect(await prisma.videoJob.count()).toBe(0);
    expect(await prisma.asset.count()).toBe(0);
    expect(await readdir(join(env.STORAGE_DIR, "video-partials")).catch(() => [])).toEqual([]);
    expect(await readdir(join(env.STORAGE_DIR, "videos")).catch(() => [])).toEqual([]);
  });

  /**
   * A lesson deleted while its video is encoding.
   *
   * The job row goes with the lesson, which is what makes the worker's next
   * heartbeat fail and the encode abort — rather than finishing an hour of
   * work for a lesson that stopped existing.
   */
  it("stops an encode for a lesson that has been deleted", async () => {
    await uploadThrough(await clip({ name: "orphan.mp4" }));

    await request(app).delete(`/api/admin/course/lessons/${lessonId}`).set("Cookie", cookies);

    expect(await prisma.videoJob.count()).toBe(0);
    expect(await prisma.asset.count()).toBe(0);

    // And running the queue afterwards finds nothing and publishes nothing.
    await runTheQueue();
    expect(await readdir(join(env.STORAGE_DIR, "videos")).catch(() => [])).toEqual([]);
  });
});

/* -- the encoder on its own ------------------------------------------------ */

describe.runIf(haveTools)("the encoder", () => {
  it("reports progress as it goes, rather than jumping to done", async () => {
    const source = await clip({ name: "progress.mp4", seconds: 8, size: "640x480" });
    const workDir = await videoStorage.workingDirectory();
    const seen: number[] = [];

    try {
      await transcode({
        sourcePath: source,
        demuxer: "mov,mp4,m4a,3gp,3g2,mj2",
        workDir,
        signal: new AbortController().signal,
        onProgress: (fraction) => seen.push(fraction),
      });
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }

    expect(seen.length).toBeGreaterThan(1);
    expect(seen[seen.length - 1]).toBe(1);
    // Never backwards: a bar that goes down is a bar nobody believes.
    for (let at = 1; at < seen.length; at += 1) {
      expect(seen[at]!).toBeGreaterThanOrEqual(seen[at - 1]!);
    }
  });

  it("stops when it is told to", async () => {
    const source = await clip({ name: "abortme.mp4", seconds: 10, size: "1280x720" });
    const workDir = await videoStorage.workingDirectory();
    const stopper = new AbortController();

    setTimeout(() => {
      stopper.abort();
    }, 300);

    try {
      await expect(
        transcode({
          sourcePath: source,
          demuxer: "mov,mp4,m4a,3gp,3g2,mj2",
          workDir,
          signal: stopper.signal,
          onProgress: () => undefined,
        }),
      ).rejects.toThrow();
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }

    // No key file outlives the attempt.
    expect(await readdir(join(env.STORAGE_DIR, "video-keys")).catch(() => [])).toEqual([]);
  });
});
