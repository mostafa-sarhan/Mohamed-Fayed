/**
 * What a video actually is, according to ffprobe.
 *
 * The extension and the first bytes have already had their say by the time
 * this runs; this is the third check and the only one that reads the whole
 * container. It is what catches a file whose header is a perfectly good MP4
 * box and whose contents are not a video at all, and it is where the facts
 * the encoder needs come from: how long, how big, which way up, whether
 * there is any sound.
 */
import { env } from "../../config/env.js";
import { runTool, safeInputArgs, type ToolRun } from "./video-tools.js";

export type VideoFacts = {
  durationSec: number;
  /** After rotation is applied, so this is what a player will show. */
  width: number;
  height: number;
  hasAudio: boolean;
  /** Frames per second, averaged. Null when the stream does not say. */
  fps: number | null;
  /** 0, 90, 180 or 270. A phone held sideways writes this rather than rotating. */
  rotation: number;
};

type ProbeStream = {
  codec_type?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  duration?: string;
  side_data_list?: { rotation?: number }[];
  tags?: { rotate?: string };
};

type ProbeOutput = {
  streams?: ProbeStream[];
  format?: { duration?: string; format_name?: string };
};

export class NotAVideo extends Error {
  constructor(message = "That file does not contain a video track.") {
    super(message);
    this.name = "NotAVideo";
  }
}

/**
 * The probe reached no verdict: it timed out, or ffprobe could not be run.
 *
 * A separate class from `NotAVideo` because the two call for opposite
 * treatment, and conflating them cost an upload. A file that is not a video
 * is thrown away, rightly — there is nothing to be done with it. A probe that
 * did not finish has said nothing whatever about the bytes, and they are
 * nine gigabytes of somebody's evening: a loaded machine that took more than
 * a minute to read a long file, or an ffprobe that went missing between
 * startup and now, is the server's problem and must not be charged to the
 * owner by deleting their upload.
 */
export class ProbeUnavailable extends Error {
  constructor(message = "That video could not be checked just now.") {
    super(message);
    this.name = "ProbeUnavailable";
  }
}

/**
 * Reads a file's facts, or refuses it.
 *
 * `-f` names the demuxer and `-protocol_whitelist file` keeps ffprobe on
 * disk, so the "video" that is really a playlist pointing at `/etc/passwd`
 * fails here rather than being summarised.
 */
export async function probeVideo(path: string, demuxer: string): Promise<VideoFacts> {
  let run: ToolRun;
  try {
    run = await runTool(env.FFPROBE_PATH, [
      "-v",
      "error",
      ...safeInputArgs(demuxer),
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      path,
    ]);
  } catch (failure) {
    // `runTool` rejects only when the binary will not start at all. That is a
    // fact about this server, not about the file.
    throw new ProbeUnavailable(
      `The server could not run ffprobe to check that file (${
        failure instanceof Error ? failure.message : String(failure)
      }).`,
    );
  }

  // A clock that ran out is not a verdict either: the file may be perfectly
  // good and merely long, on a machine that was busy encoding another one.
  if (run.timedOut) {
    throw new ProbeUnavailable("Reading that file took longer than the server allows for a check.");
  }

  if (run.code !== 0) throw new NotAVideo();

  let parsed: ProbeOutput;
  try {
    parsed = JSON.parse(run.stdout) as ProbeOutput;
  } catch {
    throw new NotAVideo();
  }

  const streams = parsed.streams ?? [];
  const video = streams.find((stream) => stream.codec_type === "video");
  if (!video || typeof video.width !== "number" || typeof video.height !== "number") {
    throw new NotAVideo();
  }

  const durationSec = Number(parsed.format?.duration ?? video.duration ?? 0);
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    throw new NotAVideo("That video has no length the server could read.");
  }

  const rotation = rotationOf(video);
  // A phone that recorded sideways stores landscape frames and a rotation.
  // Every size this server reports is the size after it is applied, because
  // that is what a player shows and what "never upscale" has to be measured
  // against.
  const upright = rotation === 90 || rotation === 270;

  return {
    durationSec,
    width: upright ? video.height : video.width,
    height: upright ? video.width : video.height,
    hasAudio: streams.some((stream) => stream.codec_type === "audio"),
    fps: frameRateOf(video),
    rotation,
  };
}

function rotationOf(stream: ProbeStream): number {
  // Two places it can live: the modern display matrix in side data, and the
  // old `rotate` tag. Files in the wild have either.
  const fromSideData = stream.side_data_list?.find((entry) => entry.rotation !== undefined);
  const raw =
    fromSideData?.rotation ?? (stream.tags?.rotate !== undefined ? Number(stream.tags.rotate) : 0);

  if (!Number.isFinite(raw)) return 0;
  // ffprobe reports -90 where a player shows 270.
  const normalised = ((Math.round(raw) % 360) + 360) % 360;
  return normalised === 90 || normalised === 180 || normalised === 270 ? normalised : 0;
}

/**
 * "30000/1001" as 29.97.
 *
 * `avg_frame_rate` rather than `r_frame_rate`, because for a variable-rate
 * recording — which every screen capture is — `r_frame_rate` is the highest
 * rate seen anywhere in the file and the average is the useful number.
 */
function frameRateOf(stream: ProbeStream): number | null {
  const raw = stream.avg_frame_rate ?? stream.r_frame_rate;
  if (raw === undefined) return null;

  const [top, bottom] = raw.split("/");
  const numerator = Number(top);
  const denominator = Number(bottom ?? 1);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return null;

  const fps = numerator / denominator;
  return Number.isFinite(fps) && fps > 0 ? fps : null;
}
