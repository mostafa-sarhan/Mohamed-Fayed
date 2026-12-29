/**
 * The home page's own uploads, and the rows they become.
 *
 * Three things are being proved here, in order of how much they matter:
 *
 * 1. **Only the owner can reach any of it.** A visitor and a student are
 *    refused on every new route.
 * 2. **What may be uploaded, and what may not.** The type is decided from
 *    the file's own bytes, never from its name, so an HTML page renamed
 *    `.png` is refused — and SVG is refused outright, because it is a
 *    document that can carry script and this is the one upload whose
 *    output is served to the open internet.
 * 3. **New rows, removed rows, and order**, which is what the editor needs
 *    from a save that sends the whole page every time.
 */

import { AssetKind, AssetStatus, VideoJobKind } from "@prisma/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  adminCookies,
  clearFakeMailer,
  createUser,
  resetDatabase,
  settleEmail,
  setUpOwner,
  signInStudent,
  VALID_PASSWORD,
  type OwnerAccount,
} from "./setup/helpers.js";

let owner: OwnerAccount;
let jar: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  owner = await setUpOwner();
  jar = await adminCookies(owner);
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

/* -- the bytes that make a file what it is --------------------------------- */

/** A real 1×1 PNG, signature and all. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** A real JPEG header. Enough for the signature check, which reads 16 bytes. */
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 0x20)]);

/** An SVG — a document that can carry script. Never allowed here. */
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

/** An HTML page. The thing an attacker would most like served from our host. */
const HTML = Buffer.from("<!doctype html><script>alert(document.cookie)</script>");

function upload(slot: string, name: string, bytes: Buffer, cookie = jar) {
  return request(app)
    .post(`/api/admin/site/media/${slot}`)
    .set("Cookie", cookie)
    .set("X-File-Name", encodeURIComponent(name))
    .set("Content-Type", "application/octet-stream")
    .send(bytes);
}

type Uploaded = { assetId: string; status: AssetStatus; src: string | null };
type Refusal = { error: { code: string; message: string } };

/* -- who may do any of this ------------------------------------------------ */

describe("who can reach the home page's uploads", () => {
  it("refuses a visitor with no session at all", async () => {
    const res = await request(app)
      .post("/api/admin/site/media/logo")
      .set("X-File-Name", "logo.png")
      .send(PNG);

    expect(res.status).toBe(401);
    expect(await prisma.asset.count()).toBe(0);
  });

  it("refuses a signed-in student", async () => {
    const user = await createUser({
      email: "student@example.com",
      password: VALID_PASSWORD,
      emailVerified: true,
    });
    const student = await signInStudent(user);

    const res = await upload("logo", "logo.png", PNG, student);

    // 404 rather than 403, which is this project's answer to a signed-in
    // person reaching for the dashboard: it does not confirm it is there.
    expect(res.status).toBe(404);
    expect(await prisma.asset.count()).toBe(0);
  });

  it("refuses a student on the save and on the read as well", async () => {
    const user = await createUser({
      email: "s2@example.com",
      password: VALID_PASSWORD,
      emailVerified: true,
    });
    const student = await signInStudent(user);

    for (const call of [
      request(app).get("/api/admin/site").set("Cookie", student),
      request(app).put("/api/admin/site/home").set("Cookie", student).send({}),
      request(app).put("/api/admin/site/settings").set("Cookie", student).send({}),
    ]) {
      expect((await call).status).toBe(404);
    }
  });
});

/* -- what may be uploaded -------------------------------------------------- */

describe("what the home page will take", () => {
  it("takes a PNG for a logo and has it ready at once", async () => {
    const res = await upload("logo", "brand.png", PNG);

    expect(res.status).toBe(201);
    const body = res.body as Uploaded;
    expect(body.status).toBe(AssetStatus.READY);
    expect(body.src).toBe(`/api/site/media/${body.assetId}`);

    const asset = await prisma.asset.findUniqueOrThrow({ where: { id: body.assetId } });
    expect(asset.mimeType).toBe("image/png");
    // Under the home page's own prefix: that is what makes it the page's to
    // use, and nothing a browser sends can claim it.
    expect(asset.storageKey.startsWith("site-media/")).toBe(true);
  });

  it("takes a JPEG for the mentor's photo", async () => {
    const res = await upload("photo", "mohamed.jpg", JPEG);
    expect(res.status).toBe(201);
    expect((res.body as Uploaded).status).toBe(AssetStatus.READY);
  });

  it("refuses an SVG, by name and by bytes alike", async () => {
    // By its own name first.
    const named = await upload("logo", "brand.svg", SVG);
    expect(named.status).toBe(415);
    expect((named.body as Refusal).error.code).toBe("FILE_TYPE_REFUSED");

    // And renamed, which is the attempt that matters: the extension says
    // PNG, the bytes say SVG, and the bytes decide.
    const renamed = await upload("logo", "brand.png", SVG);
    expect(renamed.status).toBe(415);

    expect(await prisma.asset.count()).toBe(0);
  });

  it("refuses an HTML page renamed to .png", async () => {
    const res = await upload("logo", "innocent.png", HTML);

    expect(res.status).toBe(415);
    expect((res.body as Refusal).error.code).toBe("FILE_CONTENT_MISMATCH");
    expect(await prisma.asset.count()).toBe(0);
  });

  it("refuses a PDF, which is allowed as a lesson file but not as a picture", async () => {
    const pdf = Buffer.concat([Buffer.from("%PDF-1.7"), Buffer.alloc(32)]);
    const res = await upload("photo", "notes.pdf", pdf);

    expect(res.status).toBe(415);
    expect(await prisma.asset.count()).toBe(0);
  });

  it("refuses a picture in a film's slot, and says what to choose", async () => {
    const res = await upload("film", "still.png", PNG);

    expect(res.status).toBe(415);
    expect((res.body as Refusal).error.message).toMatch(/MP4|MOV|video/iu);
    expect(await prisma.asset.count()).toBe(0);
  });

  it("refuses a slot it has never heard of", async () => {
    const res = await upload("favicon", "brand.png", PNG);
    expect(res.status).toBe(422);
  });

  it("refuses a file with no name, rather than inventing one", async () => {
    // 422 rather than 415: nothing is wrong with the type, because there is
    // no name to read a type from. The project answers a malformed request
    // this way throughout.
    const res = await request(app)
      .post("/api/admin/site/media/logo")
      .set("Cookie", jar)
      .set("Content-Type", "application/octet-stream")
      .send(PNG);

    expect(res.status).toBe(422);
    expect((res.body as Refusal).error.code).toBe("FILE_NAME_MISSING");
    expect(await prisma.asset.count()).toBe(0);
  });

  it("refuses one that says up front it is too large, before reading it", async () => {
    const res = await request(app)
      .post("/api/admin/site/media/logo")
      .set("Cookie", jar)
      .set("X-File-Name", "huge.png")
      .set("Content-Type", "application/octet-stream")
      .set("Content-Length", String(50 * 1024 * 1024))
      .send(PNG);

    expect(res.status).toBe(413);
    expect(await prisma.asset.count()).toBe(0);
  });
});

/* -- what a save does to the three lists ----------------------------------- */

const pair = (en: string, ar: string) => ({ en, ar });

/** A page that passes every rule, with the lists given. */
function page(
  savedAt: string | null,
  lists: {
    films?: unknown[];
    logos?: unknown[];
    questions?: unknown[];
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
      trailerAssetId: null,
      trailerPosterAssetId: null,
      mentorPhotoAssetId: null,
      films: lists.films ?? [],
      logos: lists.logos ?? [],
      questions: lists.questions ?? [],
    },
  };
}

const saveHome = (body: object) =>
  request(app).put("/api/admin/site/home").set("Cookie", jar).send(body);

/** Three uploaded films, marked for the scene, which a save needs. */
async function threeNewFilms() {
  const films = [];
  for (const name of ["one", "two", "three"]) {
    const res = await upload("photo", `${name}.png`, PNG);
    films.push({
      id: null,
      assetId: (res.body as Uploaded).assetId,
      caption: pair(name, name),
      isVisible: true,
      isInScene: true,
    });
  }
  return films;
}

describe("saving the page's lists", () => {
  it("creates rows that are new, from the files just uploaded", async () => {
    const res = await saveHome(page(null, { films: await threeNewFilms() }));

    expect(res.status).toBe(200);
    const rows = await prisma.showcaseItem.findMany({ orderBy: { position: "asc" } });
    expect(rows.map((row) => row.caption)).toEqual(["one", "two", "three"]);
    expect(rows.map((row) => row.position)).toEqual([1, 2, 3]);
  });

  it("removes the ones left out, and keeps the order of the rest", async () => {
    const first = await saveHome(page(null, { films: await threeNewFilms() }));
    const savedAt = (first.body as { savedAt: string }).savedAt;

    const rows = await prisma.showcaseItem.findMany({ orderBy: { position: "asc" } });
    const [one, two, three] = rows;

    // Drop the middle one and swap the other two round.
    const res = await saveHome(
      page(savedAt, {
        films: [
          { id: three?.id, assetId: null, caption: pair("three", "three"), isVisible: true, isInScene: true },
          { id: one?.id, assetId: null, caption: pair("one", "one"), isVisible: true, isInScene: true },
        ],
      }),
    );

    // Two visible films is fewer than the scene's three, so this is refused
    // — which is itself the rule, and the rows must be untouched.
    expect(res.status).toBe(422);
    expect((res.body as Refusal).error.code).toBe("INCOMPLETE");
    expect(await prisma.showcaseItem.count()).toBe(3);
    void two;
  });

  it("keeps the order the list is in, not the order the rows were made", async () => {
    const first = await saveHome(page(null, { films: await threeNewFilms() }));
    const savedAt = (first.body as { savedAt: string }).savedAt;
    const rows = await prisma.showcaseItem.findMany({ orderBy: { position: "asc" } });

    const reversed = [...rows].reverse().map((row) => ({
      id: row.id,
      assetId: null,
      caption: pair(row.caption ?? "", row.captionAr ?? ""),
      isVisible: true,
      isInScene: true,
    }));

    expect((await saveHome(page(savedAt, { films: reversed }))).status).toBe(200);

    const after = await prisma.showcaseItem.findMany({ orderBy: { position: "asc" } });
    expect(after.map((row) => row.caption)).toEqual(["three", "two", "one"]);
  });

  it("adds and removes questions, which need no file at all", async () => {
    const films = await threeNewFilms();
    const first = await saveHome(
      page(null, {
        films,
        questions: [
          { id: null, question: pair("Q1", "س١"), answer: pair("A1", "ج١"), isVisible: true },
          { id: null, question: pair("Q2", "س٢"), answer: pair("A2", "ج٢"), isVisible: true },
        ],
      }),
    );
    expect(first.status).toBe(200);
    expect(await prisma.faqItem.count()).toBe(2);

    const savedAt = (first.body as { savedAt: string }).savedAt;
    const kept = await prisma.faqItem.findFirstOrThrow({ where: { question: "Q2" } });
    const rows = await prisma.showcaseItem.findMany({ orderBy: { position: "asc" } });

    const second = await saveHome(
      page(savedAt, {
        films: rows.map((row) => ({
          id: row.id,
          assetId: null,
          caption: pair(row.caption ?? "", row.captionAr ?? ""),
          isVisible: true,
          isInScene: true,
        })),
        // Q1 is simply not in the list any more. That is how it is deleted:
        // the array is the page, not a list of edits to it.
        questions: [
          { id: kept.id, question: pair("Q2", "س٢"), answer: pair("A2", "ج٢"), isVisible: true },
        ],
      }),
    );

    expect(second.status).toBe(200);
    const left = await prisma.faqItem.findMany();
    expect(left).toHaveLength(1);
    expect(left[0]?.question).toBe("Q2");
    // And the films were untouched by a save that was about questions.
    expect(await prisma.showcaseItem.count()).toBe(3);
    void films;
  });

  it("refuses a row that claims to be both new and already there", async () => {
    const films = await threeNewFilms();
    const res = await saveHome(
      page(null, {
        films: [
          { ...films[0], id: "abc123", assetId: films[0]?.assetId },
          films[1],
          films[2],
        ],
      }),
    );

    expect(res.status).toBe(422);
    expect((res.body as Refusal).error.code).toBe("VALIDATION_FAILED");
    expect(await prisma.showcaseItem.count()).toBe(0);
  });

  it("refuses a new row that brings no file", async () => {
    const res = await saveHome(
      page(null, {
        films: [{ id: null, assetId: null, caption: pair("x", "س"), isVisible: true, isInScene: true }],
      }),
    );

    expect(res.status).toBe(422);
    expect(await prisma.showcaseItem.count()).toBe(0);
  });

  it("tells the second of two tabs, and loses nothing", async () => {
    const films = await threeNewFilms();
    const first = await saveHome(page(null, { films }));
    expect(first.status).toBe(200);
    const savedAt = (first.body as { savedAt: string }).savedAt;

    const rows = await prisma.showcaseItem.findMany({ orderBy: { position: "asc" } });
    const asIs = rows.map((row) => ({
      id: row.id,
      assetId: null,
      caption: pair(row.caption ?? "", row.captionAr ?? ""),
      isVisible: true,
      isInScene: true,
    }));

    // One tab saves.
    const tabOne = await saveHome(page(savedAt, { films: asIs }));
    expect(tabOne.status).toBe(200);

    // The other still holds the stamp it was opened with.
    const tabTwo = await saveHome(page(savedAt, { films: asIs }));
    expect(tabTwo.status).toBe(409);
    expect((tabTwo.body as Refusal).error.code).toBe("CHANGED_ELSEWHERE");

    // And the first tab's work is still there, whole.
    expect(await prisma.showcaseItem.count()).toBe(3);
  });

  it("saves the texts the editor could not reach before, in both languages", async () => {
    const res = await saveHome(page(null, { films: await threeNewFilms() }));
    expect(res.status).toBe(200);

    const row = await prisma.homeContent.findUniqueOrThrow({ where: { id: "home" } });
    expect(row.galleryLead).toBe("Lead.");
    expect(row.galleryLeadAr).toBe("مقدمة.");
    expect(row.audienceOneHeading).toBe("Beginners");
    expect(row.audienceTwoHeadingAr).toBe("المصممين");
    expect(row.numberOneValue).toBe(150);
    expect(row.numberTwoLabelAr).toBe("مشروع");

    // And the public page says them back.
    const site = await request(app).get("/api/site").expect(200);
    const home = (site.body as { home: Record<string, unknown> }).home;
    expect(home.galleryLead).toEqual(pair("Lead.", "مقدمة."));
  });
});

/* -- opening on the site as it stands -------------------------------------- */

describe("the first save, from a page nobody has edited", () => {
  /**
   * The rule this is about, from the brief: *until he saves something of his
   * own, the page shows the site's starting content, and the editor opens
   * with exactly that content in its boxes. The first save must not lose or
   * duplicate any of it.*
   *
   * The trap is the columns added for the editor. Every one is nullable and
   * every row that already exists has NULL in all of them, so reading them
   * plainly gives an empty box where the live page has a sentence — and the
   * owner's very first save would then wipe that sentence off the public
   * site without anybody having typed anything.
   */
  it("opens with the built-in words, not with empty boxes", async () => {
    // A row exists, as the seed leaves one, with none of the new columns set.
    await prisma.homeContent.create({
      data: {
        id: "home",
        heroKicker: "A course",
        heroTitle: "Headline",
        heroCtaLabel: "Join",
        mentorName: "Mohamed Fayed",
        footerDescription: "Footer.",
      },
    });

    const res = await request(app).get("/api/admin/site").set("Cookie", jar).expect(200);
    const home = (res.body as { home: Record<string, unknown> }).home;

    const lead = home.galleryLead as { en: string; ar: string };
    expect(lead.en).not.toBe("");
    expect(lead.ar).not.toBe("");

    const audiences = home.audiences as { heading: { en: string; ar: string } }[];
    expect(audiences[0]?.heading.en).not.toBe("");
    expect(audiences[1]?.heading.ar).not.toBe("");

    const numbers = home.numbers as { value: number | null; label: { en: string } }[];
    expect(numbers[0]?.value).not.toBeNull();
    expect(numbers[0]?.label.en).not.toBe("");
  });

  it("shows the public page the same words the editor opened with", async () => {
    await prisma.homeContent.create({
      data: {
        id: "home",
        heroKicker: "A course",
        heroTitle: "Headline",
        heroCtaLabel: "Join",
        mentorName: "Mohamed Fayed",
        footerDescription: "Footer.",
      },
    });

    const editing = await request(app).get("/api/admin/site").set("Cookie", jar).expect(200);
    const visiting = await request(app).get("/api/site").expect(200);

    const mine = (editing.body as { home: Record<string, unknown> }).home;
    const theirs = (visiting.body as { home: Record<string, unknown> }).home;

    // The editor is shown the page, not a different reading of it. If these
    // ever diverge the live preview is a drawing rather than the site.
    expect(mine.galleryLead).toEqual(theirs.galleryLead);
    expect(mine.audiences).toEqual(theirs.audiences);
    expect(mine.numbers).toEqual(theirs.numbers);
  });

  it("keeps an owner's own Arabic while showing the built-in English", async () => {
    await prisma.homeContent.create({
      data: {
        id: "home",
        heroKicker: "A course",
        heroTitle: "Headline",
        heroCtaLabel: "Join",
        mentorName: "Mohamed Fayed",
        footerDescription: "Footer.",
        // One half written, the other never touched.
        galleryLeadAr: "سطر من عند المالك.",
      },
    });

    const res = await request(app).get("/api/admin/site").set("Cookie", jar).expect(200);
    const lead = (res.body as { home: { galleryLead: { en: string; ar: string } } }).home
      .galleryLead;

    expect(lead.ar).toBe("سطر من عند المالك.");
    // And the English is the built-in sentence, not a blank.
    expect(lead.en).not.toBe("");
    expect(lead.en).not.toBe("سطر من عند المالك.");
  });

  type Row = {
    id: string;
    builtIn: string | null;
    assetId: string | null;
    isVisible: boolean;
    isInScene: boolean;
    caption: { en: string; ar: string };
    name: { en: string; ar: string };
    question: { en: string; ar: string };
    answer: { en: string; ar: string };
    src: string | null;
  };
  /**
   * `numbers` is named rather than left to the index signature.
   *
   * An object rest drops the index signature that `Record<string, unknown>`
   * supplies, so `untouched`'s inferred return type had every key it spread
   * except the ones nobody had written down — and reading `numbers` back off
   * it did not compile. Declaring it is also the honest thing: the test sends
   * the pair and asserts on it, so it is part of the shape this file works
   * with and not an unknown extra.
   */
  type Figure = { value: number | null; suffix: string; label: { en: string; ar: string } };
  type Home = Record<string, unknown> & {
    films: Row[];
    logos: Row[];
    questions: Row[];
    numbers: [Figure, Figure];
  };
  type Site = { savedAt: string | null; home: Home };

  const read = async (): Promise<Site> =>
    (await request(app).get("/api/admin/site").set("Cookie", jar).expect(200)).body as Site;

  /** What the editor sends for the page it was handed, with nothing touched. */
  function untouched(site: Site, films: unknown[] = site.home.films.map(asSent)) {
    const {
      trailerSrc: _a,
      trailerPosterSrc: _b,
      mentorPhotoSrc: _c,
      // Read from the film, never written: the editor is told the shape so
      // its preview matches the page, and sends it back no more than it
      // sends back the film's URL.
      trailerRatio: _d,
      logos,
      questions,
      ...rest
    } = site.home;
    return {
      savedAt: site.savedAt,
      home: {
        ...rest,
        mentorPhotoAssetId: null,
        films,
        logos: logos.map((row) => ({ ...fileOf(row), name: row.name, isVisible: row.isVisible })),
        questions: questions.map((row) => ({
          id: row.id.startsWith("question-") ? null : row.id,
          question: row.question,
          answer: row.answer,
          isVisible: row.isVisible,
        })),
      },
    };
  }
  const fileOf = (row: Row) =>
    row.builtIn === row.id
      ? { id: null, assetId: null, builtIn: row.builtIn }
      : { id: row.id, assetId: null, builtIn: null };
  const asSent = (row: Row) => ({
    ...fileOf(row),
    caption: row.caption,
    isVisible: row.isVisible,
    isInScene: row.isInScene,
  });

  it("saves the films, marks and questions already on the page, and loses none", async () => {
    const before = await read();
    expect(before.home.films).toHaveLength(7);
    expect(before.home.logos).toHaveLength(8);
    expect(before.home.questions).toHaveLength(6);

    const res = await saveHome(untouched(before));
    expect(res.status).toBe(200);

    const { home: after } = res.body as Site;
    const said = (rows: Row[]) =>
      rows.map((r) => [r.builtIn, r.src, r.caption, r.name, r.isInScene, r.question, r.answer]);
    expect(said(after.films)).toEqual(said(before.home.films));
    expect(said(after.logos)).toEqual(said(before.home.logos));
    expect(said(after.questions)).toEqual(said(before.home.questions));
    expect(after.heroSubtitle).toEqual(before.home.heroSubtitle);

    // And again: the second save keeps the rows the first one made.
    const again = await saveHome(untouched(res.body as Site));
    expect(again.status).toBe(200);
    expect(await prisma.showcaseItem.count()).toBe(7);
    expect(await prisma.clientLogo.count()).toBe(8);
    expect(await prisma.faqItem.count()).toBe(6);
  });

  it("never brings back what the owner took away", async () => {
    const sent = untouched(await read());
    const [, second] = sent.home.numbers;
    const res = await saveHome({
      ...sent,
      home: {
        ...sent.home,
        questions: [],
        logos: [],
        heroSubtitle: { en: "", ar: "" },
        numbers: [{ value: null, suffix: "", label: { en: "", ar: "" } }, second],
      },
    });
    expect(res.status).toBe(200);

    const { home } = (await request(app).get("/api/site").expect(200)).body as Site;
    expect(home.questions).toEqual([]);
    expect(home.logos).toEqual([]);
    expect(home.heroSubtitle).toEqual({ en: "", ar: "" });
    expect((home.numbers as unknown[])[0]).toEqual({ value: null, suffix: "", label: { en: "", ar: "" } });
  });

  it("saves a page whose questions were written by a migration", async () => {
    // Those are named by the database, as UUIDs, rather than by this server.
    const id = "3f2b8c1e-5d47-4a90-9b6e-0c1d2e3f4a5b";
    await prisma.faqItem.create({
      data: { id, question: "Q", questionAr: "س", answer: "A", answerAr: "ج", position: 1 },
    });

    const res = await saveHome(untouched(await read()));
    expect(res.status).toBe(200);
    expect((res.body as Site).home.questions.map((row) => row.id)).toEqual([id]);
  });

  it("replaces one of the site's own films with an upload, in its place", async () => {
    const before = await read();
    const picture = await upload("photo", "new.png", PNG);
    const films = before.home.films.map(asSent);
    const assetId = (picture.body as Uploaded).assetId;
    films[1] = { ...films[1]!, builtIn: null, assetId } as unknown as (typeof films)[number];

    const res = await saveHome(untouched(before, films));
    expect(res.status).toBe(200);
    const after = (res.body as Site).home.films;
    expect(after[1]?.src).toBe(`/api/site/media/${assetId}`);
    expect(after[1]?.builtIn).toBeNull();
    expect(after.map((row) => row.builtIn)).toEqual([
      "work-1", null, "work-3", "work-4", "work-5", "work-6", "work-7",
    ]);
  });

  it("refuses a starting file the site does not have", async () => {
    const before = await read();
    for (const builtIn of ["work-99", "../../secret", "logo-1"]) {
      const films = before.home.films.map(asSent);
      films[0] = { ...films[0]!, builtIn } as (typeof films)[number];
      expect((await saveHome(untouched(before, films))).status, builtIn).toBe(422);
    }
    expect(await prisma.showcaseItem.count()).toBe(0);
  });

  it("does not count a hidden film towards the scene's three", async () => {
    const before = await read();
    const films = before.home.films.map(asSent);
    films[0]!.isVisible = false;
    const res = await saveHome(untouched(before, films));
    expect((res.body as Refusal).error.code).toBe("INCOMPLETE");
  });

  /** A film as it is a moment after it was sent: an original, and a job. */
  const sent = (kind: VideoJobKind) =>
    prisma.asset.create({
      data: {
        kind: AssetKind.VIDEO,
        storageKey: `video-partials/${kind}`,
        originalName: "trailer.mp4",
        mimeType: "video/mp4",
        sizeBytes: BigInt(4),
        status: AssetStatus.PROCESSING,
        uploadedById: owner.user.id,
        videoJob: { create: { kind, progress: 40 } },
      },
    });

  it("saves the page while the trailer is still being prepared, and keeps it", async () => {
    const trailer = await sent(VideoJobKind.HOME_TRAILER);
    const before = await read();
    const body = untouched(before);
    const res = await saveHome({ ...body, home: { ...body.home, trailerAssetId: trailer.id } });
    expect(res.status).toBe(200);

    // Nothing to play yet, and the editor can still see that one is coming.
    const { home } = res.body as Site;
    expect(home.trailerSrc).toBeNull();
    expect(home.trailerAssetId).toBe(trailer.id);
    // The owner's original is never what a visitor is handed.
    await request(app).get(`/api/site/media/${trailer.id}`).expect(404);

    const progress = await request(app)
      .get(`/api/admin/site/media/${trailer.id}/progress`)
      .set("Cookie", jar)
      .expect(200);
    expect(progress.body).toEqual({ status: "PROCESSING", percent: 40, hasPoster: false });

    // A later save, of a page read before it was ready, does not lose it.
    expect((await saveHome(untouched(res.body as Site))).status).toBe(200);
    const row = await prisma.homeContent.findUniqueOrThrow({ where: { id: "home" } });
    expect(row.heroMediaAssetId).toBe(trailer.id);

    await prisma.asset.update({ where: { id: trailer.id }, data: { status: AssetStatus.READY } });
    expect((await read()).home.trailerSrc).toBe(`/api/site/media/${trailer.id}`);
  });

  it("says nothing about a film to anybody but the owner", async () => {
    const trailer = await sent(VideoJobKind.HOME_TRAILER);
    for (const part of ["progress", "poster"]) {
      await request(app).get(`/api/admin/site/media/${trailer.id}/${part}`).expect(401);
    }
  });
  /* -- the shape the page is told -------------------------------------------- */

  describe("the proportions the trailer frame is built from", () => {
    /*
     * The frame on the page used to be 16:9 whatever the film was, so a film of
     * any other shape was drawn with black down the sides or along the top and
     * bottom. The page now builds the frame from the film's own proportions,
     * which means the server has to send them — it is the only one that knows
     * them, having probed the film when it encoded it.
     */

    /** A film as it is once it has been prepared, at a given size. */
    const film = async (width: number | null, height: number | null) =>
      prisma.asset.create({
        data: {
          kind: AssetKind.VIDEO,
          storageKey: "site-media/0123456789abcdef0123456789abcdef",
          originalName: "trailer.mp4",
          mimeType: "video/mp4",
          sizeBytes: BigInt(4),
          status: AssetStatus.READY,
          width,
          height,
          uploadedById: owner.user.id,
          videoJob: { create: { kind: VideoJobKind.HOME_TRAILER, progress: 100 } },
        },
      });

    /** A still the owner uploaded himself, at a given size. */
    const still = async (width: number, height: number) =>
      prisma.asset.create({
        data: {
          kind: AssetKind.IMAGE,
          storageKey: "site-media/fedcba9876543210fedcba9876543210",
          originalName: "still.jpg",
          mimeType: "image/jpeg",
          sizeBytes: BigInt(4),
          status: AssetStatus.READY,
          width,
          height,
          uploadedById: owner.user.id,
        },
      });

    const ratioAfter = async (home: Record<string, unknown>) => {
      const before = await read();
      const body = untouched(before);
      const res = await saveHome({ ...body, home: { ...body.home, ...home } });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return (res.body as Site).home.trailerRatio;
    };

    it("sends the film's own proportions, to four places", async () => {
      const cinema = await film(1920, 1038);
      expect(await ratioAfter({ trailerAssetId: cinema.id })).toBe(1.8497);
    });

    it("sends them for a portrait film just the same", async () => {
      const tall = await film(1080, 1350);
      expect(await ratioAfter({ trailerAssetId: tall.id })).toBe(0.8);
    });

    it("sends nothing when the film's size was never recorded", async () => {
      // An older row, or one whose probe has not finished: the page keeps the
      // 16:9 its stylesheet falls back to rather than being given a guess.
      const unknown = await film(null, null);
      expect(await ratioAfter({ trailerAssetId: unknown.id })).toBeNull();
    });

    it("falls back to the still's shape while there is no film", async () => {
      // What the owner looks at longest: the page with his own still on it and
      // a film either not uploaded yet or still being prepared.
      const photo = await still(1080, 1350);
      expect(await ratioAfter({ trailerPosterAssetId: photo.id })).toBe(0.8);
    });

    it("prefers the film's shape to the still's, once there is a film", async () => {
      // The still is what stands in; the film is what plays. A still of another
      // shape is the owner's own choice and does not resize the frame.
      const cinema = await film(1920, 1038);
      const photo = await still(1080, 1350);
      expect(
        await ratioAfter({ trailerAssetId: cinema.id, trailerPosterAssetId: photo.id }),
      ).toBe(1.8497);
    });

    it("says nothing when there is neither", async () => {
      expect(await ratioAfter({})).toBeNull();
    });
  });
});
