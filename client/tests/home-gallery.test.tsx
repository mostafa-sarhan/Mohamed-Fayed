import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Gallery } from "../src/features/home/Gallery";
import { Scene } from "../src/features/home/Scene";
import { homeContent } from "../src/features/home/default-content";
import { WithLanguage } from "./helpers/i18n";

/**
 * When the work slider moves on by itself and when it waits.
 *
 * The rule it used to follow was the opposite one, so these are not
 * decorative tests: a mouse resting on the slider must stop it, a finger must
 * never be able to stop it for good, and the film in the middle goes on
 * playing either way.
 *
 * jsdom has no layout and no real hover, so the slider is given a stand-in
 * IntersectionObserver that reports everything on screen, and hover is sent
 * as the pointer events a browser would send. That is exactly the surface the
 * component reads, so the test is on the real decision, not on a mock of it.
 */

/** Matches EVERY_MS in Gallery.tsx. */
const EVERY_MS = 2100;

/** Matches RESUME_MS in Gallery.tsx. */
const RESUME_MS = 1000;

/** Matches the delay after which the cards are dealt out. */
const DEAL_MS = 1400;

function mouse(extra: Record<string, unknown> = {}) {
  return { pointerType: "mouse", clientX: 0, ...extra };
}

function touch(extra: Record<string, unknown> = {}) {
  return { pointerType: "touch", clientX: 0, ...extra };
}

beforeEach(() => {
  vi.useFakeTimers();

  // Everything is on screen. The real one needs a viewport jsdom has not got.
  class AllOnScreen implements IntersectionObserver {
    readonly root = null;
    readonly rootMargin = "";
    readonly thresholds: readonly number[] = [];
    constructor(private readonly fire: IntersectionObserverCallback) {}
    observe(target: Element): void {
      this.fire(
        [{ isIntersecting: true, target } as unknown as IntersectionObserverEntry],
        this,
      );
    }
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", AllOnScreen);

  // jsdom has no media pipeline; the slider only needs these to resolve.
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

function show() {
  const content = homeContent("en");
  render(
    <WithLanguage lang="en">
      <Gallery content={content} />
    </WithLanguage>,
  );
  const slider = screen.getByRole("group", { name: content.gallery.label });
  // Past the dealing-out, into the state where it moves by itself.
  act(() => {
    vi.advanceTimersByTime(DEAL_MS);
  });
  return { slider, content };
}

/** The caption of the card currently in the middle. */
function middle(): string {
  const card = document.querySelector(".hm-card.is-middle");
  return card?.querySelector("figcaption")?.textContent ?? "";
}

/**
 * Moves the clock on, then lets React settle.
 *
 * Effects run when act() returns, so a timer that starts another one has to
 * be given its own call: the interval the slider sets up on carrying on again
 * does not exist until the act() that resumed it has finished.
 */
function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("the work slider by itself", () => {
  it("moves on", () => {
    show();
    const first = middle();
    wait(EVERY_MS + 50);
    expect(middle()).not.toBe(first);
  });
});

describe("a mouse resting on it", () => {
  it("stops it moving on", () => {
    const { slider } = show();
    fireEvent.pointerEnter(slider, mouse());
    const held = middle();

    wait(EVERY_MS * 3);
    expect(middle()).toBe(held);
  });

  it("leaves the film in the middle playing", () => {
    const { slider } = show();
    fireEvent.pointerEnter(slider, mouse());
    wait(EVERY_MS * 2);

    // Pausing the picture is what a press does, and nothing has been pressed.
    expect(document.querySelector(".hm-card.is-middle")).not.toHaveClass("is-held");
    expect(document.querySelector(".hm-card.is-middle .hm-film video")).toBeInTheDocument();
  });

  it("carries on about a second after it leaves", () => {
    const { slider } = show();
    fireEvent.pointerEnter(slider, mouse());
    const held = middle();
    wait(EVERY_MS * 2);
    expect(middle()).toBe(held);

    fireEvent.pointerLeave(slider, mouse());

    // Still waiting a moment after the mouse has gone.
    wait(RESUME_MS - 100);
    expect(middle()).toBe(held);

    wait(200);
    wait(EVERY_MS + 50);
    expect(middle()).not.toBe(held);
  });

  it("still answers the arrows while it waits", () => {
    const { slider, content } = show();
    fireEvent.pointerEnter(slider, mouse());
    const held = middle();

    fireEvent.click(screen.getByRole("button", { name: content.gallery.next }));
    expect(middle()).not.toBe(held);
  });
});

describe("a finger", () => {
  it("does not stop it, having no hover to end", () => {
    const { slider } = show();
    fireEvent.pointerEnter(slider, touch());
    const first = middle();

    wait(EVERY_MS + 50);
    expect(middle()).not.toBe(first);
  });

  it("does not leave it stuck after a tap", () => {
    const { slider } = show();
    fireEvent.pointerDown(slider, touch());
    fireEvent.pointerUp(slider, touch());
    // A tap on a control leaves focus behind it; that is not keyboard focus.
    fireEvent.focus(slider);
    const first = middle();

    wait(EVERY_MS + 50);
    expect(middle()).not.toBe(first);
  });
});

describe("the keyboard", () => {
  it("stops it while focus is inside, and carries on after it leaves", () => {
    const { slider } = show();
    fireEvent.focus(slider);
    const held = middle();

    wait(EVERY_MS * 3);
    expect(middle()).toBe(held);

    fireEvent.blur(slider);
    wait(RESUME_MS + 50);
    wait(EVERY_MS + 50);
    expect(middle()).not.toBe(held);
  });

  it("still answers the arrow keys while it waits", () => {
    const { slider } = show();
    fireEvent.focus(slider);
    const held = middle();

    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(middle()).not.toBe(held);
  });
});

describe("the dark studio above it", () => {
  it("draws its films with nothing over them", () => {
    const content = homeContent("en");
    render(
      <WithLanguage lang="en">
        <Scene content={content} />
      </WithLanguage>,
    );

    const panels = document.querySelectorAll(".hm-panel");
    expect(panels.length).toBe(content.scene.workIds.length);
    for (const panel of panels) {
      // The cover that used to be faded in by --light, and the hole the
      // pointer lamp cut in it, are both gone: a film and nothing else.
      expect(panel.querySelector("i")).toBeNull();
      expect(panel.querySelector("video")).toBeInTheDocument();
      expect(panel.getAttribute("style")).toBeNull();
    }
  });

  it("sets no light and no lamp position as the page moves", () => {
    const content = homeContent("en");
    render(
      <WithLanguage lang="en">
        <Scene content={content} />
      </WithLanguage>,
    );

    const pin = document.querySelector<HTMLElement>(".hm-scene .hm-pin");
    fireEvent.pointerMove(pin as HTMLElement, mouse({ clientX: 40, clientY: 40 }));

    for (const panel of document.querySelectorAll<HTMLElement>(".hm-panel")) {
      expect(panel.style.getPropertyValue("--light")).toBe("");
      expect(panel.style.getPropertyValue("--x")).toBe("");
      expect(panel.style.getPropertyValue("--y")).toBe("");
    }
  });
});
