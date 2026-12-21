import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchForGoogleIntent } from "../src/features/auth/google-intent";
import { GSI_ORIGIN, GSI_SRC, resetGoogleIdentity } from "../src/lib/google-identity";

/**
 * Starting Google's script the moment someone looks like they are going to
 * need it.
 *
 * The rule being protected: the home page talks to Google because somebody is
 * visibly on their way to a sign-in page, never because somebody might one
 * day want to sign in.
 */

let stop: (() => void) | null = null;

/** A link in the page, so the real listeners see a real event target. */
function link(href: string): HTMLAnchorElement {
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.textContent = "Sign in";
  document.body.append(anchor);
  return anchor;
}

const scripts = () => document.querySelectorAll(`script[src="${GSI_SRC}"]`);
const preconnects = () => document.querySelectorAll(`link[rel="preconnect"][href="${GSI_ORIGIN}"]`);

function send(target: Element, type: string): void {
  // pointerenter and focus do not bubble; the watcher listens in the capture
  // phase, which is what this reproduces.
  target.dispatchEvent(new Event(type, { bubbles: false, composed: true }));
}

beforeEach(() => {
  document.body.innerHTML = "";
  document.head.querySelectorAll("script, link[rel=preconnect]").forEach((node) => node.remove());
  resetGoogleIdentity();
});

afterEach(() => {
  stop?.();
  stop = null;
  resetGoogleIdentity();
  vi.restoreAllMocks();
});

describe("watching for intent", () => {
  it("asks for nothing until someone shows it", () => {
    link("/login");
    stop = watchForGoogleIntent();

    expect(scripts()).toHaveLength(0);
    expect(preconnects()).toHaveLength(0);
  });

  it("starts the load when a sign-in link is hovered", () => {
    const anchor = link("/login");
    stop = watchForGoogleIntent();

    send(anchor, "pointerenter");

    expect(scripts()).toHaveLength(1);
    expect(preconnects()).toHaveLength(1);
  });

  for (const [name, event] of [
    ["focused", "focus"],
    ["touched", "touchstart"],
  ] as const) {
    it(`starts the load when a sign-in link is ${name}`, () => {
      const anchor = link("/register");
      stop = watchForGoogleIntent();

      send(anchor, event);

      expect(scripts()).toHaveLength(1);
    });
  }

  it("counts a link inside another element", () => {
    const anchor = link("/login");
    const label = document.createElement("span");
    anchor.append(label);
    stop = watchForGoogleIntent();

    send(label, "pointerenter");

    expect(scripts()).toHaveLength(1);
  });

  it("ignores links that go somewhere else", () => {
    stop = watchForGoogleIntent();

    for (const href of ["/", "/contact", "/privacy", "/account", "/loginsomething"]) {
      send(link(href), "pointerenter");
    }

    expect(scripts()).toHaveLength(0);
    expect(preconnects()).toHaveLength(0);
  });

  it("ignores another site's /login", () => {
    stop = watchForGoogleIntent();
    send(link("https://elsewhere.example/login"), "pointerenter");

    expect(scripts()).toHaveLength(0);
  });

  it("loads once, however much hovering happens", () => {
    const first = link("/login");
    const second = link("/register");
    stop = watchForGoogleIntent();

    send(first, "pointerenter");
    send(second, "pointerenter");
    send(first, "focus");
    send(first, "pointerenter");

    expect(scripts()).toHaveLength(1);
    expect(preconnects()).toHaveLength(1);
  });

  it("stops listening once it has fired", () => {
    const anchor = link("/login");
    stop = watchForGoogleIntent();
    send(anchor, "pointerenter");

    const seen = vi.spyOn(document, "removeEventListener");
    send(anchor, "pointerenter");
    // Nothing left to remove, because it took itself off at the first hit.
    expect(seen).not.toHaveBeenCalled();
    expect(scripts()).toHaveLength(1);
  });

  it("stops when asked, and does nothing after", () => {
    const anchor = link("/login");
    const off = watchForGoogleIntent();
    off();

    send(anchor, "pointerenter");
    expect(scripts()).toHaveLength(0);
  });
});

describe("the preconnect", () => {
  it("names Google's origin, and is not anonymous", () => {
    const anchor = link("/login");
    stop = watchForGoogleIntent();
    send(anchor, "pointerenter");

    const [tag] = preconnects();
    expect(tag).toBeInstanceOf(HTMLLinkElement);
    expect(tag?.getAttribute("href")).toBe(GSI_ORIGIN);
    // The script is fetched as an ordinary classic script, so a crossorigin
    // preconnect would warm a connection it cannot use.
    expect(tag?.hasAttribute("crossorigin")).toBe(false);
  });

  it("goes up once, not once per request", () => {
    stop = watchForGoogleIntent();
    send(link("/login"), "pointerenter");
    send(link("/register"), "focus");

    expect(preconnects()).toHaveLength(1);
  });
});
