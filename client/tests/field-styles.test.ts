import { describe, expect, it } from "vitest";
import { borderClass, INPUT_CLASSES } from "../src/components/auth/field-styles";

describe("borderClass", () => {
  it("uses the field colour at rest and ink on focus", () => {
    expect(borderClass(false)).toContain("border-field");
    expect(borderClass(false)).toContain("focus:border-ink");
  });

  it("keeps an invalid field red even while it is focused", () => {
    // Tailwind emits `focus:` utilities after plain ones, so a shared
    // focus:border-ink would win and a focused invalid field would stop
    // looking invalid — which is what happens right after a failed submit,
    // because the first bad field is focused.
    expect(borderClass(true)).toContain("border-danger");
    expect(borderClass(true)).toContain("focus:border-danger");
    expect(borderClass(true)).not.toContain("focus:border-ink");
  });

  it("leaves the focus colour out of the shared classes", () => {
    expect(INPUT_CLASSES).not.toContain("focus:border-");
    // The ring is shared: it appears on a valid and an invalid field alike.
    expect(INPUT_CLASSES).toContain("focus:shadow-[0_0_0_4px_var(--ring)]");
  });
});
