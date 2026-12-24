import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { PasswordField } from "../src/components/auth/PasswordField";
import type { Lang } from "../src/i18n/lang";
import { WithLanguage } from "./helpers/i18n";

afterEach(cleanup);

function renderField(lang: Lang) {
  return render(
    <WithLanguage lang={lang}>
      <PasswordField id="password" label="Password" />
    </WithLanguage>,
  );
}

/**
 * The Show button used to sit on top of the typed password in Arabic.
 *
 * A password field is `direction: ltr` whatever the page is set in, so its
 * characters always begin at the physical left. The padding that made room
 * for the button was logical (`pe-*`) and resolved against the input's own
 * direction, landing on the right; the button's own offset was logical too
 * (`end-*`) but resolved against its wrapper, which inherits the page's — so
 * in Arabic it went to the left, over the first characters typed, with 72px
 * of empty room on the other side.
 *
 * Both are spelled physically now, which is the only way the two can agree.
 */
describe("the Show button and the room made for it", () => {
  it("reserves the space on the same side in both languages", () => {
    renderField("en");
    const english = screen.getByLabelText("Password");
    expect(english.className).toContain("pr-[72px]");
    expect(english.className).not.toContain("pe-[72px]");

    cleanup();

    renderField("ar");
    const arabic = screen.getByLabelText("Password");
    expect(arabic.className).toContain("pr-[72px]");
  });

  it("puts the button on that same side in both languages", () => {
    renderField("en");
    expect(screen.getByRole("button").className).toContain("right-1.5");
    expect(screen.getByRole("button").className).not.toContain("end-1.5");

    cleanup();

    renderField("ar");
    expect(screen.getByRole("button").className).toContain("right-1.5");
  });

  /** It is still a working toggle, in Arabic as in English. */
  it("shows and hides the password, and says which it is doing", async () => {
    const user = userEvent.setup();
    renderField("ar");

    const field = screen.getByLabelText("Password");
    const toggle = screen.getByRole("button");

    expect(field).toHaveAttribute("type", "password");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggle).toHaveAttribute("aria-controls", "password");

    await user.click(toggle);
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    expect(screen.getByRole("button")).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button"));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
  });
});
