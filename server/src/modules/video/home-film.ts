/**
 * A film for the home page: a light, silent MP4 loop, and a still.
 *
 * Deliberately **not** what `transcode.ts` does to a lesson. A lesson video
 * is encrypted HLS in three renditions behind a paywall, because it is the
 * thing the student paid for. A home film is decoration: seven of them play
 * at once on the front page, to somebody who has not decided to stay, very
 * often on a phone on mobile data. So this makes one small file, with no
 * sound and no encryption, and the page simply loops it.
 *
 * What "light" means here, and why each part is a decision:
 *
 * - **No audio track at all** (`-an`). Seven films autoplaying is seven
 *   sounds, and a browser will refuse to autoplay anything audible anyway.
 * - **720p at most**, never upscaled. These are shown a few hundred pixels
 *   wide; a 4K source would otherwise be downloaded in full to be drawn
 *   small.
 * - **`-movflags +faststart`**, so the index is at the front and the film
 *   can start before it has all arrived. Without it a loop on a slow
 *   connection shows nothing until the last byte.
 * - **Even dimensions** (`scale=...:-2`), because H.264 4:2:0 cannot encode
 *   an odd one and ffmpeg fails late and obscurely when asked to.
 */

import { join } from "node:path";
import { env } from "../../config/env.js";
import { safeInputArgs, runTool } from "../../lib/video/video-tools.js";
import { probeVideo } from "../../lib/video/video-probe.js";
import { TranscodeFailed } from "./transcode.js";

/** The longest edge a home film is given. */
export const HOME_FILM_HEIGHT = 720;

/**
 * How long a home film may be. Longer sources are cut, not refused.
 *
 * A showcase loop is a glance, so thirty seconds is already generous. The
 * trailer is watched on purpose and is given five minutes: cutting an
 * owner's two-minute introduction at thirty seconds would be a silent,
 * baffling loss.
 */
export const HOME_FILM_MAX_SECONDS = 30;
export const HOME_TRAILER_MAX_SECONDS = 5 * 60;

/**
 * Ceilings for what comes **out** of the encode, not for what goes in.
 *
 * `storage.write` wants a limit and these are honest ones: a 30-second
 * 720p loop capped at 2 Mbit cannot reach 40 MB, and a 720p JPEG at
 * quality 4 cannot reach 8 MB. They are a guard against this file's own
 * settings being changed carelessly, not against the owner's upload —
 * that is checked at the door, before anything is written.
 */
export const MAX_HOME_FILM_BYTES = 40 * 1024 * 1024;
export const MAX_HOME_POSTER_BYTES = 8 * 1024 * 1024;

export const HOME_FILM_NAME = "loop.mp4";
export const HOME_POSTER_NAME = "poster.jpg";

export type HomeFilmResult = {
  durationSec: number;
  width: number;
  height: number;
  /** "" when the frame could not be taken; the page falls back. */
  posterName: string;
};

export type HomeFilmOptions = {
  sourcePath: string;
  demuxer: string;
  /**
   * Whether the sound is kept.
   *
   * False for a showcase film and true for the trailer, and the difference
   * is not a preference: seven showcase films loop at once with nobody
   * asking them to, and a browser will refuse to autoplay anything audible
   * anyway. The trailer is one film that somebody pressed a button to
   * watch, so taking its sound would take the point of it.
   */
  keepsAudio: boolean;
  /** An empty directory to fill. Published by the caller, once. */
  workDir: string;
  onProgress: (fraction: number) => void;
  signal: AbortSignal;
};

/**
 * Encodes one home film into `workDir`.
 *
 * Nothing here touches the database or the published prefix: a failure
 * leaves a temporary directory to delete and nothing else, exactly as the
 * lesson path does.
 */
export async function encodeHomeFilm(options: HomeFilmOptions): Promise<HomeFilmResult> {
  const { sourcePath, demuxer, workDir, keepsAudio, onProgress, signal } = options;

  if (signal.aborted) throw new TranscodeFailed("Called off.", "The upload was cancelled.");

  const facts = await probeVideo(sourcePath, demuxer);
  const longest = keepsAudio ? HOME_TRAILER_MAX_SECONDS : HOME_FILM_MAX_SECONDS;
  const seconds = Math.min(facts.durationSec, longest);

  // Never upscale: a 480p source stays 480p rather than being blown up into
  // a bigger file that carries no more detail.
  const height = Math.min(facts.height, HOME_FILM_HEIGHT);

  const run = await runTool(
    env.FFMPEG_PATH,
    [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-progress",
      "pipe:2",
      ...safeInputArgs(demuxer),
      "-i",
      sourcePath,
      "-t",
      seconds.toFixed(2),
      ...(keepsAudio
        ? // AAC at 128k mono-safe stereo: small, and understood everywhere.
          ["-c:a", "aac", "-b:a", "128k"]
        : ["-an"]),
      "-vf",
      `scale=-2:${String(height)}`,
      "-c:v",
      "libx264",
      "-profile:v",
      "main",
      "-preset",
      "slow",
      // Quality-targeted rather than bitrate-targeted: these films differ
      // enormously in how much motion they carry, and a fixed bitrate would
      // starve the busy ones and waste bytes on the still ones.
      "-crf",
      "26",
      "-maxrate",
      "2M",
      "-bufsize",
      "4M",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-y",
      join(workDir, HOME_FILM_NAME),
    ],
    {
      timeoutMs: 30 * 60 * 1000,
      lowPriority: true,
      signal,
      onStderr: (chunk) => {
        const seen = outTimeSeconds(chunk);
        if (seen !== null && seconds > 0) onProgress(Math.min(1, seen / seconds));
      },
    },
  );

  if (run.code !== 0) {
    throw new TranscodeFailed(
      `ffmpeg exited ${String(run.code)}`,
      "That film could not be prepared. Try exporting it again as an MP4.",
    );
  }

  const posterName = await writeHomePoster({ sourcePath, demuxer, workDir, seconds, signal });

  return {
    durationSec: Math.round(seconds),
    width: Math.round((facts.width * height) / Math.max(1, facts.height)),
    height,
    posterName,
  };
}

/**
 * The still shown before the loop starts, and instead of it when the visitor
 * has asked for less motion.
 *
 * Taken a tenth of the way in, for the same reason the lesson poster is: the
 * first frame of an export is very often black or a fade.
 */
async function writeHomePoster(options: {
  sourcePath: string;
  demuxer: string;
  workDir: string;
  seconds: number;
  signal: AbortSignal;
}): Promise<string> {
  const { sourcePath, demuxer, workDir, seconds, signal } = options;
  const at = Math.min(Math.max(0.5, seconds * 0.1), Math.max(0, seconds - 0.5));

  const run = await runTool(
    env.FFMPEG_PATH,
    [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      ...safeInputArgs(demuxer),
      "-ss",
      at.toFixed(2),
      "-i",
      sourcePath,
      "-frames:v",
      "1",
      "-vf",
      `scale=-2:${String(HOME_FILM_HEIGHT)}`,
      "-q:v",
      "4",
      "-y",
      join(workDir, HOME_POSTER_NAME),
    ],
    { timeoutMs: 2 * 60 * 1000, lowPriority: true, signal },
  );

  // A missing still is a cosmetic loss, not a failed film: the loop still
  // plays. Refusing the whole upload over a thumbnail would be silly.
  return run.code === 0 ? HOME_POSTER_NAME : "";
}

/** `out_time_ms=1234567` from ffmpeg's `-progress` stream, in seconds. */
function outTimeSeconds(chunk: string): number | null {
  const match = /out_time_ms=(\d+)/u.exec(chunk);
  if (match?.[1] === undefined) return null;
  return Number(match[1]) / 1_000_000;
}
