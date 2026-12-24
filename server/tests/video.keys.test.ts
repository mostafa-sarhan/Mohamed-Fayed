/**
 * Which key seals a lesson video's key.
 *
 * VIDEO_ENC_KEY exists for one job, was required at startup, and was never
 * used: every video's AES key was sealed with TOTP_ENC_KEY, the key meant
 * for the owner's authenticator app. The two protect different things for
 * different lengths of time — re-enrolling one phone against re-sealing
 * every video on the site — so sharing one key meant the cheap rotation
 * could never be done without the expensive one.
 *
 * Three things are checked here, and the middle one is the one that makes
 * this fixable rather than a cliff: a new key is sealed with VIDEO_ENC_KEY
 * and cannot be opened with the other, a key written before any of this
 * still opens, and the two can be told apart by looking at the row.
 */

import { randomBytes } from "node:crypto";
import { AssetStatus } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { open as openWithTotpKey, seal, SealedValueError } from "../src/lib/secret-box.js";
import {
  isLegacySealedVideoKey,
  openVideoKey,
  sealVideoKey,
  VIDEO_SEAL_VERSION,
} from "../src/lib/video-key.js";
import { playableVideo } from "../src/modules/admin/services/video/playback.js";
import {
  createCourse,
  createLesson,
  createModule,
  createUser,
  giveLessonVideo,
  resetDatabase,
} from "./setup/helpers.js";

/** The sixteen bytes ffmpeg encrypts the segments with. */
const KEY = (): string => randomBytes(16).toString("base64");

beforeEach(async () => {
  await resetDatabase();
});

describe("sealing a video's key", () => {
  it("seals it with VIDEO_ENC_KEY, and says so in the row", () => {
    const sealed = sealVideoKey(KEY());

    expect(sealed.startsWith(`${VIDEO_SEAL_VERSION}.`)).toBe(true);
    expect(isLegacySealedVideoKey(sealed)).toBe(false);
  });

  /**
   * The point of the whole change. If the TOTP key opens it, nothing has
   * been separated and rotating one still means rotating both.
   */
  it("cannot be opened with TOTP_ENC_KEY", () => {
    const plain = KEY();
    const sealed = sealVideoKey(plain);

    // The box that holds the owner's second factor refuses it: a different
    // marker in front and, underneath that, a different key.
    expect(() => openWithTotpKey(sealed)).toThrow(SealedValueError);
    // And it really is the key that was sealed — refused, not unreadable.
    expect(openVideoKey(sealed)).toBe(plain);
  });

  it("brings the same sixteen bytes back", () => {
    const plain = KEY();

    expect(Buffer.from(openVideoKey(sealVideoKey(plain)), "base64")).toHaveLength(16);
    expect(openVideoKey(sealVideoKey(plain))).toBe(plain);
  });

  it("never produces the same envelope twice", () => {
    const plain = KEY();

    expect(sealVideoKey(plain)).not.toBe(sealVideoKey(plain));
  });

  it("refuses a row that has been edited", () => {
    const sealed = sealVideoKey(KEY());
    const parts = sealed.split(".");
    const body = Buffer.from(parts[3] ?? "", "base64");
    body[0] = (body[0] ?? 0) ^ 0xff;

    expect(() =>
      openVideoKey([parts[0], parts[1], parts[2], body.toString("base64")].join(".")),
    ).toThrow();
  });
});

describe("the rows written before the two keys were told apart", () => {
  it("are recognised as old", () => {
    const sealed = seal(KEY());

    expect(isLegacySealedVideoKey(sealed)).toBe(true);
  });

  it("still open, so no video stops playing", () => {
    const plain = KEY();

    // Sealed the old way, with TOTP_ENC_KEY, exactly as the worker used to.
    expect(openVideoKey(seal(plain))).toBe(plain);
  });

  /**
   * Through the real playback path, not just the helper: this is the call
   * every playlist, segment and key request goes through, and a lesson
   * uploaded last month has to answer it.
   */
  it("play through the route that serves them", async () => {
    const owner = await createUser({ email: "owner-keys@example.com" });
    const course = await createCourse({ isPublished: true });
    const module = await createModule(course.id, "Introduction", 1);
    const lesson = await createLesson(module.id, "The brief", 1);
    const asset = await giveLessonVideo(lesson.id, owner.id, AssetStatus.READY);

    const plain = KEY();
    await prisma.asset.update({
      where: { id: asset.id },
      data: { videoKeySealed: seal(plain) },
    });

    const film = await playableVideo(lesson.id);
    expect(film.key).toEqual(Buffer.from(plain, "base64"));

    // And a row written the new way plays through the same call.
    const now = KEY();
    await prisma.asset.update({
      where: { id: asset.id },
      data: { videoKeySealed: sealVideoKey(now) },
    });

    const after = await playableVideo(lesson.id);
    expect(after.key).toEqual(Buffer.from(now, "base64"));
  });
});
