import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import {
  HEADERS_TIMEOUT_MS,
  KEEP_ALIVE_TIMEOUT_MS,
  SOCKET_IDLE_TIMEOUT_MS,
  VIDEO_REQUEST_TIMEOUT_MS,
} from "./config/timeouts.js";
import { prepareStorage, sweepTempFiles } from "./lib/storage.js";
import { sweepVideoKeys } from "./lib/video-storage.js";
import { checkVideoTools, reportVideoTools } from "./lib/video-tools.js";
import { sweepExpiredUploads } from "./modules/admin/video.service.js";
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
 * The key sweep has no grace period, unlike the upload sweep. A plain video
 * key exists on disk only while one ffmpeg process runs; if this line is
 * executing, none of ours is, so every key file there belongs to a run that
 * died and every one of them is a secret sitting in the open.
 */
const tools = await checkVideoTools();
reportVideoTools(tools);

void sweepVideoKeys().catch((failure: unknown) => {
  console.error("Could not clear old video keys:", failure);
});
void sweepExpiredUploads().catch((failure: unknown) => {
  console.error("Could not sweep expired video uploads:", failure);
});

startVideoWorker();

const server = app.listen(env.PORT, () => {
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

// Not async: it hands the rest of the work to server.close's callback and
// returns straight away.
function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down.`);
  // The worker is told to stop first. A job in flight is abandoned rather
  // than waited for — an encode can be hours — and the next start finds it
  // without a heartbeat and queues it again.
  void stopVideoWorker();
  server.close(() => void prisma.$disconnect().then(() => process.exit(0)));
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
