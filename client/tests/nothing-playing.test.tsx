import { render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { useNothingPlaying } from "../src/lib/use-nothing-playing";

/**
 * The guard that keeps one modal off a playing film.
 *
 * Its whole job is to notice media it did not create and was not told about:
 * the home page's showreel and piece to camera are rendered by other
 * components, start and stop on their own, and come and go with the carousel.
 * So the test adds and moves films the same way — by hand, behind the hook's
 * back.
 */
function Probe() {
  return <p>{useNothingPlaying() ? "quiet" : "playing"}</p>;
}

/**
 * jsdom has no playback at all, so `paused` is defined rather than played.
 *
 * A film with controls by default: that is what "a film" means here. The
 * site's wallpaper has its own helper below.
 */
function film(playing: boolean): HTMLVideoElement {
  const element = document.createElement("video");
  element.controls = true;
  Object.defineProperty(element, "paused", { value: !playing, configurable: true });
  document.body.append(element);
  return element;
}

/**
 * The site's decoration: `muted loop`, no controls, nobody pressed play.
 *
 * The hero, the scene, the gallery tiles and the picture beside every sign-in
 * form are all this.
 */
function wallpaper(): HTMLVideoElement {
  const element = document.createElement("video");
  element.muted = true;
  element.loop = true;
  Object.defineProperty(element, "paused", { value: false, configurable: true });
  document.body.append(element);
  return element;
}

function setPaused(element: HTMLMediaElement, paused: boolean, event: string): void {
  Object.defineProperty(element, "paused", { value: paused, configurable: true });
  act(() => {
    element.dispatchEvent(new Event(event));
  });
}

afterEach(() => {
  for (const element of document.querySelectorAll("video, audio")) element.remove();
});

describe("whether anything is playing", () => {
  it("is quiet with no media on the page at all", () => {
    render(<Probe />);
    expect(screen.getByText("quiet")).toBeInTheDocument();
  });

  it("is quiet with a film that is only sitting there", () => {
    film(false);
    render(<Probe />);
    expect(screen.getByText("quiet")).toBeInTheDocument();
  });

  /**
   * The film may already be running before the hook is ever mounted — an
   * autoplaying showreel starts on the home page's first paint, and its
   * `play` is in the past by the time anything asks. So the document is read
   * once on mount rather than only listened to.
   */
  it("sees a film that was already playing before it looked", () => {
    film(true);
    render(<Probe />);
    expect(screen.getByText("playing")).toBeInTheDocument();
  });

  it("hears a film that starts afterwards", () => {
    const showreel = film(false);
    render(<Probe />);
    expect(screen.getByText("quiet")).toBeInTheDocument();

    // `play` does not bubble; it is caught in the capture phase instead, which
    // is what lets one listener on the document cover every element.
    setPaused(showreel, false, "play");
    expect(screen.getByText("playing")).toBeInTheDocument();
  });

  it("hears it stop, by pause and by running to the end", () => {
    const showreel = film(true);
    render(<Probe />);

    setPaused(showreel, true, "pause");
    expect(screen.getByText("quiet")).toBeInTheDocument();

    setPaused(showreel, false, "play");
    expect(screen.getByText("playing")).toBeInTheDocument();

    // A film that finishes fires `ended` and, in some browsers, nothing else.
    setPaused(showreel, true, "ended");
    expect(screen.getByText("quiet")).toBeInTheDocument();
  });

  it("notices a film added to the page later", () => {
    render(<Probe />);
    expect(screen.getByText("quiet")).toBeInTheDocument();

    const arriving = film(false);
    setPaused(arriving, false, "play");
    expect(screen.getByText("playing")).toBeInTheDocument();
  });

  /**
   * The answer is worked out from the document each time rather than counted
   * up and down. A count would drift: an element removed while playing fires
   * no `pause`, and the box would stay shut for the rest of the visit.
   */
  it("does not stay shut after a playing film is taken off the page", () => {
    const first = film(false);
    const second = film(false);
    render(<Probe />);

    setPaused(first, false, "play");
    setPaused(second, false, "play");
    expect(screen.getByText("playing")).toBeInTheDocument();

    // Removed mid-play: nothing is fired for it, so the next event is what
    // has to come out right.
    first.remove();
    setPaused(second, true, "pause");
    expect(screen.getByText("quiet")).toBeInTheDocument();
  });

  it("counts sound as well as picture", () => {
    const sound = document.createElement("audio");
    sound.controls = true;
    Object.defineProperty(sound, "paused", { value: false, configurable: true });
    document.body.append(sound);

    render(<Probe />);
    expect(screen.getByText("playing")).toBeInTheDocument();
  });
});

/**
 * Wallpaper is not a film somebody is watching.
 *
 * This is the rule the whole guard turns on. Nearly every page of this site
 * runs a muted, looping, `aria-hidden` film behind something — the hero, the
 * scene, the gallery tiles, the picture beside every sign-in form. Counting
 * those as "a film is playing" does not protect anybody from an interruption;
 * it cancels the notice for good, on every page that has one.
 *
 * It was written that way first, and the sign-up flow proved it: the notice
 * never appeared, because the confirm page has a looping picture beside it.
 */
describe("what counts as a film somebody is watching", () => {
  it("ignores the muted looping picture behind a page", () => {
    wallpaper();
    render(<Probe />);
    expect(screen.getByText("quiet")).toBeInTheDocument();
  });

  it("ignores it even with three of them running at once", () => {
    wallpaper();
    wallpaper();
    wallpaper();
    render(<Probe />);
    expect(screen.getByText("quiet")).toBeInTheDocument();
  });

  it("counts a player somebody can drive, muted or not", () => {
    const trailer = film(true);
    trailer.muted = true;
    render(<Probe />);
    // `controls` is the tell: the trailer on the home page is exactly this.
    expect(screen.getByText("playing")).toBeInTheDocument();
  });

  it("counts anything audible, controls or not", () => {
    const element = wallpaper();
    element.muted = false;
    element.volume = 1;
    act(() => {
      element.dispatchEvent(new Event("volumechange"));
    });
    render(<Probe />);
    expect(screen.getByText("playing")).toBeInTheDocument();
  });

  /** Muting is the other way a film stops counting without stopping. */
  it("lets go when a film is muted rather than paused", () => {
    const trailer = wallpaper();
    trailer.muted = false;
    trailer.volume = 1;
    render(<Probe />);
    expect(screen.getByText("playing")).toBeInTheDocument();

    trailer.muted = true;
    act(() => {
      trailer.dispatchEvent(new Event("volumechange"));
    });
    expect(screen.getByText("quiet")).toBeInTheDocument();
  });

  it("counts a silent film filling the screen", () => {
    const element = wallpaper();
    Object.defineProperty(document, "fullscreenElement", {
      value: element,
      configurable: true,
    });
    try {
      render(<Probe />);
      expect(screen.getByText("playing")).toBeInTheDocument();
    } finally {
      Object.defineProperty(document, "fullscreenElement", {
        value: null,
        configurable: true,
      });
    }
  });
});
