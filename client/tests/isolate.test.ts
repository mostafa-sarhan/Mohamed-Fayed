/**
 * The two invisible characters that keep a name out of a sentence's grammar.
 */
import { describe, expect, it } from "vitest";
import { isolate } from "../src/i18n/isolate";

const FSI = "\u2068";
const PDI = "\u2069";

describe("isolate", () => {
  it("opens and closes an isolate around the name", () => {
    expect(isolate("01-GETTING CLIENTS")).toBe(`${FSI}01-GETTING CLIENTS${PDI}`);
  });

  it("adds nothing visible", () => {
    // What a reader sees is the name: both characters are zero width and
    // formatting-only, so stripping the Unicode Cf category leaves the name.
    expect(isolate("01-GETTING CLIENTS").replace(/\p{Cf}/gu, "")).toBe("01-GETTING CLIENTS");
  });

  it("survives being trimmed", () => {
    // Not whitespace, so a sentence built with template literals keeps them.
    expect(isolate("a name").trim()).toBe(isolate("a name"));
  });

  it("is safe on an empty name", () => {
    expect(isolate("").replace(/\p{Cf}/gu, "")).toBe("");
  });

  it("nests, so a name inside a name is still its own run", () => {
    const inner = isolate("01-A");
    expect(isolate(`before ${inner} after`)).toContain(inner);
  });
});
