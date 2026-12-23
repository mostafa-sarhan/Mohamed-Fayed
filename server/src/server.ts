import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { prepareStorage, sweepTempFiles } from "./lib/storage.js";

// The directory has to exist before the first upload, and an upload that was
// abandoned — a browser closed mid-file, a crash — leaves a temporary file
// nothing will ever claim. Both are handled once, here, rather than on every
// request. The sweep only touches files over a day old, so an upload still
// arriving when the server restarts is left alone.
await prepareStorage();
void sweepTempFiles().catch((failure: unknown) => {
  console.error("Could not sweep abandoned uploads:", failure);
});

const server = app.listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

// Not async: it hands the rest of the work to server.close's callback and
// returns straight away.
function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down.`);
  server.close(() => void prisma.$disconnect().then(() => process.exit(0)));
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
