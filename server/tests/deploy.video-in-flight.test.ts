/**
 * The question a deploy asks before it touches anything: is a video in the
 * middle of something?
 *
 * The query itself lives in `deploy/server/video-in-flight.sql` and is run
 * against the real database over SSH. What is tested here is the rule it
 * encodes, against the same Postgres the rest of the suite uses, because the
 * rule is the part that can be wrong in a way nobody notices until a deploy
 * has cut an upload off at 80%.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { resetDatabase } from "./setup/helpers.js";

const QUERY = join(import.meta.dirname, "..", "..", "deploy", "server", "video-in-flight.sql");

/**
 * The same SQL the deploy sends, with psql's own lines taken out.
 *
 * `\pset` and `\pset`-like backslash commands are psql's, not Postgres's,
 * and the driver would choke on them. Everything that decides *which rows
 * come back* is SQL and is kept.
 */
function theQuery(): string {
  return readFileSync(QUERY, "utf8")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("\\"))
    .join("\n")
    .replace(/pg_temp\./gu, "in_flight_");
}

type Row = { kind: string; which: string; far: string; since: string };

/**
 * The deploy's own query, run here.
 *
 * `pg_temp` is per-connection and Prisma's pool hands out whichever
 * connection is free, so the two helpers are made under ordinary names in
 * the public schema instead. Nothing else about the SQL is touched: the
 * clock it reads and the rows it chooses are the ones that will run on the
 * server, which is the whole point of reading the file rather than
 * copying it.
 */
async function inFlight(): Promise<Row[]> {
  const sql = theQuery();
  for (const statement of sql.split(/;\s*(?=CREATE|SELECT|--)/u)) {
    if (/CREATE OR REPLACE FUNCTION/u.test(statement)) {
      await prisma.$executeRawUnsafe(`${statement};`);
    }
  }
  const query = sql
    .replace(/CREATE OR REPLACE FUNCTION[\s\S]*?LANGUAGE sql (?:IMMUTABLE|STABLE);/gu, "")
    .trim();
  return prisma.$queryRawUnsafe<Row[]>(query);
}

/** A course with one lesson, and an asset ready to hang work off. */
async function aLesson(id: string, title: string): Promise<string> {
  const owner = await prisma.user.upsert({
    where: { email: "owner@in-flight.test" },
    update: {},
    create: { email: "owner@in-flight.test", passwordHash: "x", role: "OWNER" },
  });
  const course = await prisma.course.upsert({
    where: { slug: "in-flight" },
    update: {},
    create: { slug: "in-flight", title: "Course", priceCents: 100 },
  });
  const unit = await prisma.module.upsert({
    where: { id: "in-flight-module" },
    update: {},
    create: { id: "in-flight-module", courseId: course.id, title: "Module", position: 1 },
  });
  const lesson = await prisma.lesson.create({
    data: { id, moduleId: unit.id, title, position: Math.floor(Math.random() * 1000) },
  });
  await prisma.asset.create({
    data: {
      id: `asset-${id}`,
      kind: "VIDEO",
      storageKey: `key-${id}`,
      originalName: "film.mp4",
      mimeType: "video/mp4",
      sizeBytes: BigInt(1000),
      uploadedById: owner.id,
      status: "UPLOADING",
    },
  });
  return lesson.id;
}

const MINUTE = 60 * 1000;

beforeEach(async () => {
  await resetDatabase();
});

describe("what counts as a video in flight", () => {
  it("says nothing at all when the machine is idle", async () => {
    expect(await inFlight()).toEqual([]);
  });

  it("names the lesson being uploaded, and how far it has got", async () => {
    await aLesson("l-up", "01-GETTING CLIENTS");
    await prisma.videoUpload.create({
      data: {
        lessonId: "l-up",
        assetId: "asset-l-up",
        originalName: "film.mp4",
        totalBytes: BigInt(1000),
        receivedBytes: BigInt(300),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * MINUTE),
      },
    });

    const rows = await inFlight();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("uploading");
    expect(rows[0]?.which).toBe("01-GETTING CLIENTS");
    expect(rows[0]?.far).toBe("30%");
  });

  /**
   * The grace period, and the whole reason there is one.
   *
   * Closing the tab is how an upload is abandoned, and nothing tells the
   * server it happened. Without this, one closed tab would stand in the way
   * of every deploy until the seven-day sweep came round.
   */
  it("lets an upload nobody has fed for an hour out of the way", async () => {
    await aLesson("l-old", "A lesson nobody came back to");
    await prisma.videoUpload.create({
      data: {
        lessonId: "l-old",
        assetId: "asset-l-old",
        originalName: "film.mp4",
        totalBytes: BigInt(1000),
        receivedBytes: BigInt(10),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * MINUTE),
      },
    });
    // Postgres sets updatedAt on write, so it is moved back afterwards.
    await prisma.$executeRaw`UPDATE "VideoUpload" SET "updatedAt" = now() - interval '3 hours'`;

    expect(await inFlight()).toEqual([]);
  });

  /** Fifty-nine minutes is still somebody at their desk. */
  it("still counts an upload fed within the hour", async () => {
    await aLesson("l-slow", "A big file on a slow line");
    await prisma.videoUpload.create({
      data: {
        lessonId: "l-slow",
        assetId: "asset-l-slow",
        originalName: "film.mp4",
        totalBytes: BigInt(1000),
        receivedBytes: BigInt(900),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * MINUTE),
      },
    });
    await prisma.$executeRaw`UPDATE "VideoUpload" SET "updatedAt" = now() - interval '59 minutes'`;

    const rows = await inFlight();
    expect(rows.map((row) => row.kind)).toEqual(["uploading"]);
    expect(rows[0]?.far).toBe("90%");
  });

  it("names a film waiting its turn", async () => {
    await aLesson("l-q", "Lesson waiting its turn");
    await prisma.videoJob.create({
      data: { assetId: "asset-l-q", kind: "LESSON", lessonId: "l-q", status: "QUEUED" },
    });

    const rows = await inFlight();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("waiting");
    expect(rows[0]?.which).toBe("Lesson waiting its turn");
  });

  it("names a film being prepared, and how far through it is", async () => {
    await aLesson("l-r", "Lesson being prepared");
    await prisma.videoJob.create({
      data: {
        assetId: "asset-l-r",
        kind: "LESSON",
        lessonId: "l-r",
        status: "RUNNING",
        progress: 62,
      },
    });

    const rows = await inFlight();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("preparing");
    expect(rows[0]?.far).toBe("62%");
  });

  /**
   * A job with no lesson is still work.
   *
   * The home page's own films and its trailer go through the same queue and
   * have no lesson to name. They must still stop a deploy — forty minutes is
   * forty minutes — so they are named for what they are.
   */
  it("counts a home page film, which has no lesson", async () => {
    await aLesson("l-home", "unused");
    await prisma.videoJob.create({
      data: { assetId: "asset-l-home", kind: "HOME_FILM", lessonId: null, status: "RUNNING" },
    });

    const rows = await inFlight();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.which).toBe("(a home page film)");
  });

  /** Finished and failed work is not in flight, and holds nothing up. */
  it("ignores films that are done or have given up", async () => {
    await aLesson("l-done", "Finished");
    await aLesson("l-failed", "Gave up");
    await prisma.videoJob.create({
      data: { assetId: "asset-l-done", kind: "LESSON", lessonId: "l-done", status: "DONE" },
    });
    await prisma.videoJob.create({
      data: { assetId: "asset-l-failed", kind: "LESSON", lessonId: "l-failed", status: "FAILED" },
    });

    expect(await inFlight()).toEqual([]);
  });

  /** All three at once, which is the morning this is really for. */
  it("lists everything in flight together", async () => {
    await aLesson("l-a", "Being uploaded");
    await aLesson("l-b", "Waiting");
    await aLesson("l-c", "Preparing");
    await prisma.videoUpload.create({
      data: {
        lessonId: "l-a",
        assetId: "asset-l-a",
        originalName: "film.mp4",
        totalBytes: BigInt(4),
        receivedBytes: BigInt(1),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * MINUTE),
      },
    });
    await prisma.videoJob.create({
      data: { assetId: "asset-l-b", kind: "LESSON", lessonId: "l-b", status: "QUEUED" },
    });
    await prisma.videoJob.create({
      data: { assetId: "asset-l-c", kind: "LESSON", lessonId: "l-c", status: "RUNNING" },
    });

    const rows = await inFlight();
    expect(rows.map((row) => row.kind).sort()).toEqual(["preparing", "uploading", "waiting"]);
  });
});
