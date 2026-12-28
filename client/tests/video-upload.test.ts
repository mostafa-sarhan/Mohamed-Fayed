/**
 * The resumable upload engine.
 *
 * The engine is the part of the video feature that has to be right when
 * nothing else is: the connection is dropping, the token has expired, the
 * server has a different idea of how far it got. These are unit tests on the
 * engine itself rather than on a page, because a page test cannot easily cut
 * a connection in the middle of the third chunk.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  describeVideoUploadFailure,
  prepareTimeLeft,
  sameFile,
  timeLeft,
  uploadSpeed,
  uploadVideo,
  videoSize,
  type UploadPhase,
} from "../src/features/admin/video-upload";
import { ApiError } from "../src/lib/http";
import { ADMIN_WORDS } from "../src/i18n/admin-words";

/**
 * The wording the engine is handed.
 *
 * English here, so these assertions read as sentences; the Arabic is checked
 * key for key in tests/dictionaries.test.ts.
 */
const words = ADMIN_WORDS.en.lesson.video;

/* -- a fake XMLHttpRequest ------------------------------------------------- */

type Sent = { offset: number; bytes: number };

type Reply =
  | { kind: "ok"; receivedBytes: number; totalBytes: number; complete: boolean }
  | { kind: "status"; status: number; body: unknown }
  | { kind: "network" }
  /** The line dies with the chunk half out: no bytes, no answer, ever. */
  | { kind: "silent" }
  /** The bytes all arrive and the server never answers. */
  | { kind: "noAnswer" };

/** What each chunk request will be answered with, in order. */
let replies: Reply[] = [];
let sent: Sent[] = [];
let openRequests: { abort: () => void }[] = [];

/**
 * A hand-written XHR double.
 *
 * Written as a constructor function returning a plain object, so there is no
 * `this` to alias: the engine only ever touches `open`, `setRequestHeader`,
 * `send`, `abort`, the two event targets and `status`/`responseText`.
 */
function installXhr(): void {
  const FakeXhr = function FakeXhr(this: unknown) {
    const listeners = new Map<string, ((event: unknown) => void)[]>();
    const uploadListeners = new Map<string, ((event: unknown) => void)[]>();
    let offset = 0;
    let aborted = false;

    const fire = (map: Map<string, ((event: unknown) => void)[]>, name: string, event: unknown) => {
      for (const listener of map.get(name) ?? []) listener(event);
    };

    const self = {
      status: 0,
      statusText: "",
      responseText: "",
      withCredentials: false,

      open() {
        /* the engine only ever posts to one path, so there is nothing to
           record here: the offset header is what identifies a chunk. */
      },
      setRequestHeader(name: string, value: string) {
        if (name.toLowerCase() === "x-chunk-offset") offset = Number(value);
      },
      addEventListener(name: string, listener: (event: unknown) => void) {
        listeners.set(name, [...(listeners.get(name) ?? []), listener]);
      },
      upload: {
        addEventListener(name: string, listener: (event: unknown) => void) {
          uploadListeners.set(name, [...(uploadListeners.get(name) ?? []), listener]);
        },
      },
      abort() {
        aborted = true;
        fire(listeners, "abort", {});
      },
      send(piece: Blob) {
        openRequests.push({ abort: () => self.abort() });
        sent.push({ offset, bytes: piece.size });

        const reply = replies.shift() ?? {
          kind: "ok" as const,
          receivedBytes: offset + piece.size,
          totalBytes: Number.MAX_SAFE_INTEGER,
          complete: false,
        };

        // Asynchronous, like the real thing, so the engine's awaits are real.
        queueMicrotask(() => {
          if (aborted) return;

          // Nothing moves and nothing answers: the request just hangs, which
          // is what a line that has gone dead actually looks like to a
          // browser. No event is fired at all.
          if (reply.kind === "silent") return;

          fire(uploadListeners, "progress", {
            lengthComputable: true,
            loaded: piece.size,
            total: piece.size,
          });
          fire(uploadListeners, "loadend", {});

          // The body is all out; the server takes it and says nothing.
          if (reply.kind === "noAnswer") return;

          if (reply.kind === "network") {
            fire(listeners, "error", {});
            return;
          }

          if (reply.kind === "status") {
            self.status = reply.status;
            self.responseText = JSON.stringify(reply.body);
            fire(listeners, "load", {});
            return;
          }

          self.status = 200;
          self.responseText = JSON.stringify({
            receivedBytes: reply.receivedBytes,
            totalBytes: reply.totalBytes,
            complete: reply.complete,
          });
          fire(listeners, "load", {});
        });
      },
    };

    return self;
  } as unknown as typeof XMLHttpRequest;

  vi.stubGlobal("XMLHttpRequest", FakeXhr);
}

/**
 * An XHR whose bytes move only when the test says so.
 *
 * The one above answers in a microtask, which cannot express "slow": this
 * one hands back `move()` and `answer()` so a chunk can take ten minutes a
 * tenth at a time, which is what a bad evening on a mobile line looks like
 * and is exactly the case a total-time limit would have killed.
 */
function installDrippingXhr(): { move: () => void; answer: () => void } {
  const control = { move: () => undefined as void, answer: () => undefined as void };

  const FakeXhr = function FakeXhr(this: unknown) {
    const listeners = new Map<string, ((event: unknown) => void)[]>();
    const uploadListeners = new Map<string, ((event: unknown) => void)[]>();
    let offset = 0;
    let loaded = 0;
    let size = 0;

    const fire = (map: Map<string, ((event: unknown) => void)[]>, name: string, event: unknown) => {
      for (const listener of map.get(name) ?? []) listener(event);
    };

    const self = {
      status: 0,
      statusText: "",
      responseText: "",
      withCredentials: false,
      open() {
        /* one path only */
      },
      setRequestHeader(name: string, value: string) {
        if (name.toLowerCase() === "x-chunk-offset") offset = Number(value);
      },
      addEventListener(name: string, listener: (event: unknown) => void) {
        listeners.set(name, [...(listeners.get(name) ?? []), listener]);
      },
      upload: {
        addEventListener(name: string, listener: (event: unknown) => void) {
          uploadListeners.set(name, [...(uploadListeners.get(name) ?? []), listener]);
        },
      },
      abort() {
        fire(listeners, "abort", {});
      },
      send(piece: Blob) {
        size = piece.size;
        sent.push({ offset, bytes: piece.size });

        control.move = () => {
          loaded = Math.min(size, loaded + Math.max(1, Math.floor(size / 10)));
          fire(uploadListeners, "progress", { lengthComputable: true, loaded, total: size });
        };
        control.answer = () => {
          self.status = 200;
          self.responseText = JSON.stringify({
            receivedBytes: offset + size,
            totalBytes: offset + size,
            complete: true,
          });
          fire(listeners, "load", {});
        };
      },
    };

    return self;
  } as unknown as typeof XMLHttpRequest;

  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  return control;
}

/* -- fakes for the two fetch calls the engine makes ------------------------ */

let startAnswer: unknown = { uploadId: "u1", receivedBytes: 0, chunkBytes: 10, expiresAt: "" };
let statusAnswer: unknown = { upload: null, chunkBytes: 10, status: null, percent: null };
let refreshes = 0;

function installFetch(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : (input as URL).href;

      if (url.includes("/auth/refresh")) {
        refreshes += 1;
        return Promise.resolve(
          new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      const body = url.includes("/status") ? statusAnswer : startAnswer;
      void init;
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    }),
  );
}

/** A File of a given size, without allocating anything real. */
function fileOf(size: number, name = "lesson.mp4"): File {
  const file = new File([new Uint8Array(0)], name, { type: "video/mp4" });
  Object.defineProperty(file, "size", { value: size });
  Object.defineProperty(file, "lastModified", { value: 1_700_000_000_000 });
  // jsdom's own slice ignores an overridden size, so without this the
  // engine would see every chunk as empty and finish instantly.
  file.slice = ((start = 0, end = size) =>
    ({ size: Math.max(0, Math.min(end, size) - start) })) as File["slice"];
  return file;
}

function run(file: File) {
  const phases: UploadPhase[] = [];
  const handle = uploadVideo({
    lessonId: "les_1",
    file,
    onChange: (h) => phases.push(h.phase),
    words,
  });
  return { handle, phases };
}

beforeEach(() => {
  replies = [];
  sent = [];
  openRequests = [];
  refreshes = 0;
  startAnswer = { uploadId: "u1", receivedBytes: 0, chunkBytes: 10, expiresAt: "" };
  statusAnswer = { upload: null, chunkBytes: 10, status: null, percent: null };
  installXhr();
  installFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/* -- the ordinary path ----------------------------------------------------- */

describe("sending a file", () => {
  it("sends it in chunks of the size the server asked for", async () => {
    replies = [
      { kind: "ok", receivedBytes: 10, totalBytes: 25, complete: false },
      { kind: "ok", receivedBytes: 20, totalBytes: 25, complete: false },
      { kind: "ok", receivedBytes: 25, totalBytes: 25, complete: true },
    ];

    const { handle, phases } = run(fileOf(25));
    await handle.done;

    expect(sent).toEqual([
      { offset: 0, bytes: 10 },
      { offset: 10, bytes: 10 },
      { offset: 20, bytes: 5 },
    ]);
    expect(phases[phases.length - 1]).toEqual({ kind: "processing" });
  });

  /**
   * It starts from where the server says, not from zero.
   *
   * This is what makes reopening the page continue a half-sent file rather
   * than start it again — and the browser never gets a say in it.
   */
  it("carries on from the offset the server reports", async () => {
    startAnswer = { uploadId: "u1", receivedBytes: 20, chunkBytes: 10, expiresAt: "" };
    replies = [{ kind: "ok", receivedBytes: 25, totalBytes: 25, complete: true }];

    const { handle } = run(fileOf(25));
    await handle.done;

    expect(sent).toEqual([{ offset: 20, bytes: 5 }]);
  });
});

/* -- the awkward paths ----------------------------------------------------- */

describe("when the server and the browser disagree", () => {
  /**
   * A wrong offset is an instruction, not a failure.
   *
   * The commonest thing on a bad connection: the chunk arrived, was written,
   * and the answer was lost. The browser retries from where it still thinks
   * it is; the server says where it really got to; the upload continues.
   */
  it("jumps to the offset a 409 carries, and carries on", async () => {
    replies = [
      {
        kind: "status",
        status: 409,
        body: { error: { code: "OFFSET_MISMATCH", message: "no", expectedOffset: 10 } },
      },
      { kind: "ok", receivedBytes: 20, totalBytes: 20, complete: true },
    ];

    const { handle } = run(fileOf(20));
    await handle.done;

    expect(sent).toEqual([
      { offset: 0, bytes: 10 },
      // Not offset 0 again: the server's figure won.
      { offset: 10, bytes: 10 },
    ]);
  });

  it("does not retry a refusal the server made deliberately", async () => {
    replies = [
      {
        kind: "status",
        status: 413,
        body: { error: { code: "CHUNK_TOO_LARGE", message: "too big" } },
      },
    ];

    const { handle } = run(fileOf(20));
    await expect(handle.done).rejects.toBeInstanceOf(ApiError);

    // Once. Arguing with a 413 is just a slower way of failing.
    expect(sent).toHaveLength(1);
  });
});

describe("when the connection drops", () => {
  /**
   * A dropped chunk is retried with growing waits.
   *
   * Fake timers, because the real waits are seconds and this test is about
   * the sequence rather than about waiting.
   */
  it("retries the same chunk, and reports that it is retrying", async () => {
    vi.useFakeTimers();

    replies = [
      { kind: "network" },
      { kind: "network" },
      { kind: "ok", receivedBytes: 10, totalBytes: 10, complete: true },
    ];

    const { handle, phases } = run(fileOf(10));

    await vi.advanceTimersByTimeAsync(10_000);
    await handle.done;

    // The same chunk, three times, from the same offset.
    expect(sent).toEqual([
      { offset: 0, bytes: 10 },
      { offset: 0, bytes: 10 },
      { offset: 0, bytes: 10 },
    ]);

    const retrying = phases.filter((phase) => phase.kind === "retrying");
    expect(retrying.length).toBeGreaterThanOrEqual(2);
    // Growing waits, so a long outage is not a tight loop.
    const waits = retrying.map((phase) => (phase as { inSeconds: number }).inSeconds);
    expect(waits[1]).toBeGreaterThan(waits[0]!);
  });

  /**
   * When the retries run out it pauses rather than failing.
   *
   * The distinction matters: nothing has been lost, the server still holds
   * everything sent so far, and the owner has a button rather than an
   * apology.
   */
  it("pauses after enough failures, and resumes where it left off", async () => {
    vi.useFakeTimers();

    replies = Array.from<unknown, Reply>({ length: 5 }, () => ({ kind: "network" }));

    const { handle, phases } = run(fileOf(10));
    await vi.advanceTimersByTimeAsync(60_000);

    const paused = phases.find((phase) => phase.kind === "paused");
    expect(paused).toBeDefined();
    expect((paused as { why: string }).why).toMatch(/connection/i);

    // Resuming asks the server where it got to, then carries on.
    statusAnswer = {
      upload: { originalName: "lesson.mp4", totalBytes: 10, receivedBytes: 4, lastModifiedMs: 1 },
      chunkBytes: 10,
      status: "UPLOADING",
      percent: 40,
    };
    replies = [{ kind: "ok", receivedBytes: 10, totalBytes: 10, complete: true }];

    handle.resume();
    await vi.advanceTimersByTimeAsync(1000);
    await handle.done;

    // From 4, which is what the server said — not from 0, and not from 10.
    expect(sent[sent.length - 1]).toEqual({ offset: 4, bytes: 6 });
  });
});

describe("when the line goes dead without saying so", () => {
  /**
   * A chunk that stops moving is ended and sent again.
   *
   * This is the failure a browser gives no event for: the socket is open,
   * the request is in flight, and nothing will ever arrive. There was a
   * `timeout` listener for it and nothing set `xhr.timeout`, so it could
   * not fire — the bar froze on a number with no message, no retry and
   * nothing to press, and the only way out was to reload and lose the
   * chunk.
   */
  it("gives up on a chunk that has moved nothing for a minute, and retries it", async () => {
    vi.useFakeTimers();

    replies = [
      { kind: "silent" },
      { kind: "ok", receivedBytes: 10, totalBytes: 10, complete: true },
    ];

    const { handle, phases } = run(fileOf(10));

    // Just under the minute: still waiting, because a lift or a cell
    // handover is allowed to swallow thirty seconds.
    await vi.advanceTimersByTimeAsync(59_000);
    expect(sent).toHaveLength(1);
    expect(phases.some((phase) => phase.kind === "retrying")).toBe(false);

    await vi.advanceTimersByTimeAsync(10_000);
    await handle.done;

    // Sent again, from the same offset, as a network failure — not paused
    // and not cancelled.
    expect(sent).toEqual([
      { offset: 0, bytes: 10 },
      { offset: 0, bytes: 10 },
    ]);
    expect(phases.some((phase) => phase.kind === "retrying")).toBe(true);
    expect(phases.some((phase) => phase.kind === "paused")).toBe(false);
  });

  /**
   * A slow chunk is not a stalled one.
   *
   * 8 MB on a bad evening is legitimately twenty minutes, and `xhr.timeout`
   * would have ended it at whatever number was written there. The clock is
   * restarted by every byte, so a line that is merely slow never reaches
   * the end of it.
   */
  it("lets a chunk take as long as it likes while bytes are still moving", async () => {
    vi.useFakeTimers();

    // Dripping: a tenth of the chunk every fifty seconds, for ten minutes.
    const drip = installDrippingXhr();
    const { handle } = run(fileOf(10));

    for (let step = 0; step < 10; step += 1) {
      await vi.advanceTimersByTimeAsync(50_000);
      drip.move();
    }
    drip.answer();
    await vi.advanceTimersByTimeAsync(1000);
    await handle.done;

    // Ten minutes, one chunk, no retry.
    expect(sent).toHaveLength(1);
  });

  /**
   * Waiting for the answer gets its own, longer limit.
   *
   * The bytes are on the server and it is writing 8 MB to disk and syncing
   * them before it answers. Measuring that against the sending clock would
   * abandon chunks that were about to succeed — and abandoning one after it
   * lands is the expensive kind of wrong.
   */
  it("waits longer than a minute for the answer once the bytes are out", async () => {
    vi.useFakeTimers();

    replies = [
      { kind: "noAnswer" },
      { kind: "ok", receivedBytes: 10, totalBytes: 10, complete: true },
    ];

    const { handle } = run(fileOf(10));

    // Two minutes after the last byte: still waiting.
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sent).toHaveLength(1);

    // Past five, it gives up and sends it again.
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    await handle.done;
    expect(sent).toHaveLength(2);
  });
});

describe("when the session expires mid-upload", () => {
  /**
   * A 401 refreshes once and sends the same chunk again.
   *
   * The owner's access token lasts fifteen minutes and a video upload lasts
   * hours. Without this, every long upload ends at a sign-in screen.
   */
  it("refreshes once and repeats the chunk", async () => {
    replies = [
      {
        kind: "status",
        status: 401,
        body: { error: { code: "UNAUTHENTICATED", message: "sign in" } },
      },
      { kind: "ok", receivedBytes: 10, totalBytes: 10, complete: true },
    ];

    const { handle } = run(fileOf(10));
    await handle.done;

    expect(refreshes).toBe(1);
    expect(sent).toEqual([
      { offset: 0, bytes: 10 },
      { offset: 0, bytes: 10 },
    ]);
  });

  /** Once, not per attempt: a fresh token that is still refused is the end. */
  it("gives up when a fresh token is refused too", async () => {
    replies = [
      {
        kind: "status",
        status: 401,
        body: { error: { code: "UNAUTHENTICATED", message: "sign in" } },
      },
      {
        kind: "status",
        status: 401,
        body: { error: { code: "UNAUTHENTICATED", message: "sign in" } },
      },
    ];

    const { handle } = run(fileOf(10));
    await expect(handle.done).rejects.toBeInstanceOf(ApiError);

    expect(refreshes).toBe(1);
  });
});

describe("cancelling", () => {
  it("stops sending and rejects", async () => {
    replies = [
      { kind: "ok", receivedBytes: 10, totalBytes: 100, complete: false },
      { kind: "ok", receivedBytes: 20, totalBytes: 100, complete: false },
    ];

    const { handle } = run(fileOf(100));
    // Let it get going, then stop it.
    await Promise.resolve();
    handle.cancel();

    await expect(handle.done).rejects.toMatchObject({ code: "CANCELLED" });
    expect(sent.length).toBeLessThan(10);
  });
});

/* -- the provider's one job ------------------------------------------------ */

describe("telling the page that something moved", () => {
  /**
   * Every change reaches whoever is watching, as a new context value.
   *
   * The handles are mutated in place, so nothing about them changes
   * identity. The provider's answer is a counter that gives the context
   * value a new identity on every change — and the browser walk showed what
   * happens without it, and that re-rendering the provider alone is not
   * enough: the card sat at "0%" with no speed and no time left for a whole
   * 326 MB upload while the chunks went up perfectly behind it.
   *
   * Tested here on the engine's own promise: every announcement is a
   * distinct call, so a card wired to them has something to react to.
   */
  it("announces every step, not only the first and the last", async () => {
    replies = [
      { kind: "ok", receivedBytes: 10, totalBytes: 30, complete: false },
      { kind: "ok", receivedBytes: 20, totalBytes: 30, complete: false },
      { kind: "ok", receivedBytes: 30, totalBytes: 30, complete: true },
    ];

    const seen: UploadPhase[] = [];
    const handle = uploadVideo({
      lessonId: "les_1",
      file: fileOf(30),
      onChange: (h) => seen.push(h.phase),
      words,
    });
    await handle.done;

    // One for starting, one per chunk, one for processing: a card that redraws
    // only on the first and last would show 0% for the whole upload.
    expect(seen.length).toBeGreaterThanOrEqual(4);

    const sending = seen.filter((phase) => phase.kind === "sending");
    const sentBytes = sending.map((phase) => (phase as { sentBytes: number }).sentBytes);

    // It reports twice per chunk — once as the bytes leave, once when the
    // server confirms them — so the figures repeat, and never go backwards.
    expect([...new Set(sentBytes)]).toEqual([0, 10, 20, 30]);
    for (let at = 1; at < sentBytes.length; at += 1) {
      expect(sentBytes[at]!).toBeGreaterThanOrEqual(sentBytes[at - 1]!);
    }
  });

  /** And the handle it hands over is the same object each time. */
  it("hands over the same handle, which is why identity cannot be the signal", async () => {
    replies = [{ kind: "ok", receivedBytes: 10, totalBytes: 10, complete: true }];

    const handles: unknown[] = [];
    const handle = uploadVideo({
      lessonId: "les_1",
      file: fileOf(10),
      onChange: (h) => handles.push(h),
      words,
    });
    await handle.done;

    expect(new Set(handles).size).toBe(1);
    expect(handles[0]).toBe(handle);
  });
});

/* -- the small functions the card reads ------------------------------------ */

describe("what the card shows", () => {
  it("writes sizes in units a video is measured in", () => {
    expect(videoSize(900 * 1024)).toBe("900 KB");
    expect(videoSize(40 * 1024 * 1024)).toBe("40 MB");
    expect(videoSize(1.25 * 1024 * 1024 * 1024)).toBe("1.3 GB");
  });

  it("writes speeds, and nothing before there is enough to judge by", () => {
    expect(uploadSpeed(null)).toBe("");
    expect(uploadSpeed(0)).toBe("");
    expect(uploadSpeed(512 * 1024)).toBe("512 KB/s");
    expect(uploadSpeed(2.5 * 1024 * 1024)).toBe("2.5 MB/s");
  });

  /**
   * The time left is vague on purpose.
   *
   * A precise figure from a number that moves this much is a promise the
   * connection will break, and "7 minutes" ticking up to 9 reads worse than
   * "about 10 minutes" standing still.
   */
  it("rounds the time left, and says nothing when it cannot tell", () => {
    expect(timeLeft(0, 1000, null, words)).toBe("");
    expect(timeLeft(900, 1000, 100, words)).toBe("less than a minute left");
    expect(timeLeft(0, 600, 1, words)).toBe("about 10 minutes left");
    expect(timeLeft(0, 7200, 1, words)).toBe("about 2 hours left");
  });

  /**
   * Never less than what is actually left.
   *
   * Eighty minutes used to come back as "about 1 hour", because the hours
   * were rounded to the nearest one. The owner plans the rest of the
   * evening around that figure, so under is a broken promise where over is
   * a pleasant surprise. Everything rounds up now.
   */
  it("never says less time than is left", () => {
    const minute = 60;
    // 80 minutes: minutes, because they run to two hours, and not "1 hour".
    expect(timeLeft(0, 80 * minute, 1, words)).toBe("about 80 minutes left");
    // Just over two hours rounds up to three, not down to two.
    expect(timeLeft(0, 125 * minute, 1, words)).toBe("about 3 hours left");
    // And an exact figure stays exact.
    expect(timeLeft(0, 180 * minute, 1, words)).toBe("about 3 hours left");
    // Seconds round up to the minute, never down.
    expect(timeLeft(0, 61, 1, words)).toBe("about 2 minutes left");
  });

  /**
   * The other wait, which is the long one.
   *
   * Preparing a one-hour lesson is the better part of an hour, and the card
   * used to show a bare percentage for all of it. The figure is worked out
   * from how long the encode has been going and how far it has got, because
   * there is no constant that would be right: an hour of film is not a fixed
   * amount of work.
   */
  it("works out the time left while the server prepares a video", () => {
    const minutes = (n: number) => n * 60;

    // Ten minutes in and a tenth done: ninety minutes to go.
    expect(prepareTimeLeft(10, minutes(10), words)).toBe("about 90 minutes left");
    // Half an hour in and three-quarters done: ten minutes to go.
    expect(prepareTimeLeft(75, minutes(30), words)).toBe("about 10 minutes left");
    expect(prepareTimeLeft(99, minutes(30), words)).toBe("less than a minute left");
  });

  /**
   * The elapsed time is the server's, not this machine's.
   *
   * It used to be a start time that the browser subtracted from its own
   * clock. A laptop five minutes fast then reported five minutes of
   * encoding that had not happened — and an estimate built on it — and one
   * set wrongly by an hour showed nothing at all. A duration has no such
   * failure: both ends measure with the server's clock.
   */
  it("does not read the browser's clock", () => {
    const realNow = Date.now;
    try {
      // An hour out, in both directions. Neither may change the answer.
      for (const skew of [-3_600_000, 0, 3_600_000]) {
        Date.now = () => realNow() + skew;
        expect(prepareTimeLeft(25, 600, words)).toBe("about 30 minutes left");
      }
    } finally {
      Date.now = realNow;
    }
  });

  /**
   * And says nothing rather than something wrong.
   *
   * The first poll of an encode is one reading of a bar that has barely
   * moved, and extrapolating from it gives "about four hours left" — false,
   * and the most discouraging thing the card could say. Silence for the
   * first few per cent is the honest answer.
   */
  it("says nothing about the time left until it can tell", () => {
    expect(prepareTimeLeft(null, 600, words)).toBe("");
    expect(prepareTimeLeft(40, null, words)).toBe("");
    expect(prepareTimeLeft(40, Number.NaN, words)).toBe("");
    // Too early to tell: barely started, or barely moved.
    expect(prepareTimeLeft(40, 5, words)).toBe("");
    expect(prepareTimeLeft(1, 600, words)).toBe("");
    // And nothing once it is finished.
    expect(prepareTimeLeft(100, 600, words)).toBe("");
  });

  /**
   * The same file, or a different one.
   *
   * A browser cannot read a file's contents without permission and cannot be
   * asked "is this the one you had", so name, size and modified time are
   * what there is — and together they catch picking the wrong take of the
   * same lecture, which would otherwise be appended to the right one and
   * produce something unplayable an hour later.
   */
  it("recognises the file an upload was started with", () => {
    const upload = { originalName: "lesson.mp4", totalBytes: 100, lastModifiedMs: 42 };

    expect(sameFile({ name: "lesson.mp4", size: 100, lastModified: 42 }, upload)).toBe(true);
    expect(sameFile({ name: "other.mp4", size: 100, lastModified: 42 }, upload)).toBe(false);
    expect(sameFile({ name: "lesson.mp4", size: 999, lastModified: 42 }, upload)).toBe(false);
    expect(sameFile({ name: "lesson.mp4", size: 100, lastModified: 99 }, upload)).toBe(false);
  });

  it("accepts a file when the server kept no modified time", () => {
    const upload = { originalName: "lesson.mp4", totalBytes: 100, lastModifiedMs: null };
    expect(sameFile({ name: "lesson.mp4", size: 100, lastModified: 7 }, upload)).toBe(true);
  });

  it("names the rule that was broken, rather than saying it did not work", () => {
    const say = (code: string, status = 400) =>
      describeVideoUploadFailure(
        new ApiError(status, code, "server words"),
        "lesson.mp4",
        words.failures,
      );

    expect(say("VIDEO_TOOLS_MISSING")).toMatch(/ffmpeg is not installed/);
    expect(say("VIDEO_TYPE_REFUSED")).toMatch(/MP4, MOV, M4V, WebM or MKV/);
    expect(say("NOT_A_VIDEO")).toMatch(/may be damaged/);
    expect(say("VIDEO_CHECK_FAILED", 503)).toMatch(/Nothing has been lost/);
    expect(say("UPLOAD_IN_PROGRESS")).toMatch(/Cancel that one first/);
    expect(say("LESSON_NOT_FOUND")).toMatch(/no longer there/);
    // A server that did not answer is a different thing from one that did.
    expect(say("UNKNOWN", 0)).toMatch(/didn’t answer/);
  });

  /**
   * "Could not be checked" and "is not a video" are opposite answers.
   *
   * One means the file is fine as far as anybody knows and every byte of it
   * is still on the server; the other means those bytes are of no use to
   * anyone. Told the wrong one, an owner re-sends nine gigabytes they did not
   * need to, or throws away a file that was never the problem.
   */
  it("tells a video it could not check apart from one that is not a video", () => {
    const checked = describeVideoUploadFailure(
      new ApiError(503, "VIDEO_CHECK_FAILED", "server words"),
      "lesson.mp4",
      words.failures,
    );

    expect(checked).toContain("lesson.mp4");
    expect(checked).toMatch(/whole file is on the server/);
    expect(checked).toMatch(/few minutes/);
    // Nothing that suggests the file is to blame.
    expect(checked).not.toMatch(/damaged/);
  });

  it("passes the server's own words through for the ones it writes best", () => {
    const tooBig = new ApiError(413, "VIDEO_TOO_LARGE", "That video is larger than 10 GB.");
    expect(describeVideoUploadFailure(tooBig, "lesson.mp4", words.failures)).toBe(
      "That video is larger than 10 GB.",
    );
  });
});
