/**
 * The student's address on the picture, and what happens when it goes.
 *
 * Two halves, and the second is the one that matters more. The first is that
 * tampering is caught: the node deleted, hidden by an attribute, hidden by a
 * stylesheet rule nothing observes, emptied, or pushed off the picture. The
 * second is that an honest student is never interrupted — a rotation, a
 * resize, a theme, a language, a browser translating the page, and the mark's
 * own six-second move all have to pass without pausing anything.
 *
 * jsdom lays nothing out, so every rectangle it reports is zero. The reading
 * code treats "the player has no box either" as "cannot tell" and skips the
 * geometry, which is also what a real browser looks like for a frame or two
 * while it enters full screen — so the geometry cases are driven by stubbing
 * `getBoundingClientRect`, and everything else runs on the real DOM.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Watermark } from "../src/features/learn/Watermark";
import { LEAST_OPACITY, LEAST_SIZE, readMark, repairMark } from "../src/features/learn/watermark-watch";
import type { MarkSight, MarkTrouble } from "../src/features/learn/watermark-watch";

const EMAIL = "sara.ali@example.com";

/* -- the reading, on its own ---------------------------------------------- */

/** A mark that is perfectly fine, which each test then spoils one way. */
const fine = (over: Partial<MarkSight> = {}): MarkSight => ({
  connected: true,
  inside: true,
  text: EMAIL,
  display: "block",
  visibility: "visible",
  opacity: "0.38",
  box: { top: 100, left: 100, width: 160, height: 16 },
  player: { top: 0, left: 0, width: 800, height: 450 },
  ...over,
});

describe("reading the mark", () => {
  it("is happy with the mark as the design draws it", () => {
    expect(readMark(fine(), EMAIL)).toBeNull();
  });

  it.each([
    ["gone from the document", { connected: false }, "gone"],
    ["taken out of the player", { inside: false }, "moved"],
    ["emptied", { text: "" }, "text"],
    ["given somebody else's address", { text: "other@example.com" }, "text"],
    ["display: none", { display: "none" }, "hidden"],
    ["visibility: hidden", { visibility: "hidden" }, "hidden"],
    ["faded away", { opacity: "0" }, "hidden"],
    ["faded almost away", { opacity: String(LEAST_OPACITY / 2) }, "hidden"],
    ["shrunk to nothing", { box: { top: 10, left: 10, width: 0, height: 0 } }, "hidden"],
    [
      "shrunk too small to read",
      { box: { top: 10, left: 10, width: LEAST_SIZE - 1, height: LEAST_SIZE - 1 } },
      "hidden",
    ],
    [
      "pushed off the picture",
      { box: { top: 100, left: -4000, width: 160, height: 16 } },
      "moved",
    ],
    [
      "pushed below the picture",
      { box: { top: 5000, left: 100, width: 160, height: 16 } },
      "moved",
    ],
  ])("catches a mark %s", (_what, spoiled, expected) => {
    expect(readMark(fine(spoiled), EMAIL)).toBe(expected);
  });

  /**
   * The design's own 38% is well above the threshold.
   *
   * If it were not, every lesson would pause on its own.
   */
  it("is happy at the opacity the design uses", () => {
    expect(readMark(fine({ opacity: "0.38" }), EMAIL)).toBeNull();
  });

  /** A browser translating the page wraps the text; the address survives. */
  it("accepts a translated page that left the address alone", () => {
    expect(readMark(fine({ text: `\u200e${EMAIL}\u200e` }), EMAIL)).toBeNull();
  });

  /**
   * No layout at all is not an answer either way.
   *
   * A real browser mid-way into full screen reports zero for everything for
   * a frame or two, and a lesson that paused each time somebody pressed F
   * would be unusable.
   */
  it("says nothing about geometry when the player has no box", () => {
    expect(
      readMark(
        fine({
          box: { top: 0, left: 0, width: 0, height: 0 },
          player: { top: 0, left: 0, width: 0, height: 0 },
        }),
        EMAIL,
      ),
    ).toBeNull();
  });

  /** A mark half off the edge is still on the picture. */
  it("accepts a mark that overlaps the edge of the picture", () => {
    expect(
      readMark(fine({ box: { top: 440, left: 760, width: 160, height: 16 } }), EMAIL),
    ).toBeNull();
  });
});

describe("repairing the mark", () => {
  it("puts the address and the declarations back", () => {
    const player = document.createElement("div");
    const node = document.createElement("span");
    player.append(node);
    node.textContent = "nothing";
    node.style.setProperty("display", "none");

    repairMark(node, player, EMAIL);

    expect(node.textContent).toBe(EMAIL);
    expect(node.style.getPropertyValue("display")).toBe("block");
    // Important, because the commonest way to hide something is a stylesheet
    // rule, and an ordinary inline value loses to one of those.
    expect(node.style.getPropertyPriority("display")).toBe("important");
    expect(node.style.getPropertyPriority("opacity")).toBe("important");
  });
});

/* -- the component, watching a real DOM ----------------------------------- */

describe("the mark on the page", () => {
  let player: HTMLDivElement;
  let tampered: ReturnType<typeof vi.fn<(trouble: MarkTrouble) => void>>;

  beforeEach(() => {
    vi.useFakeTimers();
    player = document.createElement("div");
    document.body.append(player);
    tampered = vi.fn<(trouble: MarkTrouble) => void>();
  });

  afterEach(() => {
    cleanup();
    player.remove();
    vi.useRealTimers();
  });

  function show() {
    return render(<Watermark email={EMAIL} player={player} onTampered={tampered} />, {
      container: player,
    });
  }

  /** Lets the poll fire and the second look happen. */
  const settle = async () => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
  };

  it("draws the address, out of the way of screen readers", () => {
    show();
    const mark = screen.getByText(EMAIL);
    expect(mark).toHaveAttribute("aria-hidden", "true");
    // It must never take a click meant for the controls under it.
    expect(mark.className).toContain("pointer-events-none");
  });

  it("says nothing while the mark is where it should be", async () => {
    show();
    await settle();
    expect(tampered).not.toHaveBeenCalled();
  });

  it("notices the mark being hidden with an attribute, and puts it back", async () => {
    show();
    const mark = screen.getByText(EMAIL);
    mark.style.setProperty("display", "none");

    await settle();

    expect(tampered).toHaveBeenCalledWith("hidden");
    expect(mark.style.getPropertyValue("display")).toBe("block");
    expect(mark.style.getPropertyPriority("display")).toBe("important");
  });

  it("notices the address being replaced, and puts it back", async () => {
    show();
    const mark = screen.getByText(EMAIL);
    mark.textContent = "someone.else@example.com";

    await settle();

    expect(tampered).toHaveBeenCalledWith("text");
    expect(mark.textContent).toBe(EMAIL);
  });

  /**
   * The one an observer cannot see.
   *
   * A single rule in an injected stylesheet hides the mark without touching
   * the element, so no mutation is reported anywhere. This is why there is a
   * poll as well as an observer.
   */
  it("notices a stylesheet rule that nothing observes", async () => {
    show();
    const mark = screen.getByText(EMAIL);
    const spy = vi.spyOn(window, "getComputedStyle").mockImplementation(
      (node: Element) =>
        ({
          display: node === mark ? "none" : "block",
          visibility: "visible",
          opacity: "0.38",
        }) as unknown as CSSStyleDeclaration,
    );

    await settle();
    spy.mockRestore();

    expect(tampered).toHaveBeenCalledWith("hidden");
  });

  /**
   * The node deleted outright, which is the first thing anybody tries.
   *
   * The repair hands React back the same node rather than mounting a fresh
   * one. Remounting would be tidier and would crash: React removes the
   * subtree it replaces with `removeChild`, and a node that is already gone
   * is not there to remove — so the repair for a deleted mark would break
   * the page it was repairing. The test unmounts afterwards, which is where
   * that crash would show.
   */
  it("notices the mark being deleted and puts the same node back", async () => {
    const view = show();
    const mark = screen.getByText(EMAIL);
    mark.remove();

    await settle();

    expect(tampered).toHaveBeenCalledWith("gone");
    expect(player.contains(mark)).toBe(true);
    expect(mark.textContent).toBe(EMAIL);

    // React can still take it away again, which is the point of handing the
    // same node back rather than mounting a new one.
    expect(() => {
      view.unmount();
    }).not.toThrow();
  });

  /**
   * A flicker is not tampering.
   *
   * Everything is confirmed on a second look a quarter of a second later,
   * because entering full screen and rotating a phone both pass through a
   * frame where the mark has no box. A mark that was hidden and put back
   * inside that window never pauses anything.
   */
  it("lets a change that undoes itself pass", async () => {
    show();
    const mark = screen.getByText(EMAIL);
    mark.style.setProperty("display", "none");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    mark.style.removeProperty("display");
    await settle();

    expect(tampered).not.toHaveBeenCalled();
  });

  it("does nothing until the player exists", async () => {
    render(<Watermark email={EMAIL} player={null} onTampered={tampered} />);
    await settle();
    expect(tampered).not.toHaveBeenCalled();
  });

  /* -- the honest student --------------------------------------------- */

  /**
   * None of these takes the address off the screen, so none of them may stop
   * a lesson. Each one is a thing a paying student does by accident.
   */
  it("is not disturbed by the mark's own six-second move", async () => {
    show();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(tampered).not.toHaveBeenCalled();
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
  });

  it("is not disturbed by a resize or a rotation", async () => {
    show();
    for (const size of [[390, 844], [844, 390], [1440, 900]]) {
      window.innerWidth = size[0]!;
      window.innerHeight = size[1]!;
      window.dispatchEvent(new Event("resize"));
      window.dispatchEvent(new Event("orientationchange"));
    }
    await settle();
    expect(tampered).not.toHaveBeenCalled();
  });

  it("is not disturbed by the theme changing", async () => {
    show();
    document.documentElement.classList.add("dark");
    document.documentElement.setAttribute("style", "color-scheme: dark");
    await settle();
    expect(tampered).not.toHaveBeenCalled();
    document.documentElement.classList.remove("dark");
    document.documentElement.removeAttribute("style");
  });

  it("is not disturbed by the language changing", async () => {
    show();
    document.documentElement.lang = "ar";
    document.documentElement.dir = "rtl";
    player.setAttribute("dir", "rtl");
    await settle();
    expect(tampered).not.toHaveBeenCalled();
    document.documentElement.dir = "ltr";
    document.documentElement.lang = "en";
  });

  /**
   * A browser translating the page rewrites text nodes and wraps them in
   * elements of its own. The address is not a word anybody translates, so it
   * survives — and the reading is `includes`, not equality, for exactly this.
   */
  it("is not disturbed by the browser translating the page", async () => {
    show();
    const mark = screen.getByText(EMAIL);
    const font = document.createElement("font");
    font.textContent = EMAIL;
    mark.textContent = "";
    mark.append(font);
    document.documentElement.classList.add("translated-ltr");

    await settle();

    expect(tampered).not.toHaveBeenCalled();
    document.documentElement.classList.remove("translated-ltr");
  });

  /** And other things moving on the page are not the mark moving. */
  it("is not disturbed by the rest of the player changing", async () => {
    show();
    const bar = document.createElement("div");
    player.append(bar);
    bar.style.setProperty("opacity", "0");
    bar.textContent = "01:23";
    bar.remove();

    await settle();

    expect(tampered).not.toHaveBeenCalled();
  });
});
