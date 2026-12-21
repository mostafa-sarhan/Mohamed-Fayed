import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";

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
