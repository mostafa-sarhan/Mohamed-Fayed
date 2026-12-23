import { describe, expect, it } from "vitest";
import { localisedNext, pagePath, swapLang, langFromPath, LEGACY_PATHS, GOOGLE_INTENT_PATHS } from "../src/routes/paths";
import { safeNextPath } from "../src/lib/safe-next";

/**
 * `next` with a language in front of it.
 *
 * `safeNextPath` is unchanged and still does the deciding — everything it
 * refused before, it refuses here. These check the layer on top: that what
 * comes back out lands in the language the reader is in, and that nothing
 * attacker-controlled survives being prefixed.
 */

describe("localisedNext", () => {
  it("prefixes a path that carries no language", () => {
    expect(localisedNext("ar", "/account")).toBe("/ar/account");
    expect(localisedNext("en", "/account")).toBe("/en/account");
  });

  it("leaves a path that already names a language", () => {
    expect(localisedNext("ar", "/en/account")).toBe("/en/account");
    expect(localisedNext("en", "/ar/account")).toBe("/ar/account");
  });

  it("sends a missing next to that language's home page", () => {
    expect(localisedNext("ar", null)).toBe("/ar");
    expect(localisedNext("en", undefined)).toBe("/en");
    expect(localisedNext("ar", "")).toBe("/ar");
    expect(localisedNext("en", "/")).toBe("/en");
  });

  it("leaves the dashboard alone", () => {
    expect(localisedNext("ar", "/admin")).toBe("/admin");
    expect(localisedNext("ar", "/admin/students")).toBe("/admin/students");
  });

  it("keeps a query string and a hash", () => {
    expect(localisedNext("ar", "/account?tab=devices")).toBe("/ar/account?tab=devices");
    expect(localisedNext("en", "/account#devices")).toBe("/en/account#devices");
  });

  /**
   * The security property, restated here because this is the function the
   * pages now call. Anything safeNextPath refuses becomes the home page of
   * the language being read — never an address off this site.
   */
  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "http://evil.example/path",
    "evil.example",
    "javascript:alert(1)",
    "/pa\\th",
    "/\tevil",
    "/\nevil.example",
  ])("refuses %j and falls back to the language home", (next) => {
    expect(safeNextPath(next)).toBe("/");
    expect(localisedNext("ar", next)).toBe("/ar");
    expect(localisedNext("en", next)).toBe("/en");
  });

  it("never produces an address outside this site", () => {
    const hostile = ["//x", "https://x", "/\\x", "\\\\x", "/\u0000x"];
    for (const next of hostile) {
      for (const lang of ["ar", "en"] as const) {
        const result = localisedNext(lang, next);
        expect(result.startsWith(`/${lang}`)).toBe(true);
        expect(result.startsWith("//")).toBe(false);
      }
    }
  });
});

describe("reading and swapping the language in a path", () => {
  it("finds the language", () => {
    expect(langFromPath("/ar/login")).toBe("ar");
    expect(langFromPath("/en")).toBe("en");
    expect(langFromPath("/login")).toBeNull();
    expect(langFromPath("/admin/students")).toBeNull();
    expect(langFromPath("/")).toBeNull();
  });

  it("swaps only the first segment", () => {
    expect(swapLang("/ar/forgot-password", "en")).toBe("/en/forgot-password");
    expect(swapLang("/en", "ar")).toBe("/ar");
    expect(swapLang("/ar/a/b/c", "en")).toBe("/en/a/b/c");
  });

  it("puts a language on a path that has none", () => {
    expect(swapLang("/login", "ar")).toBe("/ar/login");
    expect(swapLang("/", "en")).toBe("/en");
  });
});

describe("the one list of pages", () => {
  it("builds both languages the same way", () => {
    expect(pagePath("ar", "home")).toBe("/ar");
    expect(pagePath("en", "home")).toBe("/en");
    expect(pagePath("ar", "forgotPassword")).toBe("/ar/forgot-password");
    expect(pagePath("en", "forgotPassword")).toBe("/en/forgot-password");
  });

  it("covers the addresses the already-sent emails use", () => {
    expect(LEGACY_PATHS).toEqual(
      expect.arrayContaining(["/login", "/register", "/account", "/devices", "/forgot-password", "/reset-password", "/verify-email"]),
    );
    expect(LEGACY_PATHS).not.toContain("/");
  });

  it("warms Google on both languages' sign-in pages and the old addresses", () => {
    for (const path of ["/ar/login", "/en/login", "/ar/register", "/en/register", "/login", "/register"]) {
      expect(GOOGLE_INTENT_PATHS.has(path)).toBe(true);
    }
    expect(GOOGLE_INTENT_PATHS.has("/ar/account")).toBe(false);
    expect(GOOGLE_INTENT_PATHS.has("/ar")).toBe(false);
  });
});
