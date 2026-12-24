/**
 * The home page's words: reading them, and saving them.
 *
 * The rules worth protecting here are the ones that only bite when something
 * goes wrong — a fresh database with nothing saved, a save that is missing
 * one language, two people editing at once. Those are the states nobody sees
 * in ordinary use and therefore nobody notices breaking.
 */

import { AssetKind, AssetStatus } from "@prisma/client";
import { Readable } from "node:stream";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { storage } from "../src/lib/storage/storage.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import type { SiteView } from "../src/modules/site/services/site.types.js";
import {
  adminCookies,
  clearFakeMailer,
  createUser,
  errorOf,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
  signInStudent,
} from "./setup/helpers.js";

let owner: OwnerAccount;
let adminJar: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  owner = await setUpOwner();
  adminJar = await adminCookies(owner);
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

const asOwner = {
  read: () => request(app).get("/api/admin/site").set("Cookie", adminJar),
  saveHome: (body: object) =>
    request(app).put("/api/admin/site/home").set("Cookie", adminJar).send(body),
  saveSettings: (body: object) =>
    request(app).put("/api/admin/site/settings").set("Cookie", adminJar).send(body),
};

const pair = (en: string, ar: string) => ({ en, ar });

/** A page that passes every rule, as a starting point for breaking one. */
function goodPage(savedAt: string | null, extra: Record<string, unknown> = {}) {
  return {
    savedAt,
    home: {
      heroKicker: pair("A recorded course", "كورس مسجّل"),
      heroTitle: pair("Make commercials with AI.", "اعمل إعلانات بالذكاء الاصطناعي."),
      heroSubtitle: pair("", ""),
      heroCtaLabel: pair("Join the course", "اشترك في الكورس"),
      mentorName: pair("Mohamed Fayed", "محمد فايد"),
      mentorRole: pair("", ""),
      mentorBio: pair("", ""),
      footerDescription: pair("From your first prompt.", "من أول برومبت."),
      galleryLead: pair("Real work, every lesson.", "شغل حقيقي في كل درس."),
      audiences: [
        { heading: pair("Beginners", "المبتدئين"), body: pair("Start here.", "ابدأ من هنا.") },
        { heading: pair("Designers", "المصممين"), body: pair("Go further.", "كمّل أبعد.") },
      ],
      numbers: [
        { value: 150, suffix: "+", label: pair("Brands", "براند") },
        { value: 320, suffix: "+", label: pair("Projects", "مشروع") },
      ],
      trailerAssetId: null,
      trailerPosterAssetId: null,
      mentorPhotoAssetId: null,
      films: [],
      logos: [],
      questions: [],
      ...extra,
    },
  };
}

/** Three films, all marked for the dark scene, which is what a save needs. */
async function threeFilms() {
  const made: {
    id: string;
    assetId: null;
    caption: { en: string; ar: string };
    isVisible: boolean;
    isInScene: boolean;
  }[] = [];

  for (let index = 1; index <= 3; index += 1) {
    // Under the home page's own prefix, because that is now what makes a
    // file the page's to use. See `site-media.ts`.
    const stored = await storage.write(Readable.from(Buffer.from("film")), {
      prefix: "site-media",
      maxBytes: 1000,
    });
    const asset = await prisma.asset.create({
      data: {
        kind: AssetKind.VIDEO,
        storageKey: stored.key,
        originalName: "work.mp4",
        mimeType: "video/mp4",
        sizeBytes: BigInt(4),
        status: AssetStatus.READY,
        uploadedById: owner.user.id,
      },
    });
    const row = await prisma.showcaseItem.create({
      data: {
        title: `Work ${String(index)}`,
        caption: `Work ${String(index)}`,
        captionAr: `عمل ${String(index)}`,
        assetId: asset.id,
        position: index,
        isInScene: true,
      },
    });
    made.push({
      id: row.id,
      // It exists already, so it brings no new file: the schema refuses a
      // row that claims both.
      assetId: null,
      caption: pair(`Work ${String(index)}`, `عمل ${String(index)}`),
      isVisible: true,
      isInScene: true,
    });
  }

  return made;
}

describe("GET /api/site", () => {
  it("is public — a visitor who is not signed in gets the page", async () => {
    const res = await request(app).get("/api/site").expect(200);
    const body = res.body as SiteView;

    expect(body.home.heroTitle.en).not.toBe("");
    expect(body.home.heroTitle.ar).not.toBe("");
  });

  it("serves a complete page from a database with nothing saved", async () => {
    // The state a fresh install is in. Built-in copy, not empty headings.
    await prisma.homeContent.deleteMany({});

    const body = (await request(app).get("/api/site").expect(200)).body as SiteView;

    for (const field of ["heroKicker", "heroTitle", "heroCtaLabel", "footerDescription"] as const) {
      expect(body.home[field].en, field).not.toBe("");
      expect(body.home[field].ar, field).not.toBe("");
    }
    expect(body.savedAt).toBeNull();
  });

  it("carries an ETag, and answers 304 to a browser that already has it", async () => {
    const first = await request(app).get("/api/site").expect(200);
    const tag = first.headers.etag ?? "";
    expect(tag).not.toBe("");

    const second = await request(app).get("/api/site").set("If-None-Match", tag);
    expect(second.status).toBe(304);
    expect(second.body).toEqual({});
  });

  it("changes the tag when something on the page changes", async () => {
    const before = (await request(app).get("/api/site")).headers.etag;

    // A logo's visibility, which moves no timestamp on HomeContent — the
    // case an ETag built from `updatedAt` would have missed.
    const stored = await storage.write(Readable.from(Buffer.from("logo")), {
      prefix: "home",
      maxBytes: 1000,
    });
    const asset = await prisma.asset.create({
      data: {
        kind: AssetKind.IMAGE,
        storageKey: stored.key,
        originalName: "logo.png",
        mimeType: "image/png",
        sizeBytes: BigInt(4),
        status: AssetStatus.READY,
        uploadedById: owner.user.id,
      },
    });
    await prisma.clientLogo.create({ data: { name: "A client", assetId: asset.id, position: 1 } });

    expect((await request(app).get("/api/site")).headers.etag).not.toBe(before);
  });

  it("says nothing about where the files really live", async () => {
    const text = JSON.stringify((await request(app).get("/api/site")).body);
    expect(text).not.toContain("storageKey");
    expect(text).not.toMatch(/\/var\/|\/Users\/|storage\//);
  });
});

describe("who may save the page", () => {
  it("refuses somebody signed out", async () => {
    expect((await request(app).put("/api/admin/site/home").send({})).status).toBe(401);
    expect((await request(app).get("/api/admin/site")).status).toBe(401);
  });

  it("tells a signed-in student there is nothing there", async () => {
    const student = await createUser({ emailVerified: true });
    const theirs = await signInStudent(student);

    expect((await request(app).get("/api/admin/site").set("Cookie", theirs)).status).toBe(404);
    expect(
      (await request(app).put("/api/admin/site/home").set("Cookie", theirs).send({})).status,
    ).toBe(404);
  });
});

describe("saving the page", () => {
  async function savedAtNow(): Promise<string | null> {
    const body = (await asOwner.read().expect(200)).body as SiteView;
    return body.savedAt;
  }

  it("writes both languages", async () => {
    const films = await threeFilms();
    await asOwner.saveHome(goodPage(await savedAtNow(), { films })).expect(200);

    const body = (await request(app).get("/api/site").expect(200)).body as SiteView;
    expect(body.home.heroTitle.en).toBe("Make commercials with AI.");
    expect(body.home.heroTitle.ar).toBe("اعمل إعلانات بالذكاء الاصطناعي.");
  });

  it("refuses a page with an empty box in one language, and names it", async () => {
    const films = await threeFilms();
    const page = goodPage(await savedAtNow(), { films });
    page.home.heroTitle = pair("Make commercials with AI.", "");

    const res = await asOwner.saveHome(page);

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("INCOMPLETE");
    expect(errorOf(res).message).toMatch(/headline is empty in Arabic/i);
  });

  it("names every empty box at once, not one at a time", async () => {
    // An owner who fixes one and is told about the next, five times, has
    // been made to do the computer's work.
    const films = await threeFilms();
    const page = goodPage(await savedAtNow(), { films });
    page.home.heroTitle = pair("", "");
    page.home.heroCtaLabel = pair("", "Join");

    const res = await asOwner.saveHome(page);
    expect(res.status).toBe(422);
    expect(errorOf(res).message).toMatch(/headline/i);
    expect(errorOf(res).message).toMatch(/join button/i);
  });

  it("refuses a page where the dark scene does not light up exactly three films", async () => {
    const films = await threeFilms();

    for (const count of [0, 1, 2]) {
      const page = goodPage(await savedAtNow(), {
        films: films.map((film, index) => ({ ...film, isInScene: index < count })),
      });
      const res = await asOwner.saveHome(page);

      expect(res.status, `${String(count)} marked`).toBe(422);
      expect(errorOf(res).message).toMatch(/exactly 3 films/i);
    }
  });

  it("refuses a film with a caption in only one language", async () => {
    const films = await threeFilms();
    const page = goodPage(await savedAtNow(), {
      films: films.map((film, index) => (index === 0 ? { ...film, caption: pair("Only English", "") } : film)),
    });

    const res = await asOwner.saveHome(page);
    expect(res.status).toBe(422);
    expect(errorOf(res).message).toMatch(/film/i);
  });

  it("takes the order from the list, not from a number sent with it", async () => {
    const films = await threeFilms();
    const reversed = [...films].reverse();

    await asOwner.saveHome(goodPage(await savedAtNow(), { films: reversed })).expect(200);

    const body = (await request(app).get("/api/site")).body as SiteView;
    expect(body.home.films.map((film) => film.caption.en)).toEqual([
      "Work 3",
      "Work 2",
      "Work 1",
    ]);
  });

  it("refuses a save made while somebody else was saving", async () => {
    // Two people editing a marketing page is rare; one of them silently
    // losing an afternoon is not a thing anybody ever quite believes.
    const films = await threeFilms();
    const stale = await savedAtNow();

    await asOwner.saveHome(goodPage(stale, { films })).expect(200);

    const res = await asOwner.saveHome(goodPage(stale, { films }));
    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("CHANGED_ELSEWHERE");
  });

  it("changes nothing at all when it refuses", async () => {
    const films = await threeFilms();
    const before = (await request(app).get("/api/site")).body as SiteView;

    const page = goodPage(await savedAtNow(), { films });
    page.home.heroTitle = pair("A title that will not be saved", "");
    await asOwner.saveHome(page).expect(422);

    const after = (await request(app).get("/api/site")).body as SiteView;
    expect(after.home).toEqual(before.home);
  });

  it("writes down who saved it", async () => {
    const films = await threeFilms();
    await asOwner.saveHome(goodPage(await savedAtNow(), { films })).expect(200);

    const entry = await prisma.auditLog.findFirst({
      where: { action: "site.home_saved" },
      orderBy: { createdAt: "desc" },
    });
    expect(entry?.actorId).toBe(owner.user.id);
  });

  it("keeps no marketing copy in the audit row", async () => {
    // A log line carrying a paragraph is a log line nobody reads.
    const films = await threeFilms();
    await asOwner.saveHome(goodPage(await savedAtNow(), { films })).expect(200);

    const entry = await prisma.auditLog.findFirst({
      where: { action: "site.home_saved" },
      orderBy: { createdAt: "desc" },
    });
    expect(JSON.stringify(entry?.meta)).not.toContain("Make commercials");
  });
});

describe("the settings", () => {
  const GOOD = {
    whatsappNumber: "+20 10 1234 5678",
    supportEmail: "hello@example.com",
    instapayHandle: "someone@instapay",
    replyTime: "FEW_HOURS",
    isRegistrationOpen: true,
    isCardPaymentOn: true,
    isInstapayOn: true,
    address: { en: "12 Nile Street, Cairo", ar: "١٢ شارع النيل، القاهرة" },
    socials: [{ platform: "INSTAGRAM", url: "https://instagram.com/someone" }],
  };

  it("saves them", async () => {
    const res = await asOwner.saveSettings(GOOD).expect(200);
    const body = res.body as { whatsappNumber: string; replyTime: string };

    // Stored without the spaces it was typed with.
    expect(body.whatsappNumber).toBe("+201012345678");
    expect(body.replyTime).toBe("FEW_HOURS");
  });

  it("refuses a WhatsApp number that is not in international form", async () => {
    // `wa.me` has never understood an Egyptian 01…, and silently opens a
    // chat with nobody.
    for (const whatsappNumber of ["01012345678", "0020101234", "+", "not a number"]) {
      const res = await asOwner.saveSettings({ ...GOOD, whatsappNumber });
      expect(res.status, whatsappNumber).toBe(422);
    }
  });

  it("refuses a social link that is not https", async () => {
    for (const url of [
      "http://instagram.com/someone",
      "javascript:alert(1)",
      "data:text/html,<script>",
      "//instagram.com/someone",
    ]) {
      const res = await asOwner.saveSettings({
        ...GOOD,
        socials: [{ platform: "INSTAGRAM", url }],
      });
      expect(res.status, url).toBe(422);
    }
  });

  it("refuses a social link that is the platform's own home page", async () => {
    /*
     * Four of the six saved on the live site were exactly this: a bare
     * `https://youtube.com` draws a YouTube icon in the footer and sends the
     * visitor to YouTube's front page. A link to nobody is worse than no
     * link, because it looks like the owner has an account and does not.
     */
    for (const url of [
      "https://youtube.com",
      "https://youtube.com/",
      "https://facebook.com",
      "https://www.facebook.com/",
      "https://x.com",
      "https://linkedin.com",
    ]) {
      const res = await asOwner.saveSettings({
        ...GOOD,
        socials: [{ platform: "YOUTUBE", url }],
      });
      expect(res.status, url).toBe(422);
    }
  });

  it("takes a real account, whatever shape the platform uses for it", async () => {
    // The rule is deliberately the weakest one that catches a bare host:
    // guessing a pattern per platform would refuse the owner's real account
    // the day any of them changes shape.
    for (const [platform, url] of [
      ["YOUTUBE", "https://youtube.com/@mohamedfayed"],
      ["YOUTUBE", "https://www.youtube.com/channel/UCabcdef123"],
      ["FACEBOOK", "https://facebook.com/profile.php?id=100000000"],
      ["LINKEDIN", "https://www.linkedin.com/in/mohamed-fayed"],
      ["INSTAGRAM", "https://www.instagram.com/mohamedfayed.one?utm_source=qr#"],
      ["TIKTOK", "https://www.tiktok.com/@mohamedfayed.one?_r=1"],
    ] as const) {
      const res = await asOwner.saveSettings({
        ...GOOD,
        socials: [{ platform, url }],
      });
      expect(res.status, url).toBe(200);
    }
  });

  it("refuses an address that is not an email", async () => {
    expect((await asOwner.saveSettings({ ...GOOD, supportEmail: "not an email" })).status).toBe(422);
  });

  it("accepts nothing filled in at all", async () => {
    // An owner who has not set up WhatsApp yet still has a working site.
    const res = await asOwner.saveSettings({
      whatsappNumber: null,
      supportEmail: null,
      instapayHandle: null,
      replyTime: null,
      isRegistrationOpen: true,
      isCardPaymentOn: true,
      isInstapayOn: false,
      // Including the address: both halves empty is how "do not draw it"
      // is said, and it has to be accepted rather than demanded.
      address: { en: "", ar: "" },
      socials: [],
    });

    expect(res.status).toBe(200);
  });

  it("writes down the change without writing down the details", async () => {
    await asOwner.saveSettings(GOOD).expect(200);

    const entry = await prisma.auditLog.findFirst({
      where: { action: "site.settings_saved" },
      orderBy: { createdAt: "desc" },
    });

    expect(entry?.actorId).toBe(owner.user.id);
    const meta = JSON.stringify(entry?.meta);
    expect(meta).toContain("whatsapp");
    // The fact that it was set, never the number itself.
    expect(meta).not.toContain("201012345678");
    expect(meta).not.toContain("hello@example.com");
  });

  it("replaces the social links wholesale", async () => {
    await asOwner.saveSettings(GOOD).expect(200);
    await asOwner
      .saveSettings({ ...GOOD, socials: [{ platform: "TIKTOK", url: "https://tiktok.com/@a" }] })
      .expect(200);

    const body = (await request(app).get("/api/site")).body as SiteView;
    expect(body.settings.socials.map((s) => s.platform)).toEqual(["TIKTOK"]);
  });
});
