import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { useFocusTrap } from "../src/components/admin/useFocusTrap";

/**
 * The focus trap shared by the dialog and the navigation drawer.
 *
 * What these check is the thing that is easy to get wrong and invisible in a
 * screenshot: that the trap sets focus **once**, when it opens, and then
 * leaves it alone. Most of the dashboard's dialogs are given an inline
 * `onClose={() => setDialog(null)}`, which is a new function on every render
 * of the page behind them. If the trap's effect depends on that identity it
 * tears down and sets up again every time anything above re-renders — and
 * setting up means focusing the first field again, out from under whoever
 * was typing in the second.
 */

function Trapped({ onClose, extra }: { onClose: () => void; extra: string }) {
  const panel = useRef<HTMLDivElement>(null);
  useFocusTrap(panel, { onEscape: onClose });
  return (
    <div ref={panel}>
      <input aria-label="first" />
      <input aria-label="second" />
      <button type="button">{extra}</button>
    </div>
  );
}

/** A page that re-renders its dialog the way a real one does. */
function Page() {
  const [open, setOpen] = useState(true);
  const [tick, setTick] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setTick((n) => n + 1)}>
        something else happens
      </button>
      {open && <Trapped onClose={() => setOpen(false)} extra={`ok ${tick}`} />}
    </>
  );
}

/**
 * jsdom lays nothing out, so `offsetParent` is null on every element — and
 * the trap uses it to skip what is hidden. Without this the trap finds
 * nothing to focus and every one of these passes for the wrong reason. The
 * stand-in says what a browser says for an element that is in the document
 * and not display:none, which is what the trap is actually asking.
 */
const REAL_OFFSET_PARENT = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "offsetParent",
);

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get(this: HTMLElement) {
      return this.isConnected && this.style.display !== "none" ? this.parentElement : null;
    },
  });
});

afterAll(() => {
  if (REAL_OFFSET_PARENT) {
    Object.defineProperty(HTMLElement.prototype, "offsetParent", REAL_OFFSET_PARENT);
  }
});

describe("the focus trap", () => {
  it("puts focus on the first thing inside when it opens", () => {
    render(<Page />);
    expect(screen.getByLabelText("first")).toHaveFocus();
  });

  it("leaves focus where the person put it when the page behind re-renders", async () => {
    const user = userEvent.setup();
    render(<Page />);

    const second = screen.getByLabelText("second");
    await user.click(second);
    await user.type(second, "half a wo");
    expect(second).toHaveFocus();

    // The page behind re-renders — a refetch settling, a timer, anything —
    // and hands the dialog a brand new onClose, as every dashboard page
    // written as onClose={() => setDialog(null)} does. Nobody has touched
    // the keyboard, so focus must not move.
    screen.getByRole("button", { name: "something else happens" }).click();
    // after the re-render has settled, not in the same tick as the click
    await act(async () => {
      await Promise.resolve();
    });

    expect(second).toHaveFocus();

    // and typing carries on where it left off, into that same field and not
    // into the one the trap would have jumped back to
    await user.keyboard("rd");
    expect(second).toHaveValue("half a word");
    expect(screen.getByLabelText("first")).toHaveValue("");
  });

  it("still closes on Escape after the page behind has re-rendered", async () => {
    const user = userEvent.setup();
    render(<Page />);

    await user.click(screen.getByRole("button", { name: "something else happens" }));
    expect(screen.getByLabelText("first")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByLabelText("first")).not.toBeInTheDocument();
  });

  it("wraps Tab at both ends instead of walking out of the panel", async () => {
    const user = userEvent.setup();
    render(<Page />);

    const first = screen.getByLabelText("first");
    const last = screen.getByRole("button", { name: /^ok/ });

    last.focus();
    await user.tab();
    expect(first).toHaveFocus();

    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });
});
