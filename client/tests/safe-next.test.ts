import { describe, expect, it } from "vitest";
import { DEFAULT_NEXT, safeNextPath } from "../src/lib/safe-next";

describe("safeNextPath", () => {
  it("keeps a plain path inside the site", () => {
    expect(safeNextPath("/account")).toBe("/account");
    expect(safeNextPath("/")).toBe("/");
    expect(safeNextPath("/courses/ai-commercials/lesson-3")).toBe("/courses/ai-commercials/lesson-3");
  });

  it("keeps a query string and a hash", () => {
    expect(safeNextPath("/account?tab=billing")).toBe("/account?tab=billing");
    expect(safeNextPath("/#program")).toBe("/#program");
  });

  it("falls back when there is nothing to go on", () => {
    expect(safeNextPath(null)).toBe(DEFAULT_NEXT);
    expect(safeNextPath(undefined)).toBe(DEFAULT_NEXT);
    expect(safeNextPath("")).toBe(DEFAULT_NEXT);
  });

  it("refuses a protocol-relative URL", () => {
    // The dangerous one: browsers read "//host" as "https://host".
    expect(safeNextPath("//evil.com")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("//evil.com/path")).toBe(DEFAULT_NEXT);
  });

  it("refuses a backslash standing in for a slash", () => {
    expect(safeNextPath("/\\evil.com")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("/\\/evil.com")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("\\\\evil.com")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("/account\\..\\evil")).toBe(DEFAULT_NEXT);
  });

  it("refuses an absolute URL", () => {
    expect(safeNextPath("https://evil.com")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("http://evil.com")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("javascript:alert(1)")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("data:text/html,<script>")).toBe(DEFAULT_NEXT);
  });

  it("refuses a relative path, which could climb out", () => {
    expect(safeNextPath("account")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("../admin")).toBe(DEFAULT_NEXT);
  });

  it("refuses control characters a parser might strip", () => {
    // "/\t/evil.com" can be read as "//evil.com" once the tab is dropped.
    expect(safeNextPath("/\t/evil.com")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("/\n/evil.com")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("/account\u0000")).toBe(DEFAULT_NEXT);
  });
});
