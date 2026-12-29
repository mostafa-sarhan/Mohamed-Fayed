/**
 * Turning one uploaded file into encrypted HLS.
 *
 * The output is a master playlist, three renditions at most, segments of
 * about six seconds encrypted with AES-128, and a poster frame. What follows
 * is the reasoning behind the settings, because every one of them is a
 * trade-off somebody will otherwise undo by accident.
 *
 * **One pass per rendition, not one pass with three outputs.** The usual
 * claim for the single invocation is that decoding the original once instead
 * of three times is the saving. It is not. Decoding a 20-second 1080p sample
 * costs 1.5 CPU-seconds and encoding the ladder from it costs about 50, so
 * the two decodes that are avoided are 3% of the bill — and a `split` into
 * three encoders running at once gives most of that back in cache pressure.
 * Measured on two 20-second samples, three invocations cost 49.8 and 47.0
 * CPU-seconds; one invocation with three outputs, given the same number of
 * threads in total, cost 49.1 and 49.7. It is a wash, and it is a wash for a
 * 1.5x peak memory (575 MB against 845 MB, three encoders holding three
 * lookahead buffers), an encode that is all-or-nothing where a failure at
 * 90% loses every rendition rather than one, and a command line on which
 * `-maxrate` written per rendition silently means `-maxrate` for all three.
 *
 * Three runs, then, which also buys honest progress: see `COST_EXPONENT`.
 *
 * **Keyframes forced on a fixed six-second expression.** For a player to
 * switch from 1080p to 480p mid-stream without a stall, every rendition has
 * to be able to start a segment at exactly the same timestamps. Forcing
 * keyframes by time — rather than by frame count, which differs when the
 * frame rate does — is what guarantees that, and `-sc_threshold 0` stops
 * ffmpeg inserting extra ones at scene changes and knocking the alignment
 * out again.
 *
 * **Constant frame rate.** A screen recording is variable by nature: nothing
 * changes for four seconds, then a window opens. Alignment by time cannot
 * survive that — the timestamps are irregular, so "a keyframe every six
 * seconds" lands on different frames in different renditions. Normalising to
 * CFR costs nothing visible on the kind of material this course is made of
 * and is what makes the switch seamless.
 *
 * **Quality over size.** Slides and screen recordings are the hard case for
 * a video encoder: large flat areas, thin high-contrast text, and a bitrate
 * ladder tuned for faces will turn 10-point type into mush. CRF 20 at a slow
 * preset, with a generous ceiling, costs disk and keeps text readable. That
 * is the right way round for a course someone paid for.
 */
import { cpus } from "node:os";
import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "../../config/env.js";
import { probeVideo, type VideoFacts } from "../../lib/video/video-probe.js";
import { videoStorage } from "../../lib/video/video-storage.js";
import { ENCODE_TIMEOUT_MS, runTool, safeInputArgs } from "../../lib/video/video-tools.js";

/** About six seconds, which is the length most players buffer comfortably. */
export const SEGMENT_SECONDS = 6;

/**
 * How many cores an encode may use.
 *
 * `nice` was supposed to be enough and is not, which the browser walk showed
 * plainly: ffmpeg sat at 544% CPU on an eight-core machine at niceness 20,
 * and the dashboard took over thirty seconds to answer a navigation. Low
 * priority decides who wins a contested core; it does nothing about a process
 * that has taken every core there is, and the scheduler then hands the site
 * its slice a few milliseconds at a time.
 *
 * One core is left free, down to a floor of two. This is a single-box
 * deployment — the site, the API and Postgres are all on the machine doing
 * the encoding — so the core that is left is the one that keeps the course
 * usable while a video is being prepared. On the eight-core machine this was
 * written for, that costs about an eighth of the encoding speed for a
 * dashboard that still works, and is a good trade.
 *
 * The floor is there because "one core free" on the two-core server this
 * actually runs on meant one thread, and one thread meant an hour of lesson
 * took an hour and a half of encoding. Below three cores the subtraction
 * stops: both are used, and `nice -n 19` is what keeps the site ahead of
 * them. That is the right tool at two cores and the wrong one at eight —
 * niceness decides who wins a contested core, and with every core taken
 * there is no winning, only a slice every few milliseconds.
 */
const ENCODE_THREADS = Math.min(cpus().length, Math.max(2, cpus().length - 1));

/**
 * The x264 preset, chosen by measurement rather than by instinct.
 *
 * `slow` was here, with a comment saying a faster preset is "a smaller bill
 * and a blurrier slide". Half of that is true. Measured on two 20-second
 * 1080p samples of exactly the material this course is made of — dense
 * slides with small text, a camera inset and a moving cursor — three
 * interleaved rounds each, CPU-seconds for the whole ladder, and VMAF
 * against the source scaled to the same height:
 *
 * ```
 *   preset     CPU (dense)  CPU (gentle)   VMAF 1080p   VMAF 480p
 *   slow          56.4          51.5          96.71        96.86
 *   medium        49.0          46.5          96.62        96.71
 *   faster        54.7*         47.2*         96.44        96.46
 *   veryfast      39.4          37.7          94.88        94.94
 *   (* one round, not a median: see the note below)
 * ```
 *
 * `medium` is 11% to 13% cheaper than `slow` for 0.09 of a VMAF point,
 * which is nothing — it is below the noise in the measurement, let alone
 * below what an eye can find. The crop of the smallest text on the densest
 * slide, at full size, is indistinguishable from `slow`'s.
 *
 * `veryfast` is the tempting one: 30% cheaper. It is also where the curve
 * breaks — 1.8 VMAF and 3.6 dB of PSNR, and a file 9% smaller at the same
 * CRF, which is the encoder quietly spending fewer bits rather than
 * spending them better. For nine minutes off a one-hour lesson that is
 * encoded once and watched for years, it is the wrong side of the trade.
 *
 * `fast` and `faster` are in the table because they are surprising: on this
 * material they both cost *more* than `medium` while scoring lower, in
 * every run. VBV is the likely reason — `-maxrate` binds, and the cheaper
 * presets need more bits to hold the same quality, so they spend longer
 * against the ceiling. Whatever the cause, there is no reason to prefer
 * them, so neither was promoted to a full three-round median.
 *
 * None of this is where the hour went: see `ENCODE_THREADS`.
 */
const PRESET = "medium";

/**
 * What each rung costs, relative to the others, for the progress bar.
 *
 * The bar used to give every rendition an equal third. That is a comfortable
 * lie: 1080p is more than half the work and 480p is a sixth, so the bar
 * crawled to 33% over most of an hour and then ran to 100% in twenty
 * minutes — which is the shape that teaches an owner to stop believing it.
 *
 * Encoding cost goes with pixel count, but not linearly: a smaller picture
 * is cheaper per pixel as well, because the motion search has less ground to
 * cover. Ten published videos on the live server give 1089s, 565s and 307s
 * of 1080p, 720p and 480p for the same film, and those three fit
 * `height ** 1.55` to within 2% — so that is what is used, rather than three
 * constants that would be wrong the moment a rendition is added or a source
 * is too short for 1080p.
 */
const COST_EXPONENT = 1.55;

export function weightsFor(chosen: readonly Rendition[]): number[] {
  return chosen.map((rendition) => rendition.height ** COST_EXPONENT);
}

/**
 * What the playlists say the key is at.
 *
 * Relative, and relative by exactly two levels, which is the whole of it.
 * A rendition playlist is served at `<base>/media/<rendition>/index.m3u8`
 * and the key at `<base>/key`, so from the playlist the key is two
 * directories up. Written as the bare word `key` — the obvious thing — the
 * player resolved it against the playlist's own directory and asked for
 * `<base>/media/<rendition>/key`, which is not a file in the video, so every
 * segment decrypted to nothing and playback never started at all. That is
 * what the browser walk found: segments fetching with 200s, the key 404ing,
 * and a player sitting at readyState 0 for ever with no error to show for it.
 *
 * Relative rather than an absolute path on purpose. The published bytes then
 * carry no assumption about where this video is mounted, so the student
 * routes of the next stage can serve the same files under their own prefix
 * without rewriting a single playlist.
 */
const KEY_URI = "../../key";

export type Rendition = {
  name: string;
  height: number;
  /** Ceiling, in kbit/s. CRF decides the real rate; this caps the peaks. */
  maxrateKbps: number;
  bufsizeKbps: number;
  audioKbps: number;
};

/**
 * The ladder, tallest first.
 *
 * Generous on purpose: these are maxima for a CRF encode, not targets. A
 * talking head will come out far below them; a screen recording full of text
 * will use them, which is exactly when it should.
 */
export const RENDITIONS: readonly Rendition[] = [
  { name: "1080p", height: 1080, maxrateKbps: 6000, bufsizeKbps: 12000, audioKbps: 128 },
  { name: "720p", height: 720, maxrateKbps: 3200, bufsizeKbps: 6400, audioKbps: 128 },
  { name: "480p", height: 480, maxrateKbps: 1400, bufsizeKbps: 2800, audioKbps: 96 },
];

/**
 * How long each stage took, in seconds, for the one line the worker logs.
 *
 * Kept because "preparing is slow" is not a thing anybody can act on. These
 * four numbers say which part to argue with: whether a lesson that took two
 * hours spent them reading the file, encoding it, or writing the result,
 * and whether a change to the ladder moved the number it was meant to move.
 *
 * Encrypting has no entry of its own, and that is the finding rather than an
 * omission: AES-128 happens inside the HLS muxer as each segment is written,
 * so it is not a stage that could be timed separately. Encrypting a whole
 * published hour with `openssl` takes about two seconds, against an hour of
 * encoding — it rounds to nothing wherever it is counted.
 */
export type StageSeconds = {
  /** ffprobe, deciding what the file is and whether it is a video at all. */
  probe: number;
  /** Every rendition, which is essentially the whole of it. */
  encode: number;
  /** The poster frame. */
  poster: number;
};

export type TranscodeResult = {
  variants: string[];
  durationSec: number;
  width: number;
  height: number;
  posterName: string;
  /** The random AES key, for the caller to seal. Never written to the database raw. */
  key: Buffer;
  stages: StageSeconds;
};

export type TranscodeOptions = {
  /** Where the original is. */
  sourcePath: string;
  /** Which demuxer it is, already decided from the extension and bytes. */
  demuxer: string;
  /** An empty directory to fill. */
  workDir: string;
  /** 0 to 1, called as each rendition advances. */
  onProgress: (fraction: number) => void;
  signal: AbortSignal;
};

export class TranscodeFailed extends Error {
  constructor(
    message: string,
    /** What the owner is shown. Short, and never a stack or an ffmpeg dump. */
    readonly ownerMessage: string,
  ) {
    super(message);
    this.name = "TranscodeFailed";
  }
}

/**
 * Encodes one video.
 *
 * Everything is written into `workDir`, which the caller publishes only once
 * this resolves. Nothing here touches the database or the published storage
 * prefix: a failure leaves a temporary directory to delete and nothing else.
 */
export async function transcode(options: TranscodeOptions): Promise<TranscodeResult> {
  const { sourcePath, demuxer, workDir, onProgress, signal } = options;

  /*
   * Nothing is spawned for an encode that has already been called off.
   *
   * `runTool` adds its abort listener after the spawn, and a listener added
   * to a signal that has already fired is never called — so a signal aborted
   * before this point would have run ffprobe and then every rendition to the
   * end. The caller checks too; this is the line that makes it true however
   * the signal got here.
   */
  if (signal.aborted) throw new TranscodeFailed("cancelled", "The video was cancelled.");

  const probeStarted = Date.now();
  const facts = await probeVideo(sourcePath, demuxer);
  const probeSeconds = (Date.now() - probeStarted) / 1000;

  /*
   * One random key for this video, and a key file ffmpeg can read.
   *
   * The key exists as a file for exactly as long as the encodes run. The
   * caller removes it in its `finally`, the startup sweep removes any that a
   * crash left, and it never goes near the published directory — the key
   * *info* file ffmpeg writes into the playlists points at a URL this server
   * serves, not at the file.
   */
  const key = randomBytes(16);
  const keyName = `${randomBytes(16).toString("hex")}.key`;
  const keyPath = await videoStorage.writeKeyFile(keyName, key);

  try {
    const chosen = laddersFor(facts);
    if (chosen.length === 0) {
      throw new TranscodeFailed(
        `no rendition fits ${String(facts.width)}x${String(facts.height)}`,
        "That video is too small to be prepared for streaming.",
      );
    }

    /*
     * The key info file: three lines, which is ffmpeg's format.
     *
     *   1. the URI written into the playlist — a path on this server, which
     *      the player will ask for and which the guard will check;
     *   2. where ffmpeg reads the key from now;
     *   3. the IV, fixed per video and public by design.
     *
     * The first line is why the segments are safe to sit on disk: a copied
     * segment is useless without a key that is only handed out to someone
     * the server has decided may watch.
     */
    const iv = randomBytes(16).toString("hex");
    const keyInfo = join(workDir, "key_info");
    await writeFile(keyInfo, `${KEY_URI}\n${keyPath}\n${iv}\n`, { mode: 0o600 });

    // See COST_EXPONENT: the bar advances by what each rendition actually costs,
    // so a minute of bar is a minute of work wherever in the ladder it falls.
    const cost = weightsFor(chosen);
    const total = cost.reduce((sum, each) => sum + each, 0);

    const encodeStarted = Date.now();
    const done: string[] = [];
    for (const [index, rendition] of chosen.entries()) {
      const share = cost[index] ?? 1;
      const before = cost.slice(0, index).reduce((sum, each) => sum + each, 0);
      await encodeOne({
        rendition,
        facts,
        sourcePath,
        demuxer,
        workDir,
        keyInfo,
        signal,
        onProgress: (fraction) => {
          onProgress((before + fraction * share) / total);
        },
      });
      done.push(rendition.name);
    }

    const encodeSeconds = (Date.now() - encodeStarted) / 1000;

    await writeMasterPlaylist(workDir, chosen, facts);

    const posterStarted = Date.now();
    const posterName = await writePoster({ sourcePath, demuxer, workDir, facts, signal });
    const posterSeconds = (Date.now() - posterStarted) / 1000;

    onProgress(1);

    return {
      variants: done,
      durationSec: Math.round(facts.durationSec),
      width: widthFor(facts, chosen[0]!.height),
      height: Math.min(chosen[0]!.height, evenHeight(facts.height)),
      posterName,
      key,
      stages: { probe: probeSeconds, encode: encodeSeconds, poster: posterSeconds },
    };
  } finally {
    await videoStorage.removeKeyFile(keyName);

    /*
     * And the key-info file, which lives in the directory that is published.
     *
     * It holds no key bytes — the URI the player will ask for, the path
     * ffmpeg read the key from, and the IV — but it has no business being
     * served, and the middle line names a path inside this server's storage.
     * Nothing else in `workDir` is temporary, which is exactly how it came
     * to be published: the whole directory is renamed into place, so
     * anything left in it ships.
     */
    await rm(join(workDir, "key_info"), { force: true });
  }
}

/**
 * Which renditions this source can honestly produce.
 *
 * Never upscaled: a 720p original gets 720p and 480p and no 1080p rendition
 * at all. Offering one would mean spending twice the disk and twice the
 * bandwidth on an image with no more detail in it than the smaller file
 * already has — and labelling it "1080p", which is a lie the player would
 * then act on.
 *
 * Always at least one, even for a small source: the smallest rendition is
 * taken when nothing else fits, because a 360p lecture should still play.
 */
export function laddersFor(facts: VideoFacts): Rendition[] {
  const sourceHeight = evenHeight(facts.height);
  const fits = RENDITIONS.filter((rendition) => rendition.height <= sourceHeight);
  if (fits.length > 0) return fits;

  // Smaller than 480p. Encode it at its own size rather than refusing.
  const smallest = RENDITIONS[RENDITIONS.length - 1]!;
  return [{ ...smallest, height: sourceHeight, name: `${String(sourceHeight)}p` }];
}

/** H.264 needs even dimensions; yuv420p needs them more. */
function evenHeight(height: number): number {
  return Math.max(2, Math.floor(height / 2) * 2);
}

function widthFor(facts: VideoFacts, height: number): number {
  const scaled = Math.round((facts.width / facts.height) * height);
  return Math.max(2, Math.floor(scaled / 2) * 2);
}

type EncodeOneOptions = {
  rendition: Rendition;
  facts: VideoFacts;
  sourcePath: string;
  demuxer: string;
  workDir: string;
  keyInfo: string;
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
};

async function encodeOne(options: EncodeOneOptions): Promise<void> {
  const { rendition, facts, sourcePath, demuxer, workDir, keyInfo, signal, onProgress } = options;

  const dir = join(workDir, rendition.name);
  await mkdir(dir, { recursive: true });

  const fps = outputFps(facts);
  // Keyframes every SEGMENT_SECONDS, expressed in frames for -g and in time
  // for the expression. Both, because x264 wants a GOP length and the
  // segmenter wants the cuts to land on the second.
  const gop = Math.max(1, Math.round(fps * SEGMENT_SECONDS));

  const args = [
    "-nostdin",
    "-hide_banner",
    "-loglevel",
    "error",
    /*
     * Progress on stdout, which nothing else here is using.
     *
     * It shared the pipe with the errors, and the cost was the errors: a
     * twelve-line block every second is about 700 bytes per second of film,
     * so an hour-long encode pushes two and a half megabytes through the
     * pipe whose last 64 KiB is the only thing kept. The tail that ends up
     * in the failure message was then the last few seconds of `frame=` and
     * `fps=` rather than the sentence ffmpeg actually stopped on.
     */
    "-progress",
    "pipe:1",
    ...safeInputArgs(demuxer),

    "-i",
    sourcePath,

    /*
     * Rotation is applied rather than passed along, by ffmpeg's default.
     *
     * A phone writes landscape frames with "turn this 90°" in the metadata.
     * HLS segments carry no such metadata, so without rotation baked in a
     * player shows a sideways lecture.
     *
     * There is deliberately no `-autorotate` flag here. It is on by default,
     * and spelling it out is a trap: it is a valueless boolean, so
     * `-autorotate 1` leaves a stray `1` on the command line, which ffmpeg
     * reads as an output file — the whole command is then refused with a
     * message about input options on an output file that points nowhere near
     * the real mistake. `-noautorotate` is how it would be turned off, and
     * nothing here wants that.
     *
     * The guarantee that rotation really is applied is a test that encodes a
     * 640×360 clip tagged 90° and asserts the output is taller than it is
     * wide, which is worth more than a flag that restates a default.
     *
     * `-metadata:s:v rotate=0` is an output option: it clears the tag on the
     * result so nothing rotates it a second time.
     */
    "-metadata:s:v",
    "rotate=0",

    // Video: scale to the rendition's height, keep the aspect, keep it even.
    "-vf",
    `scale=-2:${String(rendition.height)}:flags=lanczos`,
    "-c:v",
    "libx264",
    "-profile:v",
    "high",
    "-pix_fmt",
    "yuv420p",
    // See PRESET: measured, not assumed.
    "-preset",
    PRESET,
    "-crf",
    "20",
    // See ENCODE_THREADS: nice alone does not keep the site responsive.
    "-threads",
    String(ENCODE_THREADS),
    "-maxrate",
    `${String(rendition.maxrateKbps)}k`,
    "-bufsize",
    `${String(rendition.bufsizeKbps)}k`,

    // Constant frame rate, so the keyframe times are honest.
    "-fps_mode",
    "cfr",
    "-r",
    fps.toFixed(3),

    // Aligned keyframes: a fixed GOP, no scene-change insertions, and an
    // explicit expression so the cuts land on the segment boundaries.
    "-g",
    String(gop),
    "-keyint_min",
    String(gop),
    "-sc_threshold",
    "0",
    "-force_key_frames",
    `expr:gte(t,n_forced*${String(SEGMENT_SECONDS)})`,

    ...audioArgs(rendition, facts),

    // HLS with AES-128.
    "-f",
    "hls",
    "-hls_time",
    String(SEGMENT_SECONDS),
    // 0 means "keep every segment in the playlist": this is a recording, not
    // a live stream with a sliding window.
    "-hls_list_size",
    "0",
    "-hls_playlist_type",
    "vod",
    "-hls_key_info_file",
    keyInfo,
    "-hls_segment_filename",
    join(dir, "%05d.ts"),
    join(dir, "index.m3u8"),
  ];

  const run = await runTool(env.FFMPEG_PATH, args, {
    timeoutMs: ENCODE_TIMEOUT_MS,
    lowPriority: true,
    signal,
    onStdout: (chunk) => {
      const seconds = progressSeconds(chunk);
      if (seconds !== null && facts.durationSec > 0) {
        onProgress(Math.min(1, seconds / facts.durationSec));
      }
    },
  });

  if (signal.aborted) throw new TranscodeFailed("cancelled", "The video was cancelled.");

  if (run.code !== 0) {
    throw new TranscodeFailed(
      `ffmpeg exited ${String(run.code)} for ${rendition.name}: ${run.stderr.slice(-2000)}`,
      run.timedOut
        ? "Preparing this video took too long and was stopped."
        : "This video could not be prepared for streaming. It may be damaged or in an unusual format.",
    );
  }
}

/**
 * Sound, or an explicit silence.
 *
 * A screen recording with no microphone is a perfectly ordinary lesson, and
 * `-c:a aac` on a file with no audio track makes ffmpeg fail rather than
 * shrug. `-an` is the honest answer: the renditions all have no audio, so
 * they still line up with each other.
 */
function audioArgs(rendition: Rendition, facts: VideoFacts): string[] {
  if (!facts.hasAudio) return ["-an"];
  return [
    "-c:a",
    "aac",
    "-b:a",
    `${String(rendition.audioKbps)}k`,
    "-ac",
    "2",
    "-ar",
    "48000",
  ];
}

/**
 * The frame rate to encode at.
 *
 * The source's own average where it is sane, capped at 60 — a 120 fps phone
 * clip of a whiteboard is not worth four times the bitrate — and 30 when the
 * file does not say, which is the right guess for everything this course
 * will contain.
 */
function outputFps(facts: VideoFacts): number {
  if (facts.fps === null || !Number.isFinite(facts.fps) || facts.fps <= 0) return 30;
  return Math.min(60, Math.max(1, facts.fps));
}

/** `out_time_ms=12340000` from `-progress`, in seconds. */
function progressSeconds(chunk: string): number | null {
  let latest: number | null = null;
  for (const line of chunk.split("\n")) {
    const match = /^out_time_(?:ms|us)=(\d+)/.exec(line.trim());
    // ffmpeg calls it out_time_ms and writes microseconds. A long-standing
    // misnomer, and reading it as milliseconds makes a 40-minute video
    // appear to finish in two seconds.
    if (match) latest = Number(match[1]) / 1_000_000;
  }
  return latest;
}

/**
 * The master playlist, written by hand.
 *
 * ffmpeg can write one with `-var_stream_map`, but only from a single
 * invocation covering every rendition — which is the shape this file
 * deliberately does not use. Writing eight lines here is a smaller price
 * than giving up per-rendition progress and per-rendition failure.
 */
async function writeMasterPlaylist(
  workDir: string,
  chosen: Rendition[],
  facts: VideoFacts,
): Promise<void> {
  const lines = ["#EXTM3U", "#EXT-X-VERSION:3"];

  for (const rendition of chosen) {
    const width = widthFor(facts, rendition.height);
    // The advertised bandwidth is the ceiling, which is what a player uses
    // to decide whether a connection can carry this rendition.
    const bandwidth = (rendition.maxrateKbps + (facts.hasAudio ? rendition.audioKbps : 0)) * 1000;
    const codecs = facts.hasAudio ? "avc1.640028,mp4a.40.2" : "avc1.640028";

    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${String(bandwidth)},RESOLUTION=${String(width)}x${String(rendition.height)},CODECS="${codecs}"`,
      `${rendition.name}/index.m3u8`,
    );
  }

  await writeFile(join(workDir, "master.m3u8"), `${lines.join("\n")}\n`);
}

type PosterOptions = {
  sourcePath: string;
  demuxer: string;
  workDir: string;
  facts: VideoFacts;
  signal: AbortSignal;
};

/**
 * One frame, for the card and for the player before it starts.
 *
 * Taken a little way in rather than at zero: the first frame of a recording
 * is very often black, a countdown, or somebody reaching for the keyboard.
 */
async function writePoster(options: PosterOptions): Promise<string> {
  const { sourcePath, demuxer, workDir, facts, signal } = options;
  const name = "poster.jpg";
  const at = Math.min(Math.max(1, facts.durationSec * 0.1), Math.max(0, facts.durationSec - 0.5));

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
      // Autorotation is ffmpeg's default; see the note in encodeOne for why
      // it is not spelled out.
      "-frames:v",
      "1",
      "-vf",
      "scale=-2:720",
      "-q:v",
      "4",
      "-y",
      join(workDir, name),
    ],
    { timeoutMs: 2 * 60 * 1000, lowPriority: true, signal },
  );

  // A missing poster is a cosmetic loss, not a failed video. The card falls
  // back to a placeholder, and a lesson nobody can watch because its
  // thumbnail would not render would be a silly way to fail.
  if (run.code !== 0) return "";
  return name;
}
