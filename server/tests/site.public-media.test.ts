/**
 * What the public picture route will and will not hand over.
 *
 * This is the only route on the server that gives a file to somebody who is
 * not signed in, so it gets a file of its own. The rule it implements is
 * narrow on purpose — an asset is served only if a row on the home page
 * points at it — and these tests are mostly about proving that the rule
 * really is the one in force, rather than a looser one that happens to pass.
 */

import { AssetKind, AssetStatus } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { storage } from "../src/lib/storage/storage.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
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
import { Readable } from "node:stream";

let owner: OwnerAccount;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  owner = await setUpOwner();
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

/** A real file on disk, and an Asset row pointing at it. */
async function putAFile(bytes: Buffer, extension = ".jpg") {
  const stored = await storage.write(Readable.from(bytes), {
    prefix: `home/test${extension}`,
    maxBytes: 10_000_000,
  });

  return prisma.asset.create({
    data: {
      kind: AssetKind.IMAGE,
      storageKey: stored.key,
      originalName: `picture${extension}`,
      mimeType: extension === ".mp4" ? "video/mp4" : "image/jpeg",
      sizeBytes: BigInt(bytes.length),
      status: AssetStatus.READY,
      uploadedById: owner.user.id,
    },
  });
}

describe("a picture the home page uses", () => {
  it("is served to somebody who is not signed in", async () => {
    const asset = await putAFile(Buffer.from("a picture, more or less"));
    await prisma.clientLogo.create({
      data: { name: "A client", assetId: asset.id, position: 1 },
    });

    const res = await request(app).get(`/api/site/media/${asset.id}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("image/jpeg");
    expect(res.headers["accept-ranges"]).toBe("bytes");
  });

  it("is cached hard, because its address carries its identity", async () => {
    // A new picture is a new asset and therefore a new URL, so nothing has
    // to be invalidated and nothing can go stale.
    const asset = await putAFile(Buffer.from("x"));
    await prisma.clientLogo.create({ data: { name: "A", assetId: asset.id, position: 1 } });

    const res = await request(app).get(`/api/site/media/${asset.id}`);
    expect(res.headers["cache-control"]).toContain("immutable");
    expect(res.headers["cache-control"]).toContain("max-age=31536000");
  });

  it("refuses to be sniffed into something else", async () => {
    const asset = await putAFile(Buffer.from("x"));
    await prisma.clientLogo.create({ data: { name: "A", assetId: asset.id, position: 1 } });

    const res = await request(app).get(`/api/site/media/${asset.id}`);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("is still served while it is hidden from the page", async () => {
    // Hiding a film takes it off the page; it does not make it a secret, and
    // the editor's own preview has to be able to show one.
    const asset = await putAFile(Buffer.from("x"));
    await prisma.clientLogo.create({
      data: { name: "A", assetId: asset.id, position: 1, isVisible: false },
    });

    expect((await request(app).get(`/api/site/media/${asset.id}`)).status).toBe(200);
  });
});

describe("a lesson's film", () => {
  /**
   * The test this route exists to pass.
   *
   * Everything behind the course is what somebody paid for. If this route
   * could be talked into serving a lesson, the whole of stage D's access
   * control would be decoration.
   */
  it("cannot be reached through the public picture route", async () => {
    const course = await createCourse({ isPublished: true });
    const theModule = await createModule(course.id, "Module", 1);
    const lesson = await createLesson(theModule.id, "Lesson", 1);
    const asset = await giveLessonVideo(lesson.id, owner.user.id);

    const res = await request(app).get(`/api/site/media/${asset.id}`);

    expect(res.status).toBe(404);
    expect(res.body).not.toHaveProperty("storageKey");
  });

  it("cannot be reached even when it is a plain mp4 like the trailer", async () => {
    // The route does not ask what kind of file this is. It asks whether the
    // home page points at it, and nothing does.
    const course = await createCourse({ isPublished: true });
    const theModule = await createModule(course.id, "Module", 1);
    const lesson = await createLesson(theModule.id, "Lesson", 1);
    const asset = await giveLessonVideo(lesson.id, owner.user.id);

    await prisma.asset.update({
      where: { id: asset.id },
      data: { storageKey: `${asset.storageKey}.mp4`, mimeType: "video/mp4" },
    });

    expect((await request(app).get(`/api/site/media/${asset.id}`)).status).toBe(404);
  });

  it("is still refused with a range header, which is how a film is fetched", async () => {
    const course = await createCourse({ isPublished: true });
    const theModule = await createModule(course.id, "Module", 1);
    const lesson = await createLesson(theModule.id, "Lesson", 1);
    const asset = await giveLessonVideo(lesson.id, owner.user.id);

    const res = await request(app)
      .get(`/api/site/media/${asset.id}`)
      .set("Range", "bytes=0-1");

    expect(res.status).toBe(404);
  });
});

describe("a lesson's attached file", () => {
  it("cannot be reached either", async () => {
    const course = await createCourse({ isPublished: true });
    const theModule = await createModule(course.id, "Module", 1);
    const lesson = await createLesson(theModule.id, "Lesson", 1);

    const stored = await storage.write(Readable.from(Buffer.from("secret workbook")), {
      prefix: "files/workbook.pdf",
      maxBytes: 1_000_000,
    });
    const asset = await prisma.asset.create({
      data: {
        kind: AssetKind.FILE,
        storageKey: stored.key,
        originalName: "workbook.pdf",
        mimeType: "application/pdf",
        sizeBytes: BigInt(15),
        status: AssetStatus.READY,
        uploadedById: owner.user.id,
      },
    });
    await prisma.lessonAttachment.create({
      data: { lessonId: lesson.id, assetId: asset.id, position: 1, title: "Workbook" },
    });

    expect((await request(app).get(`/api/site/media/${asset.id}`)).status).toBe(404);
  });
});

describe("anything else somebody might try", () => {
  it("an asset that exists but nothing points at", async () => {
    const asset = await putAFile(Buffer.from("orphan"));
    expect((await request(app).get(`/api/site/media/${asset.id}`)).status).toBe(404);
  });

  it("an id that is not an id", async () => {
    for (const bad of ["../../../etc/passwd", "..%2f..%2fsecret", "' OR 1=1 --", "x".repeat(200)]) {
      const res = await request(app).get(`/api/site/media/${encodeURIComponent(bad)}`);
      expect(res.status, bad).toBe(404);
    }
  });

  it("a home-page row pointing at something that is not a picture", async () => {
    // A mistake somewhere else. This route does not improvise a content type.
    const stored = await storage.write(Readable.from(Buffer.from("MZ")), {
      prefix: "home",
      maxBytes: 1000,
    });
    const asset = await prisma.asset.create({
      data: {
        kind: AssetKind.FILE,
        storageKey: stored.key,
        originalName: "thing.exe",
        mimeType: "application/octet-stream",
        sizeBytes: BigInt(2),
        status: AssetStatus.READY,
        uploadedById: owner.user.id,
      },
    });
    await prisma.clientLogo.create({ data: { name: "A", assetId: asset.id, position: 1 } });

    expect((await request(app).get(`/api/site/media/${asset.id}`)).status).toBe(404);
  });

  it("refuses an SVG, which is a document that can run script", async () => {
    // A logo that is an SVG would be served from our own origin, where a
    // script inside it runs with our cookies. Left off the list on purpose.
    const stored = await storage.write(Readable.from(Buffer.from("<svg/>")), {
      prefix: "home",
      maxBytes: 1000,
    });
    const asset = await prisma.asset.create({
      data: {
        kind: AssetKind.IMAGE,
        storageKey: stored.key,
        originalName: "logo.svg",
        mimeType: "image/svg+xml",
        sizeBytes: BigInt(6),
        status: AssetStatus.READY,
        uploadedById: owner.user.id,
      },
    });
    await prisma.clientLogo.create({ data: { name: "A", assetId: asset.id, position: 1 } });

    expect((await request(app).get(`/api/site/media/${asset.id}`)).status).toBe(404);
  });

  it("is not fooled by a type with parameters after it", async () => {
    const asset = await putAFile(Buffer.from("x"));
    await prisma.asset.update({
      where: { id: asset.id },
      data: { mimeType: "image/jpeg; charset=utf-8" },
    });
    await prisma.clientLogo.create({ data: { name: "A", assetId: asset.id, position: 1 } });

    const res = await request(app).get(`/api/site/media/${asset.id}`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/jpeg");
  });
});

describe("byte ranges", () => {
  const BODY = Buffer.from("0123456789abcdefghij");

  /**
   * The answer's bytes as a string.
   *
   * `res.text` is undefined for a `video/mp4` body — supertest only fills it
   * in for types it recognises as text — so the Buffer is read directly.
   */
  const bodyOf = (res: { body: unknown; text?: string }): string =>
    Buffer.isBuffer(res.body) ? res.body.toString("utf8") : (res.text ?? "");

  async function servedFile() {
    const asset = await putAFile(BODY, ".mp4");
    await prisma.homeContent.upsert({
      where: { id: "home" },
      create: {
        id: "home",
        heroKicker: "k",
        heroTitle: "t",
        heroCtaLabel: "c",
        mentorName: "m",
        footerDescription: "f",
        heroMediaAssetId: asset.id,
      },
      update: { heroMediaAssetId: asset.id },
    });
    return asset;
  }

  it("answers the whole file when nothing is asked for", async () => {
    const asset = await servedFile();
    const res = await request(app).get(`/api/site/media/${asset.id}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-length"]).toBe(String(BODY.length));
  });

  it("answers a middle slice", async () => {
    const asset = await servedFile();
    const res = await request(app).get(`/api/site/media/${asset.id}`).set("Range", "bytes=5-9");

    expect(res.status).toBe(206);
    expect(res.headers["content-range"]).toBe(`bytes 5-9/${String(BODY.length)}`);
    expect(res.headers["content-length"]).toBe("5");
    expect(bodyOf(res)).toBe("56789");
  });

  it("answers an open-ended range", async () => {
    const asset = await servedFile();
    const res = await request(app).get(`/api/site/media/${asset.id}`).set("Range", "bytes=15-");

    expect(res.status).toBe(206);
    expect(bodyOf(res)).toBe("fghij");
  });

  it("answers the tail", async () => {
    const asset = await servedFile();
    const res = await request(app).get(`/api/site/media/${asset.id}`).set("Range", "bytes=-4");

    expect(res.status).toBe(206);
    expect(bodyOf(res)).toBe("ghij");
  });

  it("answers the two bytes Safari asks for before it will play anything", async () => {
    // A server that answers 200 here is told it does not support seeking,
    // and the film often will not play at all.
    const asset = await servedFile();
    const res = await request(app).get(`/api/site/media/${asset.id}`).set("Range", "bytes=0-1");

    expect(res.status).toBe(206);
    expect(bodyOf(res)).toBe("01");
  });

  it("says so when the range is past the end", async () => {
    const asset = await servedFile();
    const res = await request(app).get(`/api/site/media/${asset.id}`).set("Range", "bytes=900-999");

    expect(res.status).toBe(416);
    expect(res.headers["content-range"]).toBe(`bytes */${String(BODY.length)}`);
  });

  it("gives the whole file for a header it does not understand", async () => {
    const asset = await servedFile();
    for (const header of ["items=0-5", "bytes=0-5,8-9", "bytes=", "nonsense"]) {
      const res = await request(app).get(`/api/site/media/${asset.id}`).set("Range", header);
      expect([200, 416], header).toContain(res.status);
    }
  });
});
