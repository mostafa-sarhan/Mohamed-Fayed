import { describe, expect, it } from "vitest";
import { longDate, relativeTime } from "../src/lib/relative-time";
import { isHandheld } from "../src/components/auth/device-shape";

const NOW = new Date("2026-12-21T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("relativeTime", () => {
  it("says just now for anything within the last minute", () => {
    expect(relativeTime(ago(0), NOW)).toBe("just now");
    expect(relativeTime(ago(30 * SECOND), NOW)).toBe("just now");
  });

  it("counts minutes, hours and days", () => {
    expect(relativeTime(ago(5 * MINUTE), NOW)).toBe("5 minutes ago");
    expect(relativeTime(ago(2 * HOUR), NOW)).toBe("2 hours ago");
    expect(relativeTime(ago(3 * DAY), NOW)).toBe("3 days ago");
  });

  it("says yesterday rather than 1 day ago", () => {
    expect(relativeTime(ago(26 * HOUR), NOW)).toBe("yesterday");
  });

  it("reaches weeks, months and years", () => {
    expect(relativeTime(ago(14 * DAY), NOW)).toBe("2 weeks ago");
    expect(relativeTime(ago(70 * DAY), NOW)).toBe("2 months ago");
    expect(relativeTime(ago(800 * DAY), NOW)).toBe("2 years ago");
  });

  it("is empty for something that is not a date", () => {
    expect(relativeTime("not a date", NOW)).toBe("");
    expect(longDate("not a date")).toBe("");
  });

  it("takes a Date as readily as a string", () => {
    expect(relativeTime(new Date(NOW.getTime() - 2 * HOUR), NOW)).toBe("2 hours ago");
  });
});

describe("longDate", () => {
  it("writes the month out, in whatever order the browser prefers", () => {
    const formatted = longDate("2027-01-04T10:00:00Z");
    expect(formatted).toMatch(/January/);
    expect(formatted).toMatch(/4/);
    expect(formatted).toMatch(/2027/);
  });
});

describe("isHandheld", () => {
  it("picks the phone glyph for phones and tablets", () => {
    expect(isHandheld("Safari on iPhone")).toBe(true);
    expect(isHandheld("Chrome on Android")).toBe(true);
    expect(isHandheld("Safari on iPad")).toBe(true);
  });

  it("picks the laptop glyph for everything else", () => {
    expect(isHandheld("Chrome on Windows")).toBe(false);
    expect(isHandheld("Firefox on macOS")).toBe(false);
    expect(isHandheld("Unknown device")).toBe(false);
  });
});
