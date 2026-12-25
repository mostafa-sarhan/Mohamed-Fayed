import { describe, expect, it } from "vitest";
import { whatIsWrong } from "../src/features/admin/course-health";
import type { CourseOverview } from "../src/features/admin/course.api";
import type { Offer } from "../src/features/admin/pricing.api";
import type { SavedSettings } from "../src/features/home/site.api";
import { ADMIN_WORDS } from "../src/i18n/admin-words";

/**
 * What the dashboard tells the owner about his own course page.
 *
 * The rules, without a dialog or a request around them. They matter because
 * every one of them is a question he asked out loud after opening the page on
 * his own database and finding it empty: where are my lessons, where are the
 * free films, why can nobody pay.
 *
 * The rules are handed their wording, so these read it out of the English
 * dictionary: the sentences asserted below are the ones a reader sees, and a
 * sentence rewritten there without a thought for the rule it belongs to
 * fails here.
 */

const WORDS = ADMIN_WORDS.en.course.health;

/** The rules, with the English wording, which is what is asserted below. */
const wrongWith = (
  course: CourseOverview,
  offer: Offer | null,
  settings: SavedSettings | null,
) => whatIsWrong(course, offer, settings, WORDS);

function lesson(
  id: string,
  over: { visibleToStudents?: boolean; isPreview?: boolean } = {},
): CourseOverview["modules"][number]["lessons"][number] {
  return {
    id,
    title: `Lesson ${id}`,
    position: 0,
    isPreview: over.isPreview ?? false,
    isPublished: true,
    durationSec: 600,
    fileCount: 0,
    videoStatus: "READY",
    videoPercent: null,
    visibleToStudents: over.visibleToStudents ?? true,
  };
}

function course(over: Partial<CourseOverview> = {}): CourseOverview {
  const modules = over.modules ?? [
    { id: "m1", title: "One", description: null, position: 0, lessons: [lesson("a")] },
  ];
  const lessons = modules.flatMap((module) => module.lessons);

  return {
    id: "c1",
    title: "AI Commercials",
    isPublished: true,
    moduleCount: modules.length,
    lessonCount: lessons.length,
    previewCount: lessons.filter((one) => one.isPreview).length,
    ...over,
    modules,
  };
}

const OFFER: Offer = {
  priceCents: 400_000,
  isEnrollmentOpen: true,
} as Offer;

const SETTINGS = {
  whatsappNumber: "+201000000000",
  isInstapayOn: true,
  isCardPaymentOn: false,
  cardPaymentAvailable: false,
} as SavedSettings;

const keys = (notes: { key: string }[]): string[] => notes.map((note) => note.key);

describe("what the dashboard tells the owner", () => {
  it("says nothing at all when nothing is wrong", () => {
    const ok = course({
      modules: [
        {
          id: "m1",
          title: "One",
          description: null,
          position: 0,
          lessons: [lesson("a", { isPreview: true }), lesson("b")],
        },
      ],
    });
    expect(wrongWith(ok, OFFER, SETTINGS)).toEqual([]);
  });

  it("explains an unpublished course, and points at the switch", () => {
    const notes = wrongWith(course({ isPublished: false }), OFFER, SETTINGS);

    expect(keys(notes)).toContain("unpublished");
    expect(notes[0]?.sees).toBe("Nobody sees any lessons.");
    expect(notes[0]?.fix.to).toBe("/admin/course");
  });

  it("explains a published course whose every lesson is still hidden", () => {
    const hidden = course({
      modules: [
        {
          id: "m1",
          title: "One",
          description: null,
          position: 0,
          lessons: [lesson("a", { visibleToStudents: false })],
        },
      ],
    });
    const notes = wrongWith(hidden, OFFER, SETTINGS);

    expect(keys(notes)).toContain("no-visible-lessons");
    // Straight to the lesson that is holding it up, named.
    expect(notes[0]?.fix.to).toBe("/admin/course/lessons/a");
  });

  it("explains a module with no lessons in it", () => {
    const bare = course({
      modules: [{ id: "m1", title: "One", description: null, position: 0, lessons: [] }],
    });
    expect(wrongWith(bare, OFFER, SETTINGS)[0]?.why).toContain("no lessons yet");
  });

  it("explains that nothing is free to watch, and offers a lesson to make free", () => {
    const notes = wrongWith(course(), OFFER, SETTINGS);

    expect(keys(notes)).toContain("no-free");
    const free = notes.find((note) => note.key === "no-free");
    expect(free?.why).toContain("trailer");
    expect(free?.fix.to).toBe("/admin/course/lessons/a");
  });

  it("does not claim the lessons are hidden when they are simply not free", () => {
    const notes = wrongWith(course(), OFFER, SETTINGS);
    expect(keys(notes)).not.toContain("no-visible-lessons");
  });

  it("explains an unset price and a closed enrolment separately", () => {
    const notes = wrongWith(
      course(),
      { ...OFFER, priceCents: 0, isEnrollmentOpen: false },
      SETTINGS,
    );

    expect(keys(notes)).toContain("no-price");
    expect(keys(notes)).toContain("closed");
    expect(notes.find((note) => note.key === "no-price")?.fix.to).toBe("/admin/settings");
  });

  it("says which half of the payment is missing", () => {
    const noNumber = wrongWith(course(), OFFER, { ...SETTINGS, whatsappNumber: null });
    expect(noNumber.find((note) => note.key === "no-way-to-pay")?.why).toContain(
      "no WhatsApp number",
    );

    const cardOnly = wrongWith(course(), OFFER, {
      ...SETTINGS,
      isInstapayOn: false,
      isCardPaymentOn: true,
    });
    expect(cardOnly.find((note) => note.key === "no-way-to-pay")?.why).toContain(
      "no card provider is connected",
    );

    const neither = wrongWith(course(), OFFER, {
      ...SETTINGS,
      isInstapayOn: false,
      isCardPaymentOn: false,
    });
    expect(neither.find((note) => note.key === "no-way-to-pay")?.why).toContain(
      "No way to pay is switched on",
    );
  });

  it("does not nag about a way to pay when there is nothing to sell yet", () => {
    /* A course with no price has a price problem; telling him about the till
       as well is noise on top of the thing he has to fix first. */
    const notes = wrongWith(course(), { ...OFFER, priceCents: 0 }, {
      ...SETTINGS,
      isInstapayOn: false,
    });
    expect(keys(notes)).not.toContain("no-way-to-pay");
  });

  it("still says what it knows when the price could not be read", () => {
    const notes = wrongWith(course({ isPublished: false }), null, null);
    expect(keys(notes)).toEqual(["unpublished"]);
  });
});
