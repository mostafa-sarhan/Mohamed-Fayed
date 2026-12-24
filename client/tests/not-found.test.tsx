import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFound } from "../src/features/not-found/NotFound";
import { DICTIONARIES } from "../src/i18n/dictionaries";
import { ENROL_SECTION } from "../src/routes/sections";
import { WithLanguage } from "./helpers/i18n";

/**
 * The page for an address that is not here.
 *
 * Where it is shown — and that the address stays as it was typed — is in
 * language-routing.test.tsx, which mounts the real route table. This is
 * about what it shows: the numerals, the film behind them, and the two ways
 * back.
 */

function open(lang: "ar" | "en" = "en") {
  return render(
    <MemoryRouter>
      <WithLanguage lang={lang}>
        <NotFound />
      </WithLanguage>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the not-found page", () => {
  for (const lang of ["ar", "en"] as const) {
    it(`speaks ${lang}`, () => {
      open(lang);
      const t = DICTIONARIES[lang].notFound;

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(t.title);
      expect(screen.getByText(t.lead)).toBeVisible();
      expect(screen.getByRole("link", { name: t.home })).toHaveAttribute("href", `/${lang}`);
      // There is no separate course page on the public site: the course is
      // the home page, and "see the course" means its enrol section.
      expect(screen.getByRole("link", { name: t.course })).toHaveAttribute(
        "href",
        `/${lang}#${ENROL_SECTION}`,
      );
    });
  }

  /**
   * The numerals are cut out of the page and a film plays behind them. A
   * film already in the project, with its poster — nothing new was added for
   * one page that most visitors never see.
   */
  it("plays a film the project already has, muted, with its poster", () => {
    const { container } = open();
    const film = container.querySelector("video");

    expect(film).not.toBeNull();
    expect(film?.muted).toBe(true);
    expect(film).toHaveAttribute("playsinline");
    expect(film).toHaveAttribute("poster", "/home/work-6.jpg");
    expect(film?.getAttribute("src") ?? film?.querySelector("source")?.getAttribute("src")).toBe(
      "/home/work-6.mp4",
    );
  });

  /** The figure is a picture, not a word, so it is not read out twice. */
  it("hides the numerals from a screen reader and keeps the sentence", () => {
    const { container } = open();
    const cut = container.querySelector("svg");

    expect(cut).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      DICTIONARIES.en.notFound.title,
    );
  });

  /** Nothing here should ever be indexed. */
  it("asks not to be indexed", () => {
    open();
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex");
  });
});
