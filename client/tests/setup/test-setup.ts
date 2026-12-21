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
