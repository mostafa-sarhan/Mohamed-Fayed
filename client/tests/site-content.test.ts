/**
 * The built-in page, with what the owner saved laid over it.
 *
 * The merge is where a careless change does the most damage: it decides what
 * a visitor reads, and its failures are silent — a cleared box becoming an
 * empty headline, a reordered film announcing itself as the wrong number.
 */

import { describe, expect, it } from "vitest";
import { homeContent } from "../src/features/home/default-content";
import { linesOf, mergeHomeContent } from "../src/features/home/merge-content";
import {
  whatIsMissing,
  assetIdOf,
  SCENE_FILMS,
  type EditAudience,
  type EditNumber,
  type FileState,
} from "../src/features/admin/site.api";
import { en } from "../src/i18n/en";
import { localeOf } from "../src/i18n/lang";

/** What the owner is told, in English here; Arabic has its own test. */
const missing = (home: Parameters<typeof whatIsMissing>[0]): string[] =>
  whatIsMissing(home, en.admin.home.missing, localeOf("en"));
import type { SavedHome } from "../src/features/home/site.api";

const pair = (en: string, ar: string) => ({ en, ar });

const EMPTY: SavedHome = {
  heroKicker: pair("", ""),
  heroTitle: pair("", ""),
  heroSubtitle: pair("", ""),
  heroCtaLabel: pair("", ""),
  mentorName: pair("", ""),
  mentorRole: pair("", ""),
  mentorBio: pair("", ""),
  footerDescription: pair("", ""),
  galleryLead: pair("", ""),
  audiences: [
    { heading: pair("", ""), body: pair("", "") },
    { heading: pair("", ""), body: pair("", "") },
  ],
  numbers: [
    { value: null, suffix: "", label: pair("", "") },
    { value: null, suffix: "", label: pair("", "") },
  ],

  trailerSrc: null,
  trailerPosterSrc: null,
  mentorPhotoSrc: null,
  films: [],
  logos: [],
  questions: [],
};

describe("what the owner saved, over what the site ships with", () => {
  it("keeps the built-in page when nothing has been saved", () => {
    const built = homeContent("en");
    const merged = mergeHomeContent(built, EMPTY, "en");

    expect(merged.hero.headingLines).toEqual(built.hero.headingLines);
    expect(merged.works).toEqual(built.works);
    expect(merged.faq.items).toEqual(built.faq.items);
  });

  it("gives the built-in line back when a box is cleared", () => {
    // The kinder of the two behaviours, and the only one that cannot put an
    // empty headline on a public page.
    const built = homeContent("ar");
    const merged = mergeHomeContent(built, { ...EMPTY, heroTitle: pair("Something", "") }, "ar");

    expect(merged.hero.headingLines).toEqual(built.hero.headingLines);
  });

  it("takes each language's own words", () => {
    const saved = { ...EMPTY, heroTitle: pair("In English", "بالعربية") };

    expect(mergeHomeContent(homeContent("en"), saved, "en").hero.headingLines).toEqual([
      "In English",
    ]);
    expect(mergeHomeContent(homeContent("ar"), saved, "ar").hero.headingLines).toEqual([
      "بالعربية",
    ]);
  });

  it("breaks a headline where the owner broke it", () => {
    const merged = mergeHomeContent(
      homeContent("en"),
      { ...EMPTY, heroTitle: pair("One line\nAnother line", "x") },
      "en",
    );

    expect(merged.hero.headingLines).toEqual(["One line", "Another line"]);
  });

  it("ignores blank lines in a headline", () => {
    expect(linesOf("A\n\n  \nB")).toEqual(["A", "B"]);
    expect(linesOf("   ")).toBeNull();
    expect(linesOf(null)).toBeNull();
  });

  it("leaves out a film the owner hid", () => {
    const saved: SavedHome = {
      ...EMPTY,
      films: [
        { id: "a", caption: pair("Kept", "محفوظ"), isVisible: true, isInScene: false, src: "/a", posterSrc: null },
        { id: "b", caption: pair("Hidden", "مخفي"), isVisible: false, isInScene: false, src: "/b", posterSrc: null },
      ],
    };

    const merged = mergeHomeContent(homeContent("en"), saved, "en");
    expect(merged.works.map((w) => w.caption)).toEqual(["Kept"]);
  });

  it("renumbers the films it keeps, so none announces the wrong place", () => {
    // "Video 3" said out loud by a film that is now first would be worse
    // than saying nothing at all.
    const built = homeContent("en");
    const saved: SavedHome = {
      ...EMPTY,
      films: ["a", "b"].map((id, at) => ({
        id,
        caption: pair(`Film ${String(at)}`, `فيلم ${String(at)}`),
        isVisible: true,
        isInScene: false,
        src: `/${id}`,
        posterSrc: null,
      })),
    };

    const merged = mergeHomeContent(built, saved, "en");
    expect(merged.works[0]?.index).toBe(built.works[0]?.index);
    expect(merged.works[1]?.index).toBe(built.works[1]?.index);
  });

  it("always has three films for the scene, and only ones that can play", () => {
    const film = (id: string, isInScene: boolean, src: string | null = "/x") => ({
      id,
      caption: pair("A film", "فيلم"),
      isVisible: true,
      isInScene,
      src,
      posterSrc: null,
    });
    // One of the three was swapped a moment ago and is still being prepared.
    const saved: SavedHome = {
      ...EMPTY,
      films: [film("a", true), film("b", true, null), film("c", false), film("d", true)],
    };

    const merged = mergeHomeContent(homeContent("en"), saved, "en");
    expect(merged.works.map((work) => work.id)).toEqual(["a", "c", "d"]);
    expect(merged.scene.workIds).toEqual(["a", "d", "c"]);
  });

  it("keeps the site's own three as they were composed", () => {
    const built = homeContent("en");
    const saved: SavedHome = {
      ...EMPTY,
      films: built.works.map((work) => ({
        id: `row-${work.id}`,
        builtIn: work.id,
        caption: pair(work.caption, "فيلم"),
        isVisible: true,
        isInScene: built.scene.workIds.includes(work.id),
        src: work.src,
        posterSrc: work.poster ?? null,
      })),
    };

    const merged = mergeHomeContent(built, saved, "en");
    expect(merged.scene.workIds).toEqual(built.scene.workIds.map((id) => `row-${id}`));
    expect(merged.works.map((work) => work.startAt)).toEqual(built.works.map((w) => w.startAt));
  });

  it("lets a saved page have no marks at all", () => {
    const films = ["a", "b", "c"].map((id) => ({
      id,
      caption: pair("A film", "فيلم"),
      isVisible: true,
      isInScene: true,
      src: "/x",
      posterSrc: null,
    }));
    expect(mergeHomeContent(homeContent("en"), { ...EMPTY, films }, "en").logos).toEqual([]);
    expect(mergeHomeContent(homeContent("en"), EMPTY, "en").logos).not.toEqual([]);
  });

  it("uses the owner's three when there are exactly three", () => {
    const saved: SavedHome = {
      ...EMPTY,
      films: ["a", "b", "c"].map((id) => ({
        id,
        caption: pair("A film", "فيلم"),
        isVisible: true,
        isInScene: true,
        src: "/x",
        posterSrc: null,
      })),
    };

    expect(mergeHomeContent(homeContent("en"), saved, "en").scene.workIds).toEqual(["a", "b", "c"]);
  });

  it("takes the questions the owner wrote, in their order", () => {
    const saved: SavedHome = {
      ...EMPTY,
      questions: [
        { id: "q2", question: pair("Second?", "تاني؟"), answer: pair("B", "ب"), isVisible: true },
        { id: "q1", question: pair("First?", "أول؟"), answer: pair("A", "أ"), isVisible: true },
        { id: "q0", question: pair("Hidden?", "مخفي؟"), answer: pair("C", "ج"), isVisible: false },
      ],
    };

    const merged = mergeHomeContent(homeContent("en"), saved, "en");
    expect(merged.faq.items.map((q) => q.question)).toEqual(["Second?", "First?"]);
  });

  it("keeps the parts of the page that are the product's, not the owner's", () => {
    // The four facts, the curriculum and the price copy are not in the
    // editor and must survive a save untouched.
    const built = homeContent("en");
    const merged = mergeHomeContent(built, { ...EMPTY, heroTitle: pair("New", "جديد") }, "en");

    expect(merged.facts).toEqual(built.facts);
    expect(merged.curriculum).toEqual(built.curriculum);
    expect(merged.price.includes).toEqual(built.price.includes);
    expect(merged.meta).toEqual(built.meta);
  });
});

const READY: FileState = { fileId: null, src: "/x", posterSrc: null, state: "ready", percent: 100 };

describe("what stops a page being saved", () => {
  const complete = {
    heroKicker: pair("A course", "كورس"),
    heroTitle: pair("A headline", "عنوان"),
    heroSubtitle: pair("", ""),
    heroCtaLabel: pair("Join", "اشترك"),
    mentorName: pair("A name", "اسم"),
    mentorRole: pair("", ""),
    mentorBio: pair("", ""),
    footerDescription: pair("A sentence", "جملة"),
    galleryLead: pair("Real work", "شغل حقيقي"),
    audiences: [
      { heading: pair("Beginners", "المبتدئين"), body: pair("Start.", "ابدأ.") },
      { heading: pair("Designers", "المصممين"), body: pair("Further.", "أبعد.") },
    ] as [EditAudience, EditAudience],
    numbers: [
      { value: 150, suffix: "+", label: pair("Brands", "براند") },
      { value: 320, suffix: "+", label: pair("Projects", "مشروع") },
    ] as [EditNumber, EditNumber],
    trailerAssetId: null,
    trailer: READY,
    trailerPosterAssetId: null,
    trailerPosterSrc: null,
    mentorPhotoAssetId: null,
    mentorPhotoSrc: null,
    films: ["a", "b", "c"].map((id) => ({
      rowId: id,
      id,
      assetId: null,
      builtIn: null,
      startsAs: null,
      film: READY,
      caption: pair("A film", "فيلم"),
      isVisible: true,
      isInScene: true,
    })),
    logos: [],
    questions: [],
  };

  it("nothing, when it is complete", () => {
    expect(missing(complete)).toEqual([]);
  });

  it("an empty box, named with its language", () => {
    const problems = missing({ ...complete, heroTitle: pair("A headline", "") });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/headline is empty in Arabic/i);
  });

  it("every empty box at once", () => {
    const problems = missing({
      ...complete,
      heroTitle: pair("", ""),
      heroCtaLabel: pair("", "اشترك"),
    });

    expect(problems.join(" ")).toMatch(/headline/i);
    expect(problems.join(" ")).toMatch(/join button/i);
  });

  it("a dark scene that is not exactly three films", () => {
    for (const marked of [0, 1, 2]) {
      const problems = missing({
        ...complete,
        films: complete.films.map((film, at) => ({ ...film, isInScene: at < marked })),
      });
      expect(problems.join(" "), `${String(marked)} marked`).toMatch(
        new RegExp(`exactly ${String(SCENE_FILMS)} videos`, "i"),
      );
    }
  });

  it("a film with a caption in one language only", () => {
    const problems = missing({
      ...complete,
      films: complete.films.map((film, at) =>
        at === 0 ? { ...film, caption: pair("Only English", "") } : film,
      ),
    });
    expect(problems.join(" ")).toMatch(/video has no name/i);
  });
});

describe("reading an id back out of a picture's address", () => {
  it("takes the last part", () => {
    expect(assetIdOf("/api/site/media/abc123")).toBe("abc123");
  });

  it("leaves nothing as nothing", () => {
    expect(assetIdOf(null)).toBeNull();
    expect(assetIdOf("/api/site/media/")).toBeNull();
  });
});
