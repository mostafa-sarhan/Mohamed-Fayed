import { describe, expect, it } from "vitest";
import { ar } from "../src/i18n/ar";
import { en } from "../src/i18n/en";
import { DICTIONARIES } from "../src/i18n/dictionaries";
import { LANGS, dirOf, localeOf, otherLang } from "../src/i18n/lang";
import { curriculumModules } from "../src/components/layout/curriculum-menu";
import { FORBIDDEN_WORDS } from "./forbidden-words";

/**
 * The two dictionaries, checked against each other.
 *
 * Most of this is already impossible: ar/ closes each file with `satisfies`
 * the type taken from en/, so a missing or extra key is a typecheck failure
 * before it is ever a test failure. These cover what a type cannot — that no
 * value was left as the English one, that nothing is blank, and that the
 * functions take the same arguments — and they fail in a way that names the
 * key, which a type error does not always do.
 */

type Node = Record<string, unknown>;

function paths(value: unknown, trail: string[] = []): string[] {
  if (value === null || typeof value !== "object") return [trail.join(".")];
  return Object.entries(value as Node).flatMap(([key, child]) => paths(child, [...trail, key]));
}

function at(dict: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((node, key) => (node as Node)?.[key], dict);
}

/**
 * An identifier rather than something anybody reads.
 *
 * The policy pages keep their answers as a list, and each entry carries the
 * `id` that its section gets in the address and that the index links to.
 * Those are the same string in both languages on purpose — they are part of
 * an address, not of a sentence — so the two checks below, which are about
 * words, skip them. Everything else in the list is still checked.
 */
function isIdentifier(path: string): boolean {
  return path.endsWith(".id");
}

describe("the dictionaries", () => {
  it("have exactly the same keys", () => {
    expect(paths(ar).sort()).toEqual(paths(en).sort());
  });

  it("have a value for every key", () => {
    for (const path of paths(en)) {
      for (const [name, dict] of [["en", en], ["ar", ar]] as const) {
        const value = at(dict, path);
        expect(value, `${name}.${path}`).toBeDefined();
        if (typeof value === "string") {
          expect(value.trim(), `${name}.${path}`).not.toBe("");
        }
      }
    }
  });

  it("agree on which values are functions, and on how many arguments they take", () => {
    for (const path of paths(en)) {
      const english = at(en, path);
      const arabic = at(ar, path);
      expect(typeof arabic, path).toBe(typeof english);
      if (typeof english === "function" && typeof arabic === "function") {
        expect(arabic.length, path).toBe(english.length);
      }
    }
  });

  /**
   * A key copied across and never translated is the failure this is for: it
   * typechecks, it renders, and it is only visible to someone who reads
   * Arabic. The exceptions are the handful of strings that are the same in
   * both on purpose.
   */
  it("do not leave English text on an Arabic page", () => {
    const sameOnPurpose = new Set([
      "common.titleSeparator",
      "common.languageLabel.ar",
      "common.languageLabel.en",
      "common.languageShort.ar",
      "common.languageShort.en",
      "auth.fields.emailPlaceholder",
      "auth.fields.passwordPlaceholder",
      "auth.signUp.termsTail",
      "auth.confirmBar.tail",
      // A studio's name, written the way the studio writes it. It stays in
      // Latin on the Arabic page, like a brand on a label.
      "nav.footer.credit.studio",
      // The cut-out numerals on the not-found page are read out as "404" in
      // both languages: it is a figure, not a word.
      "notFound.figure",
      /*
       * The dashboard's own, and all of one kind: punctuation, and the greyed
       * examples inside empty boxes. An example email address, a code mask, a
       * phone number and an amount are written the same way on both sides of
       * the switch, because that is how they are written on a form anywhere.
       */
      "admin.common.notSet",
      "admin.common.backArrow",
      "admin.students.one.separator",
      "admin.door.login.emailPlaceholder",
      "admin.door.login.recovery.placeholder",
      "admin.account.codeField.recoveryPlaceholder",
      "admin.students.grant.amountPlaceholder",
      "admin.settings.contact.whatsappPlaceholder",
      "admin.settings.contact.emailPlaceholder",
      "admin.settings.instapay.addressPlaceholder",
    ]);

    for (const path of paths(en)) {
      if (sameOnPurpose.has(path) || isIdentifier(path)) continue;
      const english = at(en, path);
      if (typeof english !== "string") continue;
      expect(at(ar, path), path).not.toBe(english);
    }
  });

  it("write Arabic in Arabic", () => {
    const arabicScript = /[\u0600-\u06FF]/;
    const exempt = new Set([
      "nav.footer.credit.studio",
      "common.titleSeparator",
      "common.languageLabel.en",
      "common.languageShort.en",
      "auth.fields.emailPlaceholder",
      "auth.fields.passwordPlaceholder",
      "auth.signUp.termsTail",
      "auth.confirmBar.tail",
      "auth.confirmBar.sent",
      "notFound.figure",
      /*
       * The dashboard's own, and all of one kind: punctuation, and the greyed
       * examples inside empty boxes. An example email address, a code mask, a
       * phone number and an amount are written the same way on both sides of
       * the switch, because that is how they are written on a form anywhere.
       */
      "admin.common.notSet",
      "admin.common.backArrow",
      "admin.students.one.separator",
      "admin.door.login.emailPlaceholder",
      "admin.door.login.recovery.placeholder",
      "admin.account.codeField.recoveryPlaceholder",
      "admin.students.grant.amountPlaceholder",
      "admin.settings.contact.whatsappPlaceholder",
      "admin.settings.contact.emailPlaceholder",
      "admin.settings.instapay.addressPlaceholder",
    ]);

    for (const path of paths(ar)) {
      if (exempt.has(path) || isIdentifier(path)) continue;
      const value = at(ar, path);
      if (typeof value !== "string") continue;
      expect(arabicScript.test(value), `${path}: ${value}`).toBe(true);
    }
  });
});

describe("the fixed terms", () => {
  /** Wording the owner has settled on, which must not drift. */
  it.each([
    ["nav.enrol", "سجل الآن"],
    ["nav.signIn", "تسجيل الدخول"],
    ["nav.account.label", "حسابي"],
    ["auth.fields.email", "الإيميل"],
    ["auth.fields.password", "كلمة السر"],
    ["nav.footer.columns.course", "الكورس"],
    ["nav.footer.socials.whatsapp", "واتساب"],
  ])("%s is %s", (path, expected) => {
    expect(at(ar, path)).toBe(expected);
  });

  /** Terms the owner has ruled out, anywhere in either dictionary. */
  it("never says a word the owner has ruled out", () => {
    for (const dict of [ar, en]) {
      for (const path of paths(dict)) {
        const value = at(dict, path);
        if (typeof value !== "string") continue;
        for (const forbidden of FORBIDDEN_WORDS) {
          expect(value.toLowerCase(), path).not.toContain(forbidden.toLowerCase());
        }
      }
    }
  });
});

describe("digits", () => {
  /**
   * Western digits in both languages. ar-EG on its own would render ٤٠٠٠,
   * which is not what the design shows anywhere — not in the price, the
   * seat count, the module numbers or a date.
   */
  it("are Western in Arabic", () => {
    const arabicIndic = /[\u0660-\u0669\u06F0-\u06F9]/;
    const locale = localeOf("ar");

    expect(new Intl.NumberFormat(locale).format(4000)).toBe("4,000");
    expect(arabicIndic.test(new Intl.NumberFormat(locale).format(1234567))).toBe(false);

    const date = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date("2027-01-04T10:00:00Z"));
    expect(arabicIndic.test(date)).toBe(false);
  });
});

describe("the languages themselves", () => {
  it("each have a dictionary", () => {
    for (const lang of LANGS) expect(DICTIONARIES[lang]).toBeDefined();
  });

  it("know their direction and their other half", () => {
    expect(dirOf("ar")).toBe("rtl");
    expect(dirOf("en")).toBe("ltr");
    expect(otherLang("ar")).toBe("en");
    expect(otherLang("en")).toBe("ar");
  });
});

describe("the curriculum menu", () => {
  it("has the same eight modules in both languages", () => {
    expect(curriculumModules("ar")).toHaveLength(8);
    expect(curriculumModules("en")).toHaveLength(8);
  });

  it("gives every module a title and a summary", () => {
    for (const lang of LANGS) {
      for (const module of curriculumModules(lang)) {
        expect(module.title.trim()).not.toBe("");
        expect(module.summary.trim()).not.toBe("");
      }
    }
  });
});
