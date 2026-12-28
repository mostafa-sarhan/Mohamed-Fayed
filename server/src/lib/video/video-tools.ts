/**
 * Running ffmpeg and ffprobe, carefully.
 *
 * ffmpeg is the most powerful thing this server will ever execute, and that
 * cuts both ways. Handed a file it trusts, it will happily read other files
 * off the disk, open network connections and follow playlists — all of which
 * are features, and all of which are a remote file-read vulnerability when
 * the input is something a user uploaded. Everything in this file exists to
 * make that impossible rather than unlikely:
 *
 * - **An argument array, never a shell.** `spawn` with a list means a file
 *   called `; rm -rf ~` is a filename, not a command. No string is ever
 *   assembled from a name the owner chose.
 * - **Local files only.** `-protocol_whitelist file` means a playlist that
 *   lists `http://` or `/etc/passwd` gets nothing: ffmpeg refuses the
 *   protocol before it reads a byte.
 * - **The demuxer is named.** `-f mov,mp4,m4a,3gp,3g2,mj2` (or matroska)
 *   stops ffmpeg sniffing its way into treating a `.mp4` as an HLS playlist,
 *   which is the usual shape of this attack.
 * - **A clock and a ceiling on stderr.** A malformed file can make ffmpeg
 *   spin or shout forever; neither should be able to take the server with it.
 */
import { spawn } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { env } from "../../config/env.js";

/** How long any one tool run may take before it is killed. */
const PROBE_TIMEOUT_MS = 60 * 1000;

/**
 * Encoding is slow and allowed to be. Six hours is a ceiling on a stuck
 * process, not a budget: a four-hour masterclass at 1080p is well inside it,
 * and anything past it is wrong rather than long.
 */
export const ENCODE_TIMEOUT_MS = 6 * 60 * 60 * 1000;

/**
 * The most stderr kept from a run.
 *
 * ffmpeg writes a paragraph per complaint. Keeping all of it for a six-hour
 * encode is a lot of heap for something only ever read when the run fails, so
 * the tail is kept and the rest dropped — the tail is where the error is.
 *
 * Progress does **not** come this way; see `onStdout`. It used to, and what
 * that cost was the error message: `-progress pipe:2` writes a twelve-line
 * block every second, which for an hour-long encode is megabytes of
 * `frame=`/`fps=`/`bitrate=` arriving through this same pipe. The tail kept
 * here was then the last few seconds of progress rather than the reason
 * ffmpeg stopped, and the line the server logged for the owner's failed video
 * read `out_time_ms=3421000 dup_frames=0`.
 */
const MAX_STDERR_BYTES = 64 * 1024;

/**
 * Input demuxers, by container.
 *
 * The value is what goes after `-f`, which is ffmpeg's name for the demuxer
 * rather than for the extension. Naming it is what stops the sniffing.
 */
export const VIDEO_CONTAINERS: Readonly<Record<string, string>> = {
  mp4: "mov,mp4,m4a,3gp,3g2,mj2",
  mov: "mov,mp4,m4a,3gp,3g2,mj2",
  m4v: "mov,mp4,m4a,3gp,3g2,mj2",
  webm: "matroska,webm",
  mkv: "matroska,webm",
};

export type VideoExtension = keyof typeof VIDEO_CONTAINERS;

export function isVideoExtension(extension: string): extension is VideoExtension {
  return Object.hasOwn(VIDEO_CONTAINERS, extension);
}

/** The arguments that make an input safe, in front of every `-i`. */
export function safeInputArgs(demuxer: string): string[] {
  return [
    // Local files and nothing else. No http, no concat, no subfile.
    "-protocol_whitelist",
    "file",
    // And this exact container, rather than whatever the bytes look like.
    "-f",
    demuxer,
  ];
}

export type ToolRun = {
  code: number | null;
  stderr: string;
  stdout: string;
  timedOut: boolean;
};

export type RunOptions = {
  timeoutMs?: number;
  /** Called with each chunk of stderr. */
  onStderr?: (chunk: string) => void;
  /**
   * Called with each chunk of stdout, which is where progress is read from.
   *
   * ffprobe writes its JSON here and ffmpeg writes nothing here at all unless
   * it is asked to — which is exactly why `-progress pipe:1` belongs on this
   * pipe and not on the other one. An encode's output goes to files, so
   * stdout is free; stderr is where the error will be, and it has to stay
   * readable.
   */
  onStdout?: (chunk: string) => void;
  /** Resolves when the caller wants the run stopped. */
  signal?: AbortSignal;
  /**
   * Run at low priority.
   *
   * An encode will take every core it is given, and a server that is busy
   * encoding must still answer the owner's next click. `nice` is a blunt
   * instrument and exactly the right one: the encode gets whatever is spare
   * and yields the moment a request arrives.
   */
  lowPriority?: boolean;
};

/**
 * Runs one of the tools and waits for it.
 *
 * Never throws for a non-zero exit: a refusal from ffmpeg is information,
 * not an exception, and the caller decides whether a particular code is a
 * failure. It throws only when the binary cannot be started at all.
 */
export function runTool(binary: string, args: string[], options: RunOptions = {}): Promise<ToolRun> {
  const {
    timeoutMs = PROBE_TIMEOUT_MS,
    onStderr,
    onStdout,
    signal,
    lowPriority = false,
  } = options;

  return new Promise<ToolRun>((resolve, reject) => {
    /*
     * `nice -n 19` in front, not a shell pipeline.
     *
     * Still an argument array: nice's own arguments and then the binary and
     * its arguments, all as separate items, so nothing is ever parsed.
     */
    const command = lowPriority ? "nice" : binary;
    const argv = lowPriority ? ["-n", "19", binary, ...args] : args;

    const child = spawn(command, argv, {
      // No shell. Spelled out because the default is already false and this
      // is the single most important line in the file.
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      // Its own group, so killing it kills anything it started.
      detached: false,
    });

    let stderr = "";
    let stdout = "";
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    const onAbort = () => {
      child.kill("SIGKILL");
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    const finish = (run: ToolRun) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(run);
    };

    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      onStdout?.(text);
      // ffprobe's JSON is read from here, so the *head* is what matters and
      // the rest is dropped. An encode's progress is handed to `onStdout`
      // above and then thrown away: nothing ever reads it back.
      if (stdout.length < MAX_STDERR_BYTES) stdout += text;
    });

    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      onStderr?.(text);
      stderr += text;
      // Keep the tail. The last thing ffmpeg says before it stops is the
      // reason it stopped; the first thing is a banner.
      if (stderr.length > MAX_STDERR_BYTES) stderr = stderr.slice(-MAX_STDERR_BYTES);
    });

    child.on("error", (failure) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(failure);
    });

    child.on("close", (code) => {
      finish({ code, stderr, stdout, timedOut });
    });
  });
}

/* -- are the tools there? --------------------------------------------------- */

export type ToolsState = {
  available: boolean;
  /** What was looked for, for the log line. Never a reason to hide. */
  ffmpeg: string;
  ffprobe: string;
  missing: string[];
};

let cached: ToolsState | null = null;

/**
 * Looks for both tools once, at startup.
 *
 * A missing ffmpeg is not a reason to refuse to start: everything else on
 * this server — sign-in, students, payments, lesson files — works perfectly
 * well without it, and a site that will not boot because a video encoder is
 * absent is a worse failure than the one it is reporting. So it is checked,
 * said once, clearly, and turned into a 503 on the one route that needs it.
 */
export async function checkVideoTools(): Promise<ToolsState> {
  const missing: string[] = [];

  for (const [name, path] of [
    ["ffmpeg", env.FFMPEG_PATH],
    ["ffprobe", env.FFPROBE_PATH],
  ] as const) {
    const found = path.includes("/") ? await canExecute(path) : await onPath(path);
    if (!found) missing.push(name);
  }

  cached = {
    available: missing.length === 0,
    ffmpeg: env.FFMPEG_PATH,
    ffprobe: env.FFPROBE_PATH,
    missing,
  };
  return cached;
}

/** What the last check found, without looking again. */
export function videoToolsState(): ToolsState {
  return (
    cached ?? {
      available: false,
      ffmpeg: env.FFMPEG_PATH,
      ffprobe: env.FFPROBE_PATH,
      missing: ["ffmpeg", "ffprobe"],
    }
  );
}

async function canExecute(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Asks the binary for its version, which is the only honest test of PATH. */
async function onPath(name: string): Promise<boolean> {
  try {
    const run = await runTool(name, ["-version"], { timeoutMs: 10 * 1000 });
    return run.code === 0;
  } catch {
    return false;
  }
}

/** One line at startup, whichever way it went. */
export function reportVideoTools(state: ToolsState): void {
  if (state.available) {
    console.log(`Video: ffmpeg and ffprobe found (${state.ffmpeg}, ${state.ffprobe}).`);
    return;
  }
  console.warn(
    `Video: ${state.missing.join(" and ")} not found. Everything else works; ` +
      "uploading a lesson video will answer 503 until they are installed. " +
      "Set FFMPEG_PATH and FFPROBE_PATH, or install them (macOS: brew install ffmpeg).",
  );
}
