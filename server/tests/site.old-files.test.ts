/**
 * What happens to a home page file once the page has stopped using it.
 *
 * Before this, nothing: `saveSite` replaced the rows and left the bytes on
 * the disk for ever, so every poster the owner ever changed his mind about
 * was still there. A lesson's video has always cleaned up after itself, and
 * these are the rules that make the home page behave the same way.
 *
 * What is being proved, in the order it matters:
 *
 * 1. **A replaced or removed file goes**, for every slot the page has — the
 *    trailer, its still, the mentor's photo, a logo and a film in the strip.
 * 2. **A file still used stays**, which is the half that can do real harm:
 *    the same film in two rows, a picture a lesson also uses, and anything
 *    at all when the save is refused.
 * 3. **The sweep** clears what a save cannot see: what was orphaned before
 *    any of this existed, and bytes no row has ever named — while leaving
 *    alone a film that is still being prepared and an upload from this
 *    morning that the owner has not saved yet.
 */

import { AssetKind, AssetStatus, VideoJobKind, VideoJobStatus } from "@prisma/client";
import { mkdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { prepareStorage, storage } from "../src/lib/storage/storage.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  sweepUnusedHomeMedia,
  UNUSED_MEDIA_TTL_MS,
} from "../src/modules/site/services/site-media-cleanup.js";
import { SITE_MEDIA_PREFIX } from "../src/modules/site/services/site-media.js";
import {
  adminCookies,
  clearFakeMailer,
  createCourse,
  createLesson,
  createModule,
  giveLessonVideo,
  resetDatabase,
  settleEmail,
  setUpOwner,
  type OwnerAccount,
} from "./setup/helpers.js";

let owner: OwnerAccount;
let jar: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  // The rows go and the bytes must go with them: the sweep looks at the disk
  // as well as at the database, so a file one test left behind would be
  // counted by the next one and the numbers below would mean nothing.
  await rm(env.STORAGE_DIR, { recursive: true, force: true });
  await prepareStorage();
  owner = await setUpOwner();
  jar = await adminCookies(owner);
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

/* -- the pieces ------------------------------------------------------------ */

/** A real 1×1 PNG, signature and all. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

type Uploaded = { assetId: string; status: AssetStatus; src: string | null };
type Site = { savedAt: string | null; home: Record<string, unknown> };

const pair = (en: string, ar: string) => ({ en, ar });

/** A tiny readable, for writing bytes straight into storage. */
const bytes = (text: string) => Readable.from([Buffer.from(text)]);

async function upload(slot: string, name: string): Promise<string> {
  const res = await request(app)
    .post(`/api/admin/site/media/${slot}`)
    .set("Cookie", jar)
    .set("X-File-Name", encodeURIComponent(name))
    .set("Content-Type", "application/octet-stream")
    .send(PNG);
  expect(res.status, `uploading ${name}`).toBe(201);
  return (res.body as Uploaded).assetId;
}

const saveHome = (body: object) =>
  request(app).put("/api/admin/site/home").set("Cookie", jar).send(body);

type FilmRow = {
  id: string | null;
  assetId: string | null;
  builtIn: string | null;
  caption: { en: string; ar: string };
  isVisible: boolean;
  isInScene: boolean;
};

/** A page that passes every rule, with whatever is being tested on it. */
function page(
  savedAt: string | null,
  over: {
    films?: unknown[];
    logos?: unknown[];
    trailerAssetId?: string | null;
    trailerPosterAssetId?: string | null;
    mentorPhotoAssetId?: string | null;
  } = {},
) {
  return {
    savedAt,
    home: {
      heroKicker: pair("A course", "كورس"),
      heroTitle: pair("Headline", "عنوان"),
      heroSubtitle: pair("", ""),
      heroCtaLabel: pair("Join", "اشترك"),
      mentorName: pair("Mohamed Fayed", "محمد فايد"),
      mentorRole: pair("", ""),
      mentorBio: pair("", ""),
      footerDescription: pair("Footer.", "تذييل."),
      galleryLead: pair("Lead.", "مقدمة."),
      audiences: [
        { heading: pair("Beginners", "المبتدئين"), body: pair("Start.", "ابدأ.") },
        { heading: pair("Designers", "المصممين"), body: pair("Further.", "أبعد.") },
      ],
      numbers: [
        { value: 150, suffix: "+", label: pair("Brands", "براند") },
        { value: 320, suffix: "+", label: pair("Projects", "مشروع") },
      ],
      trailerAssetId: over.trailerAssetId ?? null,
      trailerPosterAssetId: over.trailerPosterAssetId ?? null,
      mentorPhotoAssetId: over.mentorPhotoAssetId ?? null,
      films: over.films ?? [],
      logos: over.logos ?? [],
      questions: [],
    },
  };
}

/** Three uploaded films, marked for the scene, which every save needs. */
async function threeFilms(): Promise<FilmRow[]> {
  const films: FilmRow[] = [];
  for (const name of ["one", "two", "three"]) {
    films.push({
      id: null,
      assetId: await upload("photo", `${name}.png`),
      builtIn: null,
      caption: pair(name, name),
      isVisible: true,
      isInScene: true,
    });
  }
  return films;
}

/** The films as they now are in the database, ready to be sent back. */
async function filmsAsSaved(): Promise<FilmRow[]> {
  const rows = await prisma.showcaseItem.findMany({ orderBy: { position: "asc" } });
  return rows.map((row) => ({
    id: row.id,
    assetId: null,
    builtIn: null,
    caption: pair(row.caption ?? row.title, row.captionAr ?? row.titleAr ?? ""),
    isVisible: row.isVisible,
    isInScene: row.isInScene,
  }));
}

/** Saves three new films and hands back the page's state and their ids. */
async function startWithThreeFilms(): Promise<{ savedAt: string; films: FilmRow[] }> {
  const first = await saveHome(page(null, { films: await threeFilms() }));
  expect(first.status).toBe(200);
  return {
    savedAt: (first.body as Site).savedAt as string,
    films: await filmsAsSaved(),
  };
}

/** Where an asset's bytes are, and whether they are still there. */
async function keyOf(assetId: string): Promise<string> {
  const asset = await prisma.asset.findUniqueOrThrow({
    where: { id: assetId },
    select: { storageKey: true },
  });
  return asset.storageKey;
}

const onDisk = async (key: string): Promise<boolean> => (await storage.size(key)) !== null;

/**
 * A film as the worker leaves it: a loop and a still, both under site-media.
 *
 * Built by hand rather than by uploading one, because encoding a real film
 * needs ffmpeg and takes seconds, and what is being tested here is what
 * happens to the two files afterwards. The shape is exactly what
 * `publishHomeFilm` writes — the same keys, the same statuses, the job row
 * left behind as DONE.
 */
async function readyFilm(kind: VideoJobKind): Promise<{
  id: string;
  key: string;
  posterKey: string;
}> {
  const loop = await storage.write(bytes("a loop"), { prefix: SITE_MEDIA_PREFIX, maxBytes: 999 });
  const still = await storage.write(bytes("a still"), { prefix: SITE_MEDIA_PREFIX, maxBytes: 999 });

  const asset = await prisma.asset.create({
    data: {
      kind: AssetKind.VIDEO,
      storageKey: loop.key,
      posterKey: still.key,
      originalName: `${kind === VideoJobKind.HOME_TRAILER ? "trailer" : "film"}.mp4`,
      mimeType: "video/mp4",
      sizeBytes: BigInt(loop.sizeBytes),
      status: AssetStatus.READY,
      uploadedById: owner.user.id,
      videoJob: { create: { kind, status: VideoJobStatus.DONE, progress: 100 } },
    },
  });

  return { id: asset.id, key: loop.key, posterKey: still.key };
}

/** A film a moment after it was sent: an original on disk, and a job. */
async function filmBeingPrepared(
  kind: VideoJobKind,
  status: VideoJobStatus = VideoJobStatus.QUEUED,
) {
  const key = `video-partials/${Math.random().toString(36).slice(2)}`;
  const path = resolve(env.STORAGE_DIR, key);
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, "a film");

  const asset = await prisma.asset.create({
    data: {
      kind: AssetKind.VIDEO,
      storageKey: key,
      originalName: "trailer.mp4",
      mimeType: "video/mp4",
      sizeBytes: BigInt(6),
      status: AssetStatus.PROCESSING,
      uploadedById: owner.user.id,
      videoJob: { create: { kind, status, progress: 40 } },
    },
  });

  return { asset, key };
}

/**
 * Puts a row and its bytes back in time, so a sweep will consider them.
 *
 * Through Prisma rather than raw SQL. `createdAt` is a timestamp without a
 * zone, and a `Date` bound into raw SQL is written as the machine's local
 * clock and read back as UTC — two hours out in Cairo, which is enough to
 * put a row that should be two days old back inside the window.
 */
async function age(assetId: string, byMs = UNUSED_MEDIA_TTL_MS + 60_000): Promise<void> {
  const when = new Date(Date.now() - byMs);
  const asset = await prisma.asset.update({
    where: { id: assetId },
    data: { createdAt: when },
    select: { storageKey: true, posterKey: true },
  });

  for (const key of [asset.storageKey, asset.posterKey]) {
    if (key === null) continue;
    await utimes(resolve(env.STORAGE_DIR, key), when, when).catch(() => undefined);
  }
}

/* -- a file the page has replaced or dropped ------------------------------- */

describe("a home page file the page has stopped using", () => {
  it("deletes the trailer, its still and the mentor's photo when each is replaced", async () => {
    const films = await threeFilms();
    const oldTrailer = await readyFilm(VideoJobKind.HOME_TRAILER);
    const old = {
      trailer: oldTrailer.id,
      poster: await upload("poster", "old-poster.png"),
      photo: await upload("photo", "old-photo.png"),
    };

    const first = await saveHome(
      page(null, {
        films,
        trailerAssetId: old.trailer,
        trailerPosterAssetId: old.poster,
        mentorPhotoAssetId: old.photo,
      }),
    );
    expect(first.status).toBe(200);

    // Four files, because the trailer is two of them: the loop and its still.
    const keys = [
      oldTrailer.key,
      oldTrailer.posterKey,
      await keyOf(old.poster),
      await keyOf(old.photo),
    ];
    for (const key of keys) expect(await onDisk(key)).toBe(true);

    const newTrailer = await readyFilm(VideoJobKind.HOME_TRAILER);
    const fresh = {
      trailer: newTrailer.id,
      poster: await upload("poster", "new-poster.png"),
      photo: await upload("photo", "new-photo.png"),
    };

    const second = await saveHome(
      page((first.body as Site).savedAt, {
        films: await filmsAsSaved(),
        trailerAssetId: fresh.trailer,
        trailerPosterAssetId: fresh.poster,
        mentorPhotoAssetId: fresh.photo,
      }),
    );
    expect(second.status).toBe(200);

    // The three old rows and all four old files, gone.
    for (const id of Object.values(old)) {
      expect(await prisma.asset.findUnique({ where: { id } })).toBeNull();
    }
    for (const key of keys) expect(await onDisk(key)).toBe(false);

    // And the new ones are all still there, the trailer's still included.
    for (const key of [newTrailer.key, newTrailer.posterKey]) {
      expect(await onDisk(key)).toBe(true);
    }
    for (const id of [fresh.poster, fresh.photo]) {
      expect(await onDisk(await keyOf(id))).toBe(true);
    }
  });

  it("deletes the trailer's file when the trailer is taken off the page", async () => {
    const films = await threeFilms();
    const trailer = await readyFilm(VideoJobKind.HOME_TRAILER);
    const first = await saveHome(page(null, { films, trailerAssetId: trailer.id }));
    expect(first.status).toBe(200);

    const second = await saveHome(
      page((first.body as Site).savedAt, { films: await filmsAsSaved(), trailerAssetId: null }),
    );
    expect(second.status).toBe(200);

    expect(await prisma.asset.findUnique({ where: { id: trailer.id } })).toBeNull();
    expect(await onDisk(trailer.key)).toBe(false);
    expect(await onDisk(trailer.posterKey)).toBe(false);
  });

  it("deletes a film's file when its row is removed from the strip", async () => {
    const films = await threeFilms();
    const extra = await readyFilm(VideoJobKind.HOME_FILM);
    const fourth = {
      id: null,
      assetId: extra.id,
      builtIn: null,
      caption: pair("four", "four"),
      isVisible: true,
      isInScene: false,
    };
    const first = await saveHome(page(null, { films: [...films, fourth] }));
    expect(first.status).toBe(200);

    const saved = await filmsAsSaved();
    expect(await onDisk(extra.key)).toBe(true);

    const second = await saveHome(
      page((first.body as Site).savedAt, { films: saved.slice(0, 3) }),
    );
    expect(second.status).toBe(200);

    expect(await prisma.asset.findUnique({ where: { id: extra.id } })).toBeNull();
    expect(await onDisk(extra.key)).toBe(false);
    expect(await onDisk(extra.posterKey)).toBe(false);
    // The three that stayed are untouched.
    expect(await prisma.showcaseItem.count()).toBe(3);
    for (const film of films) expect(await onDisk(await keyOf(film.assetId as string))).toBe(true);
  });

  it("deletes a logo's file when the logo is removed", async () => {
    const films = await threeFilms();
    const logo = {
      id: null,
      assetId: await upload("logo", "mark.png"),
      builtIn: null,
      name: pair("A brand", "براند"),
      isVisible: true,
    };
    const first = await saveHome(page(null, { films, logos: [logo] }));
    expect(first.status).toBe(200);
    const key = await keyOf(logo.assetId);

    const second = await saveHome(
      page((first.body as Site).savedAt, { films: await filmsAsSaved(), logos: [] }),
    );
    expect(second.status).toBe(200);

    expect(await prisma.clientLogo.count()).toBe(0);
    expect(await onDisk(key)).toBe(false);
  });

  it("says what it deleted, by name and size", async () => {
    const films = await threeFilms();
    const trailer = await readyFilm(VideoJobKind.HOME_TRAILER);
    const first = await saveHome(page(null, { films, trailerAssetId: trailer.id }));
    expect(first.status).toBe(200);

    const said: string[] = [];
    const log = console.log;
    console.log = (...parts: unknown[]) => said.push(parts.join(" "));
    try {
      const second = await saveHome(
        page((first.body as Site).savedAt, { films: await filmsAsSaved(), trailerAssetId: null }),
      );
      expect(second.status).toBe(200);
    } finally {
      console.log = log;
    }

    const line = said.find((entry) => entry.startsWith("Home page: removed"));
    expect(line).toBeDefined();
    // The owner's own name for it, the still beside it, and a size each.
    expect(line).toContain('"trailer.mp4"');
    expect(line).toContain('"trailer.mp4 (still)"');
    expect(line).toMatch(/\d+ B/);
  });
});

/* -- a file something still uses ------------------------------------------- */

describe("a file the page, or anything else, still uses", () => {
  it("keeps a film used by two rows when one of them is removed", async () => {
    const films = await threeFilms();
    const shared = films[0]!.assetId as string;
    const twin = {
      id: null,
      assetId: shared,
      builtIn: null,
      caption: pair("one again", "one again"),
      isVisible: true,
      isInScene: false,
    };

    const first = await saveHome(page(null, { films: [...films, twin] }));
    expect(first.status).toBe(200);
    expect(await prisma.showcaseItem.count()).toBe(4);
    const key = await keyOf(shared);

    // The twin goes; the original row, pointing at the same file, stays.
    const saved = await filmsAsSaved();
    const second = await saveHome(
      page((first.body as Site).savedAt, { films: saved.slice(0, 3) }),
    );
    expect(second.status).toBe(200);

    expect(await prisma.asset.findUnique({ where: { id: shared } })).not.toBeNull();
    expect(await onDisk(key)).toBe(true);
  });

  it("keeps a picture a lesson also points at", async () => {
    const films = await threeFilms();
    const photo = await upload("photo", "shared.png");
    const first = await saveHome(page(null, { films, mentorPhotoAssetId: photo }));
    expect(first.status).toBe(200);
    const key = await keyOf(photo);

    // The same file, attached to a lesson. Contrived — nothing in the editor
    // does this — but it is the one thing the rule must be right about.
    const course = await createCourse();
    const unit = await createModule(course.id, "Unit", 1);
    const lesson = await createLesson(unit.id, "Lesson", 1);
    await prisma.lessonAttachment.create({
      data: { lessonId: lesson.id, assetId: photo, title: "A handout", position: 1 },
    });

    const second = await saveHome(
      page((first.body as Site).savedAt, {
        films: await filmsAsSaved(),
        mentorPhotoAssetId: null,
      }),
    );
    expect(second.status).toBe(200);

    expect(await prisma.asset.findUnique({ where: { id: photo } })).not.toBeNull();
    expect(await onDisk(key)).toBe(true);
  });

  it("never touches a lesson's own video", async () => {
    const films = await threeFilms();
    const course = await createCourse();
    const unit = await createModule(course.id, "Unit", 1);
    const lesson = await createLesson(unit.id, "Lesson", 1);
    const video = await giveLessonVideo(lesson.id, owner.user.id);

    const first = await saveHome(page(null, { films }));
    expect(first.status).toBe(200);
    const second = await saveHome(
      page((first.body as Site).savedAt, { films: (await filmsAsSaved()).slice(0, 3) }),
    );
    expect(second.status).toBe(200);
    await sweepUnusedHomeMedia(new Date(Date.now() + UNUSED_MEDIA_TTL_MS * 2));

    expect(await prisma.asset.findUnique({ where: { id: video.id } })).not.toBeNull();
    expect(await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id } })).toMatchObject({
      videoAssetId: video.id,
    });
  });

  it("deletes nothing when the save is refused", async () => {
    const films = await threeFilms();
    const trailer = await readyFilm(VideoJobKind.HOME_TRAILER);
    const first = await saveHome(page(null, { films, trailerAssetId: trailer.id }));
    expect(first.status).toBe(200);
    const savedAt = (first.body as Site).savedAt;

    // Three refusals, each at a different point: a stale `savedAt`, an empty
    // required box, and a scene that does not have its three films.
    const stale = await saveHome(
      page("2020-01-01T00:00:00.000Z", { films: await filmsAsSaved(), trailerAssetId: null }),
    );
    expect(stale.status).toBe(409);

    const empty = page(savedAt, { films: await filmsAsSaved(), trailerAssetId: null });
    empty.home.heroTitle = pair("", "");
    expect((await saveHome(empty)).status).toBe(422);

    const unlit = page(savedAt, {
      films: (await filmsAsSaved()).map((film) => ({ ...film, isInScene: false })),
      trailerAssetId: null,
    });
    expect((await saveHome(unlit)).status).toBe(422);

    // The page, and every file on it, exactly as it was.
    expect(await prisma.asset.findUnique({ where: { id: trailer.id } })).not.toBeNull();
    expect(await onDisk(trailer.key)).toBe(true);
    expect(await onDisk(trailer.posterKey)).toBe(true);
    expect(await prisma.showcaseItem.count()).toBe(3);
    for (const film of films) expect(await onDisk(await keyOf(film.assetId as string))).toBe(true);
  });

  it("keeps an upload the owner has not saved yet", async () => {
    const { savedAt } = await startWithThreeFilms();

    // Uploaded into an editor that is still open: no row points at it, and
    // the page is saved around it. It must still be there afterwards.
    const waiting = await upload("photo", "not-yet.png");
    const key = await keyOf(waiting);

    const second = await saveHome(page(savedAt, { films: await filmsAsSaved() }));
    expect(second.status).toBe(200);

    expect(await prisma.asset.findUnique({ where: { id: waiting } })).not.toBeNull();
    expect(await onDisk(key)).toBe(true);

    // And the sweep leaves it alone too, until it is two days old.
    await sweepUnusedHomeMedia();
    expect(await onDisk(key)).toBe(true);
  });
});

/* -- a film that is still being prepared ----------------------------------- */

describe("a save while a film is still being prepared", () => {
  it("keeps the film the page has just been given", async () => {
    const films = await threeFilms();
    const { asset, key } = await filmBeingPrepared(VideoJobKind.HOME_TRAILER);

    const res = await saveHome(page(null, { films, trailerAssetId: asset.id }));
    expect(res.status).toBe(200);

    expect(await prisma.asset.findUnique({ where: { id: asset.id } })).not.toBeNull();
    expect(await prisma.videoJob.count({ where: { assetId: asset.id } })).toBe(1);
    expect(await onDisk(key)).toBe(true);
  });

  it("takes away the one the page no longer wants, job and partial with it", async () => {
    const films = await threeFilms();
    const { asset, key } = await filmBeingPrepared(VideoJobKind.HOME_TRAILER);

    const first = await saveHome(page(null, { films, trailerAssetId: asset.id }));
    expect(first.status).toBe(200);

    const second = await saveHome(
      page((first.body as Site).savedAt, { films: await filmsAsSaved(), trailerAssetId: null }),
    );
    expect(second.status).toBe(200);

    expect(await prisma.asset.findUnique({ where: { id: asset.id } })).toBeNull();
    // The job goes with the asset, which is what aborts the encode.
    expect(await prisma.videoJob.count({ where: { assetId: asset.id } })).toBe(0);
    expect(await onDisk(key)).toBe(false);
  });

  it("leaves a film mid-encode alone when the sweep runs", async () => {
    const { asset, key } = await filmBeingPrepared(VideoJobKind.HOME_FILM, VideoJobStatus.RUNNING);
    await age(asset.id);

    expect(await sweepUnusedHomeMedia()).toBe(0);
    expect(await prisma.asset.findUnique({ where: { id: asset.id } })).not.toBeNull();
    expect(await onDisk(key)).toBe(true);
  });
});

/* -- the daily clean-up ---------------------------------------------------- */

describe("the daily clean-up", () => {
  it("removes an upload older than two days that nothing points at", async () => {
    const forgotten = await upload("photo", "forgotten.png");
    const key = await keyOf(forgotten);
    await age(forgotten);

    expect(await sweepUnusedHomeMedia()).toBe(1);
    expect(await prisma.asset.findUnique({ where: { id: forgotten } })).toBeNull();
    expect(await onDisk(key)).toBe(false);
  });

  it("removes a film's original and the job left behind with it", async () => {
    const { asset, key } = await filmBeingPrepared(VideoJobKind.HOME_FILM, VideoJobStatus.FAILED);
    await prisma.asset.update({ where: { id: asset.id }, data: { status: AssetStatus.FAILED } });
    await age(asset.id);

    expect(await sweepUnusedHomeMedia()).toBe(1);
    expect(await prisma.videoJob.count()).toBe(0);
    expect(await onDisk(key)).toBe(false);
  });

  it("keeps everything the page is actually using", async () => {
    const films = await threeFilms();
    const trailer = await readyFilm(VideoJobKind.HOME_TRAILER);
    const res = await saveHome(page(null, { films, trailerAssetId: trailer.id }));
    expect(res.status).toBe(200);

    const ids = [trailer.id, ...films.map((film) => film.assetId as string)];
    for (const id of ids) await age(id);

    expect(await sweepUnusedHomeMedia()).toBe(0);
    expect(await prisma.asset.count()).toBe(4);
    for (const id of ids) expect(await onDisk(await keyOf(id))).toBe(true);
    expect(await onDisk(trailer.posterKey)).toBe(true);
  });

  it("removes bytes under site-media that no row has ever named", async () => {
    // What a worker leaves when the film it was preparing was taken off the
    // page while it was writing: two files, and no row that names either.
    const dir = resolve(env.STORAGE_DIR, SITE_MEDIA_PREFIX);
    await mkdir(dir, { recursive: true });
    const stray = join(dir, "a".repeat(32));
    await writeFile(stray, "orphaned bytes");

    const long = new Date(Date.now() - UNUSED_MEDIA_TTL_MS - 60_000);
    await utimes(stray, long, long);

    expect(await sweepUnusedHomeMedia()).toBe(1);
    await expect(stat(stray)).rejects.toThrow();
  });

  it("keeps stray bytes that are younger than two days", async () => {
    const dir = resolve(env.STORAGE_DIR, SITE_MEDIA_PREFIX);
    await mkdir(dir, { recursive: true });
    const recent = join(dir, "b".repeat(32));
    await writeFile(recent, "written a moment ago");

    expect(await sweepUnusedHomeMedia()).toBe(0);
    expect((await stat(recent)).isFile()).toBe(true);
  });

  it("never looks outside site-media", async () => {
    // A lesson video's directory and a partial upload, both old, both whole.
    const videoDir = resolve(env.STORAGE_DIR, "videos", "c".repeat(32));
    await mkdir(videoDir, { recursive: true });
    const segment = join(videoDir, "master.m3u8");
    await writeFile(segment, "#EXTM3U");

    const partial = resolve(env.STORAGE_DIR, "video-partials", "d".repeat(32));
    await mkdir(join(partial, ".."), { recursive: true });
    await writeFile(partial, "half a lesson");

    const long = new Date(Date.now() - UNUSED_MEDIA_TTL_MS * 10);
    await utimes(segment, long, long);
    await utimes(partial, long, long);

    expect(await sweepUnusedHomeMedia()).toBe(0);
    expect((await stat(segment)).isFile()).toBe(true);
    expect((await stat(partial)).isFile()).toBe(true);
  });
});
