import { ApiError } from "../../lib/http";
import type { AdminDictionary } from "../../i18n/types";
import { adminRequest } from "./admin.api";
import { getUploadStatus, startVideoUpload, type ChunkResult } from "./video.api";

/**
 * Sending a video, a chunk at a time, over however long it takes.
 *
 * A lesson video is gigabytes and an evening. Everything here follows from
 * that one fact, and from a second: **the server decides where the next
 * chunk goes.** This file never computes an offset from what it believes it
 * has sent. It asks, sends, and is told where it got to — so a connection
 * that dies mid-chunk costs that chunk and nothing else, and a reply that
 * never arrives costs one wasted round trip rather than a corrupted file.
 *
 * What that buys, in order of how much it matters to the owner:
 *
 * - **A dropped connection is not a lost evening.** Retries with growing
 *   waits, and when those run out, Paused with a Resume button rather than
 *   a failure.
 * - **A fifteen-minute token does not end a two-hour upload.** A 401 is a
 *   refresh and the same chunk again, not a sign-in screen at 80%.
 * - **Closing the laptop is not fatal.** The server keeps the partial for a
 *   week; opening the page offers to carry on from exactly where it stopped.
 */

/** Every error this engine reports, so callers can branch without strings. */
export const UPLOAD_CANCELLED = "CANCELLED";
export const UPLOAD_PAUSED = "PAUSED";

/** How many times one chunk is retried before the upload pauses. */
const MAX_CHUNK_ATTEMPTS = 5;

/**
 * How long a chunk may move no bytes at all before it is given up on.
 *
 * There was a `timeout` listener here and nothing ever set `xhr.timeout`, so
 * it could not fire: a line that went dead mid-chunk left the request open
 * for as long as the operating system kept the socket, with the bar frozen
 * on a number and no message, no retry and nothing to press. The owner's
 * only move was to reload and lose the chunk.
 *
 * `xhr.timeout` is still not the answer, because it limits the *whole*
 * request — and the whole request is 8 MB, which on a bad evening is
 * legitimately twenty minutes. What is never legitimate is a minute in which
 * nothing moves at all. So the clock here is restarted by every byte, and
 * only a genuine stall reaches the end of it.
 *
 * A minute rather than something tighter: a phone changing cell or a lift
 * can swallow thirty seconds and come back, and ending the chunk then would
 * throw away a megabyte that was about to go.
 */
const STALL_MS = 60_000;

/**
 * And how long to wait for the answer once the last byte has gone out.
 *
 * Its own limit, and a longer one, because this is not a stall: the bytes
 * are on the server and it is writing 8 MB to disk and syncing them before
 * it answers. Measuring that against the sending clock would abandon chunks
 * that were about to succeed — and abandoning one *after* it lands is the
 * expensive kind of wrong, since the next attempt has to ask where the
 * server really got to.
 *
 * Five minutes is past anything the server does: its own socket gives up on
 * an idle connection after two, so in practice this only fires when the
 * machine at the other end has gone without closing anything.
 */
const ANSWER_MS = 5 * 60_000;

/** Backoff between attempts, in milliseconds. Growing, and capped. */
function backoffMs(attempt: number): number {
  // 1s, 2s, 4s, 8s, 15s. Long enough to outlast a lift or a tunnel, short
  // enough that a brief blip is invisible.
  return Math.min(15_000, 1000 * 2 ** (attempt - 1));
}

export type UploadPhase =
  | { kind: "starting" }
  | { kind: "sending"; sentBytes: number; totalBytes: number; bytesPerSecond: number | null }
  | { kind: "retrying"; sentBytes: number; totalBytes: number; attempt: number; inSeconds: number }
  | { kind: "paused"; sentBytes: number; totalBytes: number; why: string }
  | { kind: "processing" }
  | { kind: "failed"; why: string }
  | { kind: "done" };

export type UploadHandle = {
  readonly lessonId: string;
  readonly fileName: string;
  readonly totalBytes: number;
  phase: UploadPhase;
  /** Stops it and clears the server's record. */
  cancel: () => void;
  /** After a pause: try again from wherever the server got to. */
  resume: () => void;
  /** Resolves when the file is fully sent; rejects on cancel or failure. */
  done: Promise<void>;
};

type Listener = (handle: UploadHandle) => void;

/**
 * The wording, in whichever language the page is being read in.
 *
 * Handed to the engine rather than read from a hook, because the engine runs
 * outside React: it keeps sending chunks while the owner is on another page,
 * and a hook would stop at the first navigation.
 */
type VideoWords = AdminDictionary["admin"]["lesson"]["video"];
type VideoFailureWords = VideoWords["failures"];

type Options = {
  lessonId: string;
  file: File;
  onChange: Listener;
  words: VideoWords;
};

/**
 * A moving average of how fast bytes are going out.
 *
 * Not a simple total-over-elapsed: an upload that spent four minutes paused
 * would report a speed that makes the remaining time meaningless. Only the
 * last few seconds count, which is also what the owner means by "how fast is
 * this going".
 */
class Speed {
  private samples: { at: number; bytes: number }[] = [];

  record(bytes: number): void {
    const now = Date.now();
    this.samples.push({ at: now, bytes });
    // Keep ten seconds. Longer is steadier and slower to notice a stall.
    const cutoff = now - 10_000;
    while (this.samples.length > 0 && this.samples[0]!.at < cutoff) this.samples.shift();
  }

  perSecond(): number | null {
    if (this.samples.length < 2) return null;
    const first = this.samples[0]!;
    const last = this.samples[this.samples.length - 1]!;
    const seconds = (last.at - first.at) / 1000;
    if (seconds <= 0) return null;

    const bytes = this.samples.slice(1).reduce((sum, sample) => sum + sample.bytes, 0);
    return bytes / seconds;
  }

  clear(): void {
    this.samples = [];
  }
}

/**
 * Starts an upload and returns a handle to it.
 *
 * The handle is mutated in place and `onChange` is called after every
 * change, rather than a new object each time. That is deliberate: the
 * provider above the pages keeps these in a map and re-renders from the
 * map, so a stable identity is what lets a page find "its" upload across
 * navigations.
 */
export function uploadVideo({ lessonId, file, onChange, words }: Options): UploadHandle {
  let cancelled = false;
  let paused = false;
  let wakeUp: (() => void) | null = null;
  let inFlight: XMLHttpRequest | null = null;

  const speed = new Speed();

  const handle: UploadHandle = {
    lessonId,
    fileName: file.name,
    totalBytes: file.size,
    phase: { kind: "starting" },
    cancel: () => {
      cancelled = true;
      inFlight?.abort();
      wakeUp?.();
    },
    resume: () => {
      if (!paused) return;
      paused = false;
      wakeUp?.();
    },
    done: Promise.resolve(),
  };

  const announce = (phase: UploadPhase) => {
    handle.phase = phase;
    onChange(handle);
  };

  handle.done = run();

  return handle;

  async function run(): Promise<void> {
    try {
      const started = await startVideoUpload(lessonId, file);
      let offset = started.receivedBytes;
      const chunkBytes = started.chunkBytes;

      speed.clear();
      announce({
        kind: "sending",
        sentBytes: offset,
        totalBytes: file.size,
        bytesPerSecond: null,
      });

      while (offset < file.size) {
        if (cancelled) throw new ApiError(0, UPLOAD_CANCELLED, "The upload was cancelled.");

        if (paused) {
          await waitForResume();
          if (cancelled) throw new ApiError(0, UPLOAD_CANCELLED, "The upload was cancelled.");
          // The server is the authority on where to carry on from, and a
          // pause is exactly when that can have changed — another tab, a
          // chunk that landed after the connection looked dead.
          offset = await askWhereWeGotTo(offset);
          announce({
            kind: "sending",
            sentBytes: offset,
            totalBytes: file.size,
            bytesPerSecond: null,
          });
          continue;
        }

        const end = Math.min(offset + chunkBytes, file.size);
        const piece = file.slice(offset, end);

        let result: ChunkResult;
        try {
          result = await sendChunk(offset, piece);
        } catch (failure) {
          if (cancelled) throw failure;

          // Paused: the loop's own pause branch takes it from here, which
          // is what makes the resume ask the server rather than assume.
          if (failure instanceof ApiError && failure.code === UPLOAD_PAUSED) {
            announce({
              kind: "paused",
              sentBytes: offset,
              totalBytes: file.size,
              why: words.connectionDropping,
            });
            continue;
          }

          /*
           * A wrong offset is not a failure, it is an instruction.
           *
           * It happens for the most ordinary reason there is: a chunk
           * arrived and was written, and the answer saying so was lost. The
           * server tells us where it really got to and we carry on from
           * there — which is what makes repeating a chunk harmless.
           */
          const expected = offsetFrom(failure);
          if (expected !== null) {
            offset = expected;
            continue;
          }
          throw failure;
        }

        offset = result.receivedBytes;

        if (result.complete) {
          announce({ kind: "processing" });
          return;
        }

        announce({
          kind: "sending",
          sentBytes: offset,
          totalBytes: file.size,
          bytesPerSecond: speed.perSecond(),
        });
      }

      // The loop can end without a `complete` answer when the last chunk's
      // reply said so by byte count alone.
      announce({ kind: "processing" });
    } catch (failure) {
      if (cancelled) {
        announce({ kind: "failed", why: words.cancelled });
        throw failure;
      }
      const why = describeVideoUploadFailure(failure, file.name, words.failures);
      announce({ kind: "failed", why });
      throw failure;
    }
  }

  /** One chunk, with retries, a refresh for a lapsed token, and a pause. */
  async function sendChunk(offset: number, piece: Blob): Promise<ChunkResult> {
    let attempt = 0;
    let refreshed = false;

    for (;;) {
      attempt += 1;
      try {
        return await putChunk(offset, piece);
      } catch (failure) {
        if (cancelled) throw failure;

        // A wrong offset is the caller's business, not something to retry.
        if (offsetFrom(failure) !== null) throw failure;

        /*
         * A lapsed token: refresh once and send the same chunk again.
         *
         * Once, not per attempt. If a fresh token is still refused, the
         * session is genuinely over and retrying is just a slower way of
         * saying so.
         */
        if (!refreshed && isLapsed(failure)) {
          refreshed = true;
          attempt -= 1;
          try {
            await adminRequest<{ ok: true }>("/auth/refresh", { method: "POST" });
            continue;
          } catch {
            throw failure;
          }
        }

        // Anything the server said deliberately — too large, wrong kind, no
        // such upload — is final. Only a connection that did not answer is
        // worth trying again.
        if (!worthRetrying(failure)) throw failure;

        /*
         * Out of attempts: hand the pause back to the loop above.
         *
         * Not handled here, and that is the point. Waiting here and then
         * resending would resend *this* chunk at *this* offset — but a
         * pause is precisely when that offset is most likely to be stale:
         * one of the attempts may have landed and had its answer lost, or
         * another tab may have carried on. The outer loop pauses, then asks
         * the server where it really got to, and sends from there.
         */
        if (attempt >= MAX_CHUNK_ATTEMPTS) {
          paused = true;
          speed.clear();
          throw new ApiError(0, UPLOAD_PAUSED, "The connection keeps dropping.");
        }

        const wait = backoffMs(attempt);
        announce({
          kind: "retrying",
          sentBytes: offset,
          totalBytes: file.size,
          attempt,
          inSeconds: Math.round(wait / 1000),
        });
        await sleep(wait);

        /*
         * And again, because fifteen seconds is a long time to hold a view.
         *
         * `cancelled` was read before the wait and the wait is the one place
         * in this loop where the owner has time to act: pressing Cancel
         * during the backoff used to start the next attempt anyway, which
         * sent a chunk of a video that was in the middle of being deleted
         * and reported a network error rather than a cancellation.
         */
        if (cancelled) {
          throw new ApiError(0, UPLOAD_CANCELLED, "The upload was cancelled.");
        }
      }
    }
  }

  /**
   * One chunk over the wire.
   *
   * `XMLHttpRequest` rather than fetch, for the same reason the lesson-file
   * upload uses it: fetch still cannot report how much of a request body has
   * gone out, and within-chunk progress is what makes an 8 MB chunk on a
   * slow line look alive rather than frozen.
   */
  function putChunk(offset: number, piece: Blob): Promise<ChunkResult> {
    return new Promise<ChunkResult>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      inFlight = xhr;

      xhr.open("POST", `/api/admin/course/lessons/${encodeURIComponent(lessonId)}/video/chunk`);
      xhr.withCredentials = true;
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.setRequestHeader("X-Chunk-Offset", String(offset));

      /*
       * The stall clock. See STALL_MS and ANSWER_MS.
       *
       * One timer, restarted by every byte that moves and then handed the
       * longer limit once the body is out. When it runs out it aborts the
       * request — which is the only way to end an XHR — and `stalled` is
       * what tells the abort handler below that this was the line dying and
       * not the owner pressing Pause.
       */
      let timer: ReturnType<typeof setTimeout> | undefined;
      let stalled = false;

      const watch = (ms: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          stalled = true;
          xhr.abort();
        }, ms);
      };

      const settled = () => {
        clearTimeout(timer);
        timer = undefined;
        inFlight = null;
      };

      // Counted apart from `sentInChunk`, which stops moving while paused:
      // the clock is about whether the *wire* is alive, not about whether
      // the bar is being drawn.
      let watched = 0;

      let sentInChunk = 0;
      xhr.upload.addEventListener("progress", (event) => {
        if (event.loaded > watched) {
          watched = event.loaded;
          watch(event.loaded >= piece.size ? ANSWER_MS : STALL_MS);
        }
        if (!event.lengthComputable || paused || cancelled) return;
        const loaded = Math.min(piece.size, event.loaded);
        const delta = loaded - sentInChunk;
        if (delta > 0) {
          sentInChunk = loaded;
          speed.record(delta);
        }
        announce({
          kind: "sending",
          sentBytes: offset + loaded,
          totalBytes: file.size,
          bytesPerSecond: speed.perSecond(),
        });
      });

      // Belt and braces: `progress` is not promised for the final byte, and
      // without this a chunk that finished sending in one event would keep
      // the one-minute clock while the server took its time answering.
      xhr.upload.addEventListener("loadend", () => {
        if (timer !== undefined) watch(ANSWER_MS);
      });

      xhr.addEventListener("load", () => {
        settled();
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText) as ChunkResult);
          return;
        }
        reject(errorFromXhr(xhr));
      });

      xhr.addEventListener("error", () => {
        settled();
        reject(new ApiError(0, "NETWORK", "That chunk could not be sent."));
      });

      /*
       * There is no `timeout` listener any more, because nothing sets
       * `xhr.timeout` and nothing should: see STALL_MS. A handler for an
       * event that cannot fire is worse than no handler, because it reads
       * like the case is covered.
       */

      xhr.addEventListener("abort", () => {
        settled();

        // The owner's intent first, then the line's, then the pause: a
        // stall is a network failure and has to be retried as one, where a
        // pause is deliberate and stops the loop.
        if (cancelled) {
          reject(new ApiError(0, UPLOAD_CANCELLED, "The upload was cancelled."));
          return;
        }
        if (stalled) {
          reject(new ApiError(0, "NETWORK", "That chunk stopped moving."));
          return;
        }
        reject(new ApiError(0, UPLOAD_PAUSED, "The upload was paused."));
      });

      watch(STALL_MS);
      xhr.send(piece);
    });
  }

  async function askWhereWeGotTo(fallback: number): Promise<number> {
    try {
      const status = await getUploadStatus(lessonId);
      return status.upload?.receivedBytes ?? fallback;
    } catch {
      return fallback;
    }
  }

  function waitForResume(): Promise<void> {
    return new Promise<void>((resolve) => {
      wakeUp = () => {
        wakeUp = null;
        resolve();
      };
    });
  }

  function sleep(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        wakeUp = null;
        resolve();
      }, ms);
      wakeUp = () => {
        clearTimeout(timer);
        wakeUp = null;
        resolve();
      };
    });
  }
}

/* -- reading the server's answers ------------------------------------------ */

/** The offset a 409 OFFSET_MISMATCH carries, or null. */
function offsetFrom(failure: unknown): number | null {
  if (!(failure instanceof ApiError) || failure.code !== "OFFSET_MISMATCH") return null;
  const expected = (failure as ApiError & { details?: { expectedOffset?: unknown } }).details
    ?.expectedOffset;
  return typeof expected === "number" && Number.isInteger(expected) && expected >= 0
    ? expected
    : null;
}

function isLapsed(failure: unknown): boolean {
  return failure instanceof ApiError && failure.status === 401 && failure.code === "UNAUTHENTICATED";
}

/**
 * Whether another attempt could plausibly work.
 *
 * Only a connection that did not answer, and a 5xx — a server restarting
 * mid-upload is exactly what the retries are for. Everything else is the
 * server having decided something, and trying again would be arguing.
 */
function worthRetrying(failure: unknown): boolean {
  if (!(failure instanceof ApiError)) return false;
  if (failure.code === UPLOAD_CANCELLED) return false;
  return failure.status === 0 || failure.status >= 500;
}

function errorFromXhr(xhr: XMLHttpRequest): ApiError {
  type ErrorBody = { error?: { code?: unknown; message?: unknown; expectedOffset?: unknown } };

  let body: ErrorBody | null = null;
  try {
    body = JSON.parse(xhr.responseText) as ErrorBody;
  } catch {
    /* a proxy's error page, or nothing at all */
  }

  const code = typeof body?.error?.code === "string" ? body.error.code : "UNKNOWN";
  const message = typeof body?.error?.message === "string" ? body.error.message : xhr.statusText;

  const error = new ApiError(xhr.status, code, message) as ApiError & {
    details?: Record<string, unknown>;
  };
  if (body?.error?.expectedOffset !== undefined) {
    error.details = { expectedOffset: body.error.expectedOffset };
  }
  return error;
}

/**
 * Why a video upload stopped, in words for the owner.
 *
 * Each one names the rule that was broken and, where there is one, what to
 * do about it. "That didn't work" leaves the owner to guess between a file
 * that is too big, a server with no disk and a format nobody supports.
 */
export function describeVideoUploadFailure(
  failure: unknown,
  fileName: string,
  words: VideoFailureWords,
): string {
  if (!(failure instanceof ApiError)) return words.generic(fileName);

  switch (failure.code) {
    case "VIDEO_TOOLS_MISSING":
      return words.toolsMissing;
    case "VIDEO_TOO_LARGE":
      return words.tooLarge(failure.message);
    case "VIDEO_TYPE_REFUSED":
      return words.typeRefused(fileName);
    case "NOT_A_VIDEO":
      return words.notAVideo(fileName);
    /*
     * Not the same answer as NOT_A_VIDEO, and the difference matters most
     * here. The server reached no verdict on the file — ffprobe timed out or
     * would not start — so every byte is still sitting on it, complete, and
     * the one thing the owner must not conclude is that the evening was
     * wasted and the whole thing has to be sent again.
     */
    case "VIDEO_CHECK_FAILED":
      return words.checkFailed(fileName);
    case "NOT_ENOUGH_SPACE":
      return words.notEnoughSpace(failure.message);
    case "UPLOAD_IN_PROGRESS":
      return words.uploadInProgress;
    case "UPLOAD_NOT_FOUND":
      return words.uploadGone;
    case "LESSON_NOT_FOUND":
      return words.lessonGone;
    case "CHUNK_TOO_LARGE":
      return words.chunkTooLarge;
    case UPLOAD_CANCELLED:
      return words.cancelled(fileName);
    default:
      return failure.isUnreachable ? words.unreachable(fileName) : words.generic(fileName);
  }
}

/* -- numbers for the card -------------------------------------------------- */

/** "1.2 GB", "840 MB". Bigger units than a lesson file, for bigger files. */
export function videoSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/**
 * "2.4 MB/s", or nothing before there is enough to judge by.
 *
 * The units stay Latin in both languages, as they do on every phone and in
 * every file manager an Egyptian owner has ever used.
 */
export function uploadSpeed(bytesPerSecond: number | null): string {
  if (bytesPerSecond === null || bytesPerSecond <= 0) return "";
  if (bytesPerSecond < 1024 * 1024) return `${(bytesPerSecond / 1024).toFixed(0)} KB/s`;
  return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
}

/**
 * "about 4 minutes left".
 *
 * Deliberately vague, and rounded up. A precise figure from a number that
 * moves this much is a promise the connection will break, and "7 minutes
 * left" ticking up to 9 is worse than "about 10 minutes left" standing
 * still.
 */
export function timeLeft(
  sentBytes: number,
  totalBytes: number,
  bytesPerSecond: number | null,
  words: VideoWords,
): string {
  if (bytesPerSecond === null || bytesPerSecond <= 0) return "";
  const seconds = (totalBytes - sentBytes) / bytesPerSecond;
  return roughly(seconds, words);
}

/**
 * How much longer the server has to prepare this video.
 *
 * From how long it has been going and how far it has got, which is the only
 * figure that can be right. An hour of film is not a fixed number of minutes
 * of work: it depends on the picture, on how many renditions the source is
 * tall enough for, and on whether anybody is watching the site at the time.
 * A constant would be wrong for every video; this is wrong only at the start,
 * which is what the two floors below are for.
 *
 * Both numbers come from the server and neither is a clock reading. The
 * elapsed time used to be worked out here, by subtracting a server timestamp
 * from this machine\'s clock — so a laptop a few minutes fast reported
 * minutes of progress that had not happened, and one set wrongly by an hour
 * showed nothing at all. The server measures its own elapsed time; this only
 * divides.
 *
 * Nothing is said until the encode is 3% in and twenty seconds old. Before
 * that the sample is one poll of a bar that has barely moved, and the honest
 * extrapolation from it is "about four hours left", which is both false and
 * the single most discouraging thing the card could say.
 */
export function prepareTimeLeft(
  percent: number | null,
  preparingSeconds: number | null,
  words: VideoWords,
): string {
  if (percent === null || preparingSeconds === null) return "";
  if (!Number.isFinite(preparingSeconds)) return "";
  if (preparingSeconds < 20 || percent < 3 || percent >= 100) return "";

  return roughly((preparingSeconds * (100 - percent)) / percent, words);
}

/** Seconds, in the words the card uses for both waits. */
function roughly(seconds: number, words: VideoWords): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "";

  if (seconds < 45) return words.lessThanAMinute;

  /*
   * Rounded up throughout, and never down. "About an hour" with eighty
   * minutes to go is the one kind of wrong that costs something real: the
   * owner plans the rest of the evening around it, comes back, and finds it
   * still going. Over is a pleasant surprise; under is a broken promise.
   *
   * Minutes carry on to two hours rather than stopping at one. Nothing here
   * takes that long in practice, and "about 95 minutes" is both honest and
   * readable where rounding 95 up to "2 hours" is neither.
   */
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 120) return words.minutesLeft(minutes);

  return words.hoursLeft(Math.ceil(seconds / 3600));
}

/**
 * Whether the file being offered is the one the server has part of.
 *
 * Name, size and modified time, all three. A browser cannot read a file's
 * contents without permission and cannot be asked "is this the same one", so
 * these are what there is — and together they are enough that picking the
 * wrong take of the same lecture is caught rather than appended to the right
 * one, which would produce an unplayable file an hour later.
 */
export function sameFile(
  file: { name: string; size: number; lastModified: number },
  upload: { originalName: string; totalBytes: number; lastModifiedMs: number | null },
): boolean {
  if (file.name !== upload.originalName) return false;
  if (file.size !== upload.totalBytes) return false;
  if (upload.lastModifiedMs === null) return true;
  return file.lastModified === upload.lastModifiedMs;
}
