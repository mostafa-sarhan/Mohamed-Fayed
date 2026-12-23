/**
 * How long a request may take.
 *
 * Node's default `requestTimeout` is five minutes from the first byte of a
 * request to the last, which is generous for an API call and simply wrong
 * for this server: a 200 MB lesson file needs longer than that on anything
 * under 6 Mbit up, and a lesson video needs far longer. Worse, it does not
 * refuse politely — the socket is destroyed mid-body, so the owner watches
 * an upload die at 80% with no explanation and watches it die at 80% again
 * when they retry.
 *
 * Tested over a real socket with very small numbers, because a test that
 * waits an hour to prove an hour-long timeout is a test nobody runs. The
 * values the server actually uses are asserted separately, against the
 * constants, so that both halves are covered: the shape works, and the
 * shape is configured with the right figures.
 */
import { createServer, request as httpRequest, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import {
  HEADERS_TIMEOUT_MS,
  KEEP_ALIVE_TIMEOUT_MS,
  SOCKET_IDLE_TIMEOUT_MS,
  VIDEO_REQUEST_TIMEOUT_MS,
} from "../src/config/timeouts.js";

let server: Server | null = null;

afterEach(async () => {
  if (server !== null) {
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = null;
  }
});

/**
 * A bare server with the same shape as the real one and far smaller clocks.
 *
 * Deliberately not the application: this is about the HTTP server's own
 * timers, which sit underneath every route, and standing the whole app up
 * would add a database and a guard to a test about sockets.
 */
function standUp(timeouts: {
  requestTimeout: number;
  headersTimeout: number;
  idleTimeout: number;
}): Promise<number> {
  return new Promise<number>((resolve) => {
    /*
     * `connectionsCheckingInterval` is why this is spelled out.
     *
     * Node does not arm a timer per request: it sweeps open connections on
     * an interval, which defaults to 30 seconds. With the default, a
     * 700 ms request timeout is still 700 ms — but it is not *noticed* for
     * up to half a minute, and a test with small numbers would conclude
     * the timeout does not work. Sweeping every 50 ms makes the behaviour
     * observable without changing it. The real server keeps the default,
     * which is right for an hour-long ceiling.
     */
    server = createServer(
      {
        connectionsCheckingInterval: 50,
        requestTimeout: timeouts.requestTimeout,
        headersTimeout: timeouts.headersTimeout,
      },
      (req, res) => {
      // Read the whole body, then answer. The same shape as an upload.
        req.on("data", () => undefined);
        req.on("end", () => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end('{"ok":true}');
        });
      },
    );

    server.setTimeout(timeouts.idleTimeout);

    server.listen(0, "127.0.0.1", () => {
      resolve((server!.address() as { port: number }).port);
    });
  });
}

type Attempt = { status: number | null; failed: boolean };

/**
 * Sends a chunked body slowly, with a gap between pieces.
 *
 * `pieces` × `gapMs` is how long the whole request takes, so one call covers
 * both "slow but moving" and "stopped" depending on which clock is smaller.
 */
function trickle(port: number, pieces: number, gapMs: number): Promise<Attempt> {
  return new Promise<Attempt>((resolve) => {
    let settled = false;
    const finish = (attempt: Attempt) => {
      if (settled) return;
      settled = true;
      resolve(attempt);
    };

    const call = httpRequest(
      {
        host: "127.0.0.1",
        port,
        method: "POST",
        path: "/",
        headers: { "Content-Type": "application/octet-stream", "Transfer-Encoding": "chunked" },
      },
      (res) => {
        res.resume();
        res.on("end", () => {
          finish({ status: res.statusCode ?? null, failed: false });
        });
      },
    );

    call.on("error", () => {
      finish({ status: null, failed: true });
    });

    let sent = 0;
    const next = () => {
      if (settled) return;
      if (sent >= pieces) {
        call.end();
        return;
      }
      sent += 1;
      call.write(Buffer.alloc(16), () => {
        setTimeout(next, gapMs);
      });
    };
    next();
  });
}

describe("the server's clocks", () => {
  /**
   * A slow upload is not a stuck one.
   *
   * Bytes arriving steadily but slowly must be allowed to keep arriving:
   * this is what the five-minute default got wrong, and it is the whole
   * reason the request timeout is an hour.
   */
  it("lets a slow but steady request finish", async () => {
    const port = await standUp({
      requestTimeout: 4000,
      headersTimeout: 2000,
      idleTimeout: 1500,
    });

    // Eight pieces 150 ms apart: 1.2 s in total, never more than 150 ms
    // without a byte. Inside every clock.
    const result = await trickle(port, 8, 150);

    expect(result.failed).toBe(false);
    expect(result.status).toBe(200);
  });

  /**
   * A request that goes on past the ceiling is cut, however steadily its
   * bytes arrive.
   *
   * The hour is a ceiling on one upload holding a connection, not a guess
   * at anybody's speed — without it a client that drips a byte a second
   * holds a socket for ever and the idle timeout never fires.
   */
  it("cuts a request that outlives the whole-request timeout", async () => {
    const port = await standUp({
      requestTimeout: 700,
      // Must be no larger than the request timeout: Node refuses the
      // combination outright when both are given to `createServer`, and
      // setting them as properties afterwards silently stops the request
      // timeout firing at all. That is worth knowing, and is asserted
      // against the real figures below.
      headersTimeout: 500,
      idleTimeout: 5000,
    });

    // Six pieces 200 ms apart is 1.2 s: never idle, but past the ceiling.
    const result = await trickle(port, 6, 200);

    expect(result.status).not.toBe(200);
  });

  /**
   * A connection that stops sending is dropped, long before the ceiling.
   *
   * This is the one that catches a laptop lid closed mid-upload: the client
   * is gone but the socket is still open, and without this the server sits
   * on it for the rest of the hour.
   */
  it("drops a connection that goes quiet", async () => {
    const port = await standUp({
      requestTimeout: 10_000,
      headersTimeout: 5000,
      idleTimeout: 600,
    });

    // One piece, then a gap far longer than the idle timeout.
    const result = await trickle(port, 2, 1500);

    expect(result.status).not.toBe(200);
  });
});

describe("the figures the server runs with", () => {
  /**
   * An hour for a whole request.
   *
   * Sized for a lesson video rather than for an API call: at 5 Mbit up, an
   * hour is about 2 GB, which is the shape of file this is for.
   */
  it("allows an hour for one request", () => {
    expect(VIDEO_REQUEST_TIMEOUT_MS).toBe(60 * 60 * 1000);
  });

  /**
   * Headers arrive at once or the caller is not a browser.
   *
   * And it must be no larger than the request timeout. Node enforces that
   * when both are passed to `createServer` and does not when they are set
   * as properties afterwards — where getting it the wrong way round stops
   * the request timeout firing at all, silently. Which is how the two
   * figures ended up asserted against each other here.
   */
  it("keeps the headers timeout short, and within the request timeout", () => {
    expect(HEADERS_TIMEOUT_MS).toBeLessThanOrEqual(60 * 1000);
    expect(HEADERS_TIMEOUT_MS).toBeLessThanOrEqual(VIDEO_REQUEST_TIMEOUT_MS);
  });

  /** Two minutes of nothing at all, as the brief asks. */
  it("drops a silent connection after two minutes", () => {
    expect(SOCKET_IDLE_TIMEOUT_MS).toBe(2 * 60 * 1000);
    expect(SOCKET_IDLE_TIMEOUT_MS).toBeLessThan(VIDEO_REQUEST_TIMEOUT_MS);
  });

  /**
   * An idle keep-alive connection goes before an active one does.
   *
   * A connection between requests is cheap to re-establish and expensive to
   * leak, so it must not outlive the clock that catches a dead one.
   */
  it("expires an idle keep-alive connection before the idle timeout", () => {
    expect(KEEP_ALIVE_TIMEOUT_MS).toBeLessThan(SOCKET_IDLE_TIMEOUT_MS);
  });
});
