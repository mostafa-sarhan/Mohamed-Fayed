import { describe, expect, it } from "vitest";
import { curriculumModules } from "../src/components/layout/curriculum-menu";
import { homeContent } from "./helpers/home";
import { LANGS } from "../src/i18n/lang";
import { FORBIDDEN_WORDS } from "./forbidden-words";

/**
 * The home page's content, checked as content rather than as markup.
 *
 * Nothing here renders anything. These are the rules the words themselves
 * have to keep — the two languages saying the same number of things, the
 * films pointing at files that exist, no brand name in a path, no English
 * left on the Arabic page — and every one of them is a rule that is easy to
 * break by editing one language and not the other, which is exactly what the
 * owner's editor will invite people to do two stages from now.
 */

const LANGUAGES = [...LANGS];

describe("both languages say the same things", () => {
  it("has the same shape in each", () => {
    const [first, ...rest] = LANGUAGES.map((lang) => shapeOf(homeContent(lang)));
    for (const other of rest) expect(other).toEqual(first);
  });

  it("names the same films, in the same order, with the same files", () => {
    const [first, ...rest] = LANGUAGES.map((lang) =>
      homeContent(lang).works.map((work) => `${work.id} ${work.src} ${work.poster}`),
    );
    for (const other of rest) expect(other).toEqual(first);
  });

  it("lights the same three films in the scene", () => {
    const [first, ...rest] = LANGUAGES.map((lang) => homeContent(lang).scene.workIds);
    for (const other of rest) expect(other).toEqual(first);
  });

  it("asks the same questions, under the same ids", () => {
    const [first, ...rest] = LANGUAGES.map((lang) =>
      homeContent(lang).faq.items.map((item) => item.id),
    );
    for (const other of rest) expect(other).toEqual(first);
  });
});

describe("what the content may not contain", () => {
  it("keeps brand names out of file paths", () => {
    // The design's own files were named for the brands in them. A file name
    // is forever and a caption is not, so what a film shows lives in its
    // caption, where it can be changed without a deploy.
    for (const lang of LANGUAGES) {
      const content = homeContent(lang);
      const paths = [
        ...content.works.flatMap((work) => [work.src, work.poster]),
        ...content.logos.map((logo) => logo.src),
        content.mentor.photo,
      ];

      for (const path of paths) {
        expect(path).toMatch(/^\/home\/(work-\d+|logo-\d+|mentor)\.(mp4|jpg|png)$/);
      }
    }
  });

  it("never says the forbidden words", () => {
    // Rule 11 of the brief: not on any screen, in either language. The words
    // themselves live in tests/forbidden-words.ts, assembled from pieces, so
    // that the files policing them do not contain them.
    for (const lang of LANGUAGES) {
      const words = JSON.stringify(homeContent(lang)).toLowerCase();
      for (const forbidden of FORBIDDEN_WORDS) {
        expect(words).not.toContain(forbidden.toLowerCase());
      }
    }
  });

  it("writes its numbers in Western digits", () => {
    // The whole site does, Arabic included: the price, the seat count and
    // "Video 3" all read 3 and not ٣.
    const words = JSON.stringify(homeContent("ar"));
    expect(words).not.toMatch(/[\u0660-\u0669]/);
  });

  it("gives every client mark a real name to be announced by", () => {
    for (const logo of homeContent("en").logos) {
      expect(logo.alt.trim().length).toBeGreaterThan(1);
      expect(logo.width).toBeGreaterThan(0);
      expect(logo.height).toBeGreaterThan(0);
    }
  });
});

describe("the scene's three films", () => {
  it("point at films that exist in the gallery", () => {
    for (const lang of LANGUAGES) {
      const content = homeContent(lang);
      for (const id of content.scene.workIds) {
        expect(content.works.map((work) => work.id)).toContain(id);
      }
    }
  });

  it("are three distinct films", () => {
    const ids = homeContent("en").scene.workIds;
    expect(new Set(ids).size).toBe(3);
  });
});

describe("the curriculum the page shows", () => {
  it("is the same eight modules the navbar menu lists", () => {
    for (const lang of LANGUAGES) {
      expect(curriculumModules(lang)).toHaveLength(8);
    }
  });

  it("gives every module something to show when it is opened", () => {
    for (const lang of LANGUAGES) {
      for (const module of curriculumModules(lang)) {
        expect(module.summary.trim()).not.toBe("");
        expect(module.points.length).toBeGreaterThan(2);
        expect(module.outcome.trim()).not.toBe("");
      }
    }
  });
});

describe("what a shared link and a search result will show", () => {
  it("has a title and a description in each language", () => {
    for (const lang of LANGUAGES) {
      const { meta } = homeContent(lang);
      expect(meta.title.trim().length).toBeGreaterThan(10);
      expect(meta.description.trim().length).toBeGreaterThan(40);
    }
  });

  it("writes the Arabic ones in Arabic", () => {
    const { meta } = homeContent("ar");
    expect(meta.title).toMatch(/[\u0600-\u06ff]/);
    expect(meta.description).toMatch(/[\u0600-\u06ff]/);
  });
});

/**
 * The shape of a content object: its keys, nested, with arrays reduced to
 * their length. Comparing two of these catches a language that is missing a
 * fact, a question or a film without caring what any of them say.
 */
function shapeOf(value: unknown): unknown {
  if (Array.isArray(value)) {
    const list: unknown[] = value;
    return { length: list.length, of: shapeOf(list[0]) };
  }
  if (typeof value === "function") return "fn";
  if (value !== null && typeof value === "object") {
    const pairs: [string, unknown][] = Object.entries(value).map(([key, nested]) => [
      key,
      shapeOf(nested),
    ]);
    pairs.sort((a, b) => a[0].localeCompare(b[0]));
    return Object.fromEntries(pairs);
  }
  return typeof value;
}
