import { configure } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Each test gets a clean document; without this, queries find the previous
// test's markup and a passing test can be passing on the wrong thing.
afterEach(() => {
  cleanup();
});

/**
 * jsdom does not implement ResizeObserver, which the Google button uses to
 * keep its width in step with the form column. A no-op stand-in is enough:
 * jsdom reports every element as zero-sized anyway, so there is no resize to
 * observe — the component's first measurement is what the tests exercise.
 */
if (!("ResizeObserver" in globalThis)) {
  class NoopResizeObserver implements ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver = NoopResizeObserver;
}

/**
 * Two more jsdom gaps, for the tests that mount the real router and so the
 * real site chrome. The navbar watches the home page's sections to highlight
 * the one in view, and the layout asks whether to animate a scroll.
 *
 * Both stand-ins answer "nothing in view" and "no preference", which is what
 * the code already falls back to and what every test here assumes.
 */
if (!("IntersectionObserver" in globalThis)) {
  class NoopIntersectionObserver implements IntersectionObserver {
    readonly root = null;
    readonly rootMargin = "";
    readonly thresholds: readonly number[] = [];
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  globalThis.IntersectionObserver = NoopIntersectionObserver;
}

if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}


/*
 * How long `findBy*` and `waitFor` may wait before giving up.
 *
 * Testing Library's own default is one second, which is generous for a
 * render and tight for one happening while six other test files are
 * building jsdom environments on the same cores. See the note in
 * vitest.config.ts: this changes no assertion, only the patience of a wait.
 */
configure({ asyncUtilTimeout: 5000 });
