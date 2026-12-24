import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { homeContent } from "../src/features/home/default-content";
import { Scene } from "../src/features/home/Scene";

/** The three films under the trailer, which a phone turns over one at a time. */

const content = homeContent("ar");

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const shown = (container: HTMLElement) =>
  [...container.querySelectorAll(".hm-panel")].map((panel) => panel.matches(".is-shown"));

describe("the three films on a phone", () => {
  it("starts on the middle one and goes round with the arrows", () => {
    const { container } = render(<Scene content={content} />);
    const arrows = within(container.querySelector<HTMLElement>(".hm-turn")!);
    const press = (name: string) => act(() => arrows.getByRole("button", { name }).click());

    expect(shown(container)).toEqual([false, true, false]);
    // Nothing is said until somebody turns one over.
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    press(content.gallery.next);
    expect(shown(container)).toEqual([false, false, true]);
    expect(screen.getByRole("status")).not.toBeEmptyDOMElement();

    press(content.gallery.next);
    expect(shown(container)).toEqual([true, false, false]);
    press(content.gallery.previous);
    expect(shown(container)).toEqual([false, false, true]);
  });
});
