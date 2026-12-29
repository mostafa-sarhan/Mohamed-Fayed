import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import {
  HEADERS_TIMEOUT_MS,
  KEEP_ALIVE_TIMEOUT_MS,
  SOCKET_IDLE_TIMEOUT_MS,
  VIDEO_REQUEST_TIMEOUT_MS,
} from "./config/timeouts.js";
import { prepareStorage, sweepTempFiles } from "./lib/storage/storage.js";
import { sweepKeyRequests } from "./lib/video/key-requests.js";
import { sweepVideoKeys, sweepVideoWork } from "./lib/video/video-storage.js";
import { checkVideoTools, reportVideoTools } from "./lib/video/video-tools.js";
import { sweepExpiredUploads } from "./modules/admin/services/video/index.js";
import { sweepUnusedHomeMedia } from "./modules/site/services/site-media-cleanup.js";
import { sweepPendingPayments } from "./lib/payments/sweep.js";
import { startVideoWorker, stopVideoWorker } from "./modules/video/worker.js";

// The directory has to exist before the first upload, and an upload that was
// abandoned — a browser closed mid-file, a crash — leaves a temporary file
// nothing will ever claim. Both are handled once, here, rather than on every
// request. The sweep only touches files over a day old, so an upload still
// arriving when the server restarts is left alone.
await prepareStorage();
void sweepTempFiles().catch((failure: unknown) => {
  console.error("Could not sweep abandoned uploads:", failure);
});

/*
 * Video: look for the tools, clear what a crash left, start the worker.
 *
 * The tools are looked for once rather than per request, and a missing
 * ffmpeg is reported and otherwise ignored — everything else on this server
 * works without it, and refusing to start because a video encoder is absent
 * would be a worse failure than the one being reported. The route that needs
 * it answers 503.
 *
 * The key and working-directory sweeps have no grace period, unlike the
 * upload sweep. A plain video key, and a working directory, exist on disk
 * only while one ffmpeg process runs; if this line is executing, none of ours
 * is — so every key file there belongs to a run that died and is a secret
 * sitting in the open, and every working directory there is half an encode
 * nothing will ever finish.
 *
 * Both sweeps are awaited, and that is not tidiness: the worker starts a few
 * lines down and, within a second or two, makes a working directory and
 * writes a key file. A sweep still running would delete either one underneath
 * the job that had just claimed it — these two clear their directories
 * wholesale, so anything that appears while they run is fair game to them.
 */
const tools = await checkVideoTools();
reportVideoTools(tools);

await sweepVideoKeys().catch((failure: unknown) => {
  console.error("Could not clear old video keys:", failure);
});
void sweepExpiredUploads().catch((failure: unknown) => {
  console.error("Could not sweep expired video uploads:", failure);
});

await sweepVideoWork().catch((failure: unknown) => {
  console.error("Could not clear old video working directories:", failure);
});

startVideoWorker();

/*
 * The payment net: once at start, then hourly.
 *
 * At start because the window this exists for is exactly a server that was
 * down — a delivery refused while it was restarting is the commonest way a
 * paid course stays shut. Hourly after that because nothing it does is
 * urgent: the places come back on their own, and a payment it rescues was
 * already rescued by the return page if the student was still looking.
 *
 * `unref` so the timer never holds the process open during a shutdown; the
 * interval is cleared in `finishShutdown` as well, which is what stops a
 * sweep starting while the database is being disconnected.
 */
void sweepPendingPayments().catch((failure: unknown) => {
  console.error("Could not sweep pending payments:", failure);
});

/*
 * Forgetting old key requests: once at start, then daily.
 *
 * These rows exist so the owner can be told when one account collected the
 * course's film keys in a few minutes. Ninety days is long enough to look
 * into something a student mentions weeks later, and short enough that this
 * is not a permanent record of what everybody watched and when. Daily
 * because nothing about it is urgent — a row a day late is a row.
 */
void sweepKeyRequests().catch((failure: unknown) => {
  console.error("Could not forget old video key requests:", failure);
});

const keyRequestSweep = setInterval(
  () => {
    void sweepKeyRequests().catch((failure: unknown) => {
      console.error("Could not forget old video key requests:", failure);
    });
  },
  24 * 60 * 60 * 1000,
);
keyRequestSweep.unref();

/*
 * The home page's leftovers: once at start, then daily.
 *
 * A save deletes the files it has just orphaned, so this exists for the two
 * cases a save cannot see — what was already orphaned before saves did that,
 * and bytes a worker wrote in the moment between a save and its row going.
 * Neither is urgent and both are held back forty-eight hours, which is what
 * keeps the sweep away from a film uploaded into an editor that is still
 * open.
 *
 * At start as well as daily because a server that is restarted every day
 * would otherwise never reach the interval, and because the first run is the
 * one that clears everything the old behaviour left behind.
 */
void sweepUnusedHomeMedia().catch((failure: unknown) => {
  console.error("Could not sweep the home page's unused files:", failure);
});

const homeMediaSweep = setInterval(
  () => {
    void sweepUnusedHomeMedia().catch((failure: unknown) => {
      console.error("Could not sweep the home page's unused files:", failure);
    });
  },
  24 * 60 * 60 * 1000,
);
homeMediaSweep.unref();

const paymentSweep = setInterval(
  () => {
    void sweepPendingPayments().catch((failure: unknown) => {
      console.error("Could not sweep pending payments:", failure);
    });
  },
  60 * 60 * 1000,
);
paymentSweep.unref();

const server = app.listen(env.PORT, (error) => {
  /* Express hands a failed listen to this same callback. Without this line a
     second server on a taken port said it was listening, and the first one,
     with yesterday's settings, went on answering. */
  if (error) {
    console.error(`Could not listen on port ${env.PORT}: ${error.message}`);
    process.exit(1);
  }
  console.log(`API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

/*
 * Timeouts, set for uploads rather than for ordinary requests.
 *
 * Node's default `requestTimeout` is five minutes, counted from the first
 * byte of the request to the last. That is generous for an API call and
 * completely wrong for this server: a 200 MB lesson file needs more than
 * five minutes on anything under 6 Mbit up, and a lesson video needs far
 * more. The default does not fail politely either — the socket is destroyed
 * mid-body, so the owner sees an upload die at 80% with no explanation, and
 * sees it die at 80% again when they retry.
 *
 * Three different clocks, because "slow" and "stuck" are different problems:
 *
 * - `requestTimeout`: an hour for the whole request. A ceiling on how long
 *   one upload may hold a connection, not a guess at how fast anyone's
 *   connection is.
 * - `headersTimeout`: a minute. Headers arrive in one packet or the caller
 *   is not a browser; this is the one that closes the door on a client
 *   dribbling headers to hold sockets open.
 * - the per-socket idle timeout: two minutes of *no bytes at all*. This is
 *   what catches a connection that died without telling anyone — a laptop
 *   lid closed mid-upload — which the hour-long request timeout would
 *   otherwise sit on for the rest of the hour.
 */
server.requestTimeout = VIDEO_REQUEST_TIMEOUT_MS;
server.headersTimeout = HEADERS_TIMEOUT_MS;
server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
server.setTimeout(SOCKET_IDLE_TIMEOUT_MS);

// Not async: it hands the rest of the work to a promise and returns straight
// away, because a signal handler has nobody to await it.
function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down.`);
  void finishShutdown();
}

/**
 * Stops the worker and the server together, then lets go of the database.
 *
 * Both at once rather than one after the other: `server.close` waits for the
 * requests already in flight, the worker waits for ffmpeg to exit, and there
 * is no reason for a deploy to spend the sum of the two.
 *
 * The worker being *waited for* at all is the point. It aborts the running
 * encode and gives ffmpeg a moment to go — otherwise this process exits with
 * a child of its own still running, holding a working directory and every
 * core it had, and the next server finds that job without a heartbeat and
 * starts a second encode of the same video beside the first. The job itself
 * goes back in the queue in the meantime, without spending an attempt.
 */
async function finishShutdown(): Promise<void> {
  // Before anything is closed, so no sweep starts against a database that is
  // about to be let go of.
  clearInterval(paymentSweep);
  clearInterval(keyRequestSweep);
  clearInterval(homeMediaSweep);

  await Promise.all([
    stopVideoWorker(),
    new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    }),
  ]);

  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
