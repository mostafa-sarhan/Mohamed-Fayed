/**
 * Noticing an account collecting the course's film keys.
 *
 * A player asks for one key per lesson, as the student reaches it. An
 * account that asks for most of the course inside a few minutes is not
 * watching anything — nobody watches forty lessons in five minutes — it is
 * something walking the lesson list and keeping the keys, which is the first
 * half of decrypting the films offline.
 *
 * Everything here is a note for the owner. Nothing blocks, signs out or
 * limits anybody: the pattern has honest causes, and being wrong about a
 * paying student costs far more than the owner reading a quiet line on a
 * page. The rate limit on the route is a separate thing and stays as it is.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { sqlTime } from "../time/sql.js";

/** How far back "within a few minutes" reaches. */
export const KEY_RUSH_WINDOW_MS = 10 * 60 * 1000;

/**
 * The share of the course's lessons that makes a rush.
 *
 * Two thirds, not all of it: somebody collecting keys has no reason to stop
 * at the end, but a script that fails on a few lessons, or a course where
 * some lessons have no film yet, would slip under a rule that asked for
 * every one.
 */
export const KEY_RUSH_SHARE = 2 / 3;

/**
 * And a floor, so a short course cannot raise a note on ordinary watching.
 *
 * On a three-lesson course two thirds is two lessons, which is an evening.
 * Below this many distinct lessons in the window there is nothing to see
 * whatever the share says.
 */
export const KEY_RUSH_FLOOR = 8;

/**
 * Records a request. Never the key, only which lesson and when.
 *
 * Failure is swallowed: this is a note for the owner, and a student watching
 * a lesson he paid for must not be refused his film because a log row would
 * not write.
 */
export async function recordKeyRequest(userId: string, lessonId: string): Promise<void> {
  try {
    await prisma.videoKeyRequest.create({ data: { userId, lessonId } });
  } catch (failure: unknown) {
    console.error("Could not record a video key request:", failure);
  }
}

export type KeyRush = {
  /** Distinct lessons whose keys were asked for inside the window. */
  lessons: number;
  /** Published lessons in the course at the time of asking. */
  ofTotal: number;
  /** When the run of requests started. */
  from: Date;
  /** And when it last added to itself. */
  to: Date;
};

/**
 * Whether this student's recent key requests look like a sweep of the course.
 *
 * Distinct lessons, not requests: a dropped connection retrying the same
 * lesson thirty times is a bad network, and counting requests would make a
 * note out of it. Asking for thirty *different* lessons is the thing.
 *
 * Returns null when there is nothing to say, so the caller renders nothing
 * rather than an empty note.
 */
export async function keyRushFor(
  client: Prisma.TransactionClient,
  userId: string,
  now: Date = new Date(),
): Promise<KeyRush | null> {
  const since = new Date(now.getTime() - KEY_RUSH_WINDOW_MS);

  const [runs, ofTotal] = await Promise.all([
    client.$queryRaw<{ lessons: bigint; from: Date; to: Date }[]>`
      SELECT count(DISTINCT "lessonId") AS lessons,
             min("createdAt") AS from,
             max("createdAt") AS to
      FROM "VideoKeyRequest"
      WHERE "userId" = ${userId}
        AND "createdAt" >= ${sqlTime(since)}
    `,
    client.lesson.count({ where: { isPublished: true } }),
  ]);

  const run = runs[0];
  if (!run || run.from === null || run.to === null) return null;

  const lessons = Number(run.lessons);
  if (lessons < KEY_RUSH_FLOOR) return null;
  if (ofTotal === 0) return null;
  if (lessons < Math.ceil(ofTotal * KEY_RUSH_SHARE)) return null;

  return { lessons, ofTotal, from: run.from, to: run.to };
}

/** How long a request is kept before it is forgotten. */
export const KEY_REQUEST_KEPT_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Forgets requests older than 90 days.
 *
 * Long enough for the owner to look into something a student mentions weeks
 * after the fact, and short enough that this is not a permanent record of
 * what everybody watched and when. Run at start and then daily, like the
 * other sweeps.
 */
export async function sweepKeyRequests(now: Date = new Date()): Promise<number> {
  const { count } = await prisma.videoKeyRequest.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - KEY_REQUEST_KEPT_MS) } },
  });
  return count;
}
