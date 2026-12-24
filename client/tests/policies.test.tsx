import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POLICIES_UPDATED, updatedOn } from "../src/features/policies/policy-date";
import {
  REFUND_DAYS,
  REFUND_WATCHED_PERCENT,
  verdictOf,
} from "../src/features/policies/refund-rule";
import { DICTIONARIES } from "../src/i18n/dictionaries";
import type { Lang } from "../src/i18n/lang";
import { PrivacyPage } from "../src/pages/PrivacyPage";
import { RefundPage } from "../src/pages/RefundPage";
import { TermsPage } from "../src/pages/TermsPage";
import { WithLanguage } from "./helpers/i18n";

/**
 * The three policy pages.
 *
 * One component and three documents, so most of what is worth checking is
 * checked once: the words come from the dictionaries rather than the server,
 * the tabs lead to the other two, and the contact block draws a row only
 * when the owner has filled it in.
 */

/** What `/api/site` answers, trimmed to the two fields these pages read. */
function mockSite(settings: { whatsappNumber?: string | null; supportEmail?: string | null }) {
  const body = {
    home: {},
    settings: {
      whatsappNumber: null,
      supportEmail: null,
      ...settings,
    },
  };

  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    ),
  );
}

/** The server unreachable, which is the state a policy page must read in. */
function mockOffline() {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
}

function open(Page: () => JSX.Element, lang: Lang = "en") {
  return render(
    <MemoryRouter>
      <WithLanguage lang={lang}>
        <Page />
      </WithLanguage>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockOffline();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.querySelectorAll('meta[name="description"]').forEach((m) => {
    m.remove();
  });
});

describe("the three pages", () => {
  const pages = [
    { name: "refund", Page: RefundPage, key: "refund" },
    { name: "terms", Page: TermsPage, key: "terms" },
    { name: "privacy", Page: PrivacyPage, key: "privacy" },
  ] as const;

  for (const { name, Page, key } of pages) {
    for (const lang of ["en", "ar"] as const) {
      it(`shows the ${name} policy's own words in ${lang}`, async () => {
        open(Page, lang);
        const doc = DICTIONARIES[lang].policies[key];

        const heading =
          typeof doc.heading === "function" ? doc.heading(REFUND_DAYS) : doc.heading;
        expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(heading);
        // Every answer, as a real heading rather than a bold paragraph.
        for (const answer of doc.answers) {
          expect(screen.getByRole("heading", { level: 2, name: answer.question })).toBeVisible();
        }
      });
    }

    it(`leads from ${name} to the other two`, async () => {
      open(Page);
      const t = DICTIONARIES.en.policies;

      for (const other of ["refund", "terms", "privacy"] as const) {
        const link = await screen.findByRole("link", { name: t.tabs[other] });
        expect(link).toHaveAttribute("href", `/en/${other}`);
      }
      // And says which one you are on.
      expect(screen.getByRole("link", { name: t.tabs[key] })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });
  }

  /**
   * A policy is the page somebody opens when something has gone wrong, which
   * is exactly when the rest of the site may be down.
   */
  it("reads in full with the server unreachable", async () => {
    mockOffline();
    open(RefundPage);

    expect(await screen.findByRole("heading", { level: 1 })).toBeVisible();
    expect(screen.getAllByRole("heading", { level: 2 }).length).toBeGreaterThan(3);
  });

  it("gives every page a title and a description for sharing", async () => {
    open(TermsPage);

    await waitFor(() => {
      expect(document.title).toContain(DICTIONARIES.en.policies.terms.title);
    });
    expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(
      DICTIONARIES.en.policies.terms.description,
    );
  });

  it("dates all three from one value", () => {
    for (const lang of ["en", "ar"] as const) {
      const shown = updatedOn(lang);
      expect(shown).toContain("2026");
      expect(POLICIES_UPDATED).toBe("2026-12-24");
      // Latin digits in both, as the rest of the site uses.
      expect(shown).not.toMatch(/[\u0660-\u0669]/u);
    }
  });
});

/*
 * The refund picker.
 *
 * It explains the rule and is connected to nothing: no request, no account,
 * no promise. The two numbers it works from are the same two the words are
 * written from, so the sentence and the answer cannot disagree.
 */
describe("working out a refund", () => {
  it("is the same two numbers the words are written from", () => {
    expect(REFUND_DAYS).toBe(7);
    expect(REFUND_WATCHED_PERCENT).toBe(20);
    // The heading is written from the number, not beside it.
    expect(DICTIONARIES.en.policies.refund.heading(REFUND_DAYS)).toContain(String(REFUND_DAYS));
    expect(
      DICTIONARIES.en.policies.refund.description(REFUND_DAYS, REFUND_WATCHED_PERCENT),
    ).toContain(String(REFUND_WATCHED_PERCENT));
  });

  it("says the money comes back inside the window", () => {
    expect(verdictOf(1, 0)).toBe("inTime");
    expect(verdictOf(REFUND_DAYS, REFUND_WATCHED_PERCENT - 1)).toBe("inTime");
  });

  /** The day is checked first: too late is too late, whatever you watched. */
  it("says too late past the window, however little was watched", () => {
    expect(verdictOf(REFUND_DAYS + 1, 0)).toBe("tooLate");
    expect(verdictOf(30, 0)).toBe("tooLate");
  });

  it("says too much watched at the boundary, not one short of it", () => {
    expect(verdictOf(1, REFUND_WATCHED_PERCENT - 1)).toBe("inTime");
    expect(verdictOf(1, REFUND_WATCHED_PERCENT)).toBe("watchedTooMuch");
  });

  it("changes its answer when the picker is used, and announces it", async () => {
    const user = userEvent.setup();
    open(RefundPage);

    const t = DICTIONARIES.en.policies.refund.calculator;
    const answer = await screen.findByRole("status");
    expect(answer).toHaveTextContent(t.verdicts.inTime(REFUND_WATCHED_PERCENT).title);

    // Past the window.
    await user.click(screen.getByRole("button", { name: t.more }));
    expect(answer).toHaveTextContent(t.verdicts.tooLate(REFUND_DAYS).title);
  });

  /** Keyboard-operable, and every control named. */
  it("names each day and labels the slider", async () => {
    open(RefundPage);
    const t = DICTIONARIES.en.policies.refund;

    const group = await screen.findByRole("group", { name: t.calculator.days });
    expect(within(group).getAllByRole("button")).toHaveLength(REFUND_DAYS + 1);
    // The slider's label carries the live percentage, so match on the question.
    expect(screen.getByRole("slider", { name: new RegExp(t.calculator.watched) })).toBeVisible();
    // Which day is chosen, said out loud rather than only coloured in.
    expect(
      within(group)
        .getAllByRole("button")
        .filter((b) => b.getAttribute("aria-pressed") === "true"),
    ).toHaveLength(1);
  });
});

/*
 * The contact block.
 *
 * It reads the two settings the dashboard already writes. A row appears when
 * it has something in it, and with none of them the block is not drawn —
 * three labels with blanks beside them read as a broken page.
 */
describe("the contact block", () => {
  const heading = DICTIONARIES.en.policies.contact.heading;

  it("draws only the rows the owner has filled in", async () => {
    mockSite({ supportEmail: "hello@example.test" });
    open(RefundPage);

    expect(await screen.findByRole("heading", { name: heading })).toBeVisible();
    expect(screen.getByText("hello@example.test")).toBeVisible();
    expect(screen.getByRole("link", { name: DICTIONARIES.en.policies.contact.sendEmail })).toHaveAttribute(
      "href",
      "mailto:hello@example.test",
    );
    // No phone setting, so no phone row.
    expect(
      screen.queryByRole("link", { name: DICTIONARIES.en.policies.contact.whatsapp }),
    ).toBeNull();
  });

  it("writes a WhatsApp link from the number, digits only", async () => {
    mockSite({ whatsappNumber: "+20 100 123 4567" });
    open(RefundPage);

    expect(
      await screen.findByRole("link", { name: DICTIONARIES.en.policies.contact.whatsapp }),
    ).toHaveAttribute("href", "https://wa.me/201001234567");
  });

  it("is not drawn at all when nothing is set", async () => {
    mockSite({});
    open(RefundPage);

    // The page is up…
    expect(await screen.findByRole("heading", { level: 1 })).toBeVisible();
    // …and the block is simply absent.
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: heading })).toBeNull();
    });
  });

  /** A setting the owner cleared comes back as "", not null. */
  it("treats a cleared setting as not set", async () => {
    mockSite({ supportEmail: "   ", whatsappNumber: "" });
    open(RefundPage);

    expect(await screen.findByRole("heading", { level: 1 })).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: heading })).toBeNull();
    });
  });

  /** There is no setting for it yet, and nothing is invented to fill it. */
  it("leaves the address out until there is a setting for it", async () => {
    mockSite({ supportEmail: "hello@example.test" });
    open(RefundPage);

    expect(await screen.findByRole("heading", { name: heading })).toBeVisible();
    expect(screen.queryByText(DICTIONARIES.en.policies.contact.address)).toBeNull();
  });
});
