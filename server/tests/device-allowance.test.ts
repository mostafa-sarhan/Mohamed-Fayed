import { describe, expect, it } from "vitest";
import type { Session } from "@prisma/client";
import {
  cooldownEndsAt,
  DEVICE_REMOVAL_WINDOW_MS,
  DEVICE_REMOVALS_PER_WINDOW,
  DEVICE_STALE_MS,
  offerOrder,
} from "../src/lib/auth/devices.js";

/**
 * The two pieces of arithmetic behind the device allowance, on their own.
 *
 * `auth.devices.test.ts` drives the same rules through the real routes and a
 * real database, which is where they matter. These are here because the edges
 * — exactly three, exactly at the window's rim, two stale sessions at once —
 * are tedious to set up through HTTP and trivial to get wrong in the
 * arithmetic.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 28, 12, 0, 0);

const ago = (ms: number): Date => new Date(NOW - ms);

describe("when the removal allowance opens again", () => {
  it("is open while fewer than three have been spent", () => {
    expect(cooldownEndsAt([], NOW)).toBeNull();
    expect(cooldownEndsAt([ago(HOUR)], NOW)).toBeNull();
    expect(cooldownEndsAt([ago(HOUR), ago(2 * HOUR)], NOW)).toBeNull();
  });

  /**
   * Three is the allowance, so the third is allowed and the fourth is not.
   * An off-by-one here is a paying student locked out a day early.
   */
  it("closes on the third, not the second", () => {
    const two = [ago(HOUR), ago(2 * HOUR)];
    expect(cooldownEndsAt(two, NOW)).toBeNull();
    expect(cooldownEndsAt([...two, ago(3 * HOUR)], NOW)).not.toBeNull();
  });

  it("opens seven days after the oldest of the three, not the newest", () => {
    const oldest = ago(2 * DAY);
    const ends = cooldownEndsAt([ago(HOUR), ago(DAY), oldest], NOW);

    // The moment there is room for a fourth is the moment the oldest leaves
    // the window. Measuring from the newest would hold somebody two days
    // longer than the rule says.
    expect(ends?.getTime()).toBe(oldest.getTime() + DEVICE_REMOVAL_WINDOW_MS);
  });

  it("ignores removals that have already left the window", () => {
    const old = ago(DEVICE_REMOVAL_WINDOW_MS + 1000);
    expect(cooldownEndsAt([old, ago(HOUR), ago(2 * HOUR)], NOW)).toBeNull();
  });

  /** A removal exactly seven days old is out, not in: the window is open at
      its far end, so the student is let through on the day rather than the
      day after. */
  it("treats the window's far edge as past", () => {
    const edge = ago(DEVICE_REMOVAL_WINDOW_MS);
    expect(cooldownEndsAt([edge, ago(HOUR), ago(2 * HOUR)], NOW)).toBeNull();
  });

  it("does not report a wait that is already over", () => {
    const spent = Array.from({ length: DEVICE_REMOVALS_PER_WINDOW }, () =>
      ago(DEVICE_REMOVAL_WINDOW_MS + DAY),
    );
    expect(cooldownEndsAt(spent, NOW)).toBeNull();
  });

  it("does not care what order it is given them in", () => {
    const times = [ago(2 * DAY), ago(HOUR), ago(DAY)];
    const forwards = cooldownEndsAt(times, NOW);
    const backwards = cooldownEndsAt([...times].reverse(), NOW);
    expect(backwards?.getTime()).toBe(forwards?.getTime());
  });

  /**
   * More in the window than the allowance allows, which can only happen if
   * the allowance is lowered under an account that had already spent more.
   * The answer must still be "when there is room for one more", not "when
   * they have all gone".
   */
  it("copes with more removals in the window than the allowance", () => {
    const times = [ago(HOUR), ago(DAY), ago(2 * DAY), ago(3 * DAY), ago(4 * DAY)];
    const ends = cooldownEndsAt(times, NOW);
    // Third-newest: the one whose leaving makes room.
    expect(ends?.getTime()).toBe(ago(2 * DAY).getTime() + DEVICE_REMOVAL_WINDOW_MS);
  });
});

/* -- which device to offer first ----------------------------------------- */

function session(label: string, lastSeenAgo: number, id = label): Session {
  return {
    id,
    userId: "u1",
    kind: "STUDENT",
    deviceId: `did-${id}`,
    deviceLabel: label,
    refreshTokenHash: `hash-${id}`,
    previousRefreshTokenHash: null,
    rotatedAt: null,
    lastSeenAt: ago(lastSeenAgo),
    expiresAt: new Date(NOW + 30 * DAY),
    revokedAt: null,
    revokeReason: null,
    createdAt: ago(lastSeenAgo),
    updatedAt: ago(lastSeenAgo),
  } as Session;
}

describe("which device is offered first", () => {
  /**
   * The commonest way to meet the device screen is a cleared cookie, and
   * when that is what happened, one of the two devices in the way is the
   * very browser the person is sitting at. Offering that one first turns
   * "pick one of your two devices to lose" into "this looks like this
   * browser".
   */
  it("puts this browser's abandoned session first, and says so", () => {
    const devices = offerOrder(
      [session("Chrome on macOS", 5 * 60 * 1000), session("Chrome on macOS", 3 * DAY, "stale")],
      "Chrome on macOS",
      NOW,
    );

    expect(devices[0]?.id).toBe("stale");
    expect(devices[0]?.suggested).toBe(true);
    expect(devices[1]?.suggested).toBe(false);
  });

  it("suggests nothing when no session matches this browser", () => {
    const devices = offerOrder(
      [session("Safari on iPhone", 3 * DAY), session("Firefox on Windows", 4 * DAY)],
      "Chrome on macOS",
      NOW,
    );

    expect(devices.map((device) => device.suggested)).toEqual([false, false]);
  });

  /** A session on this browser that is still in use is somebody at the other
      end of the house, not a cookie that went. */
  it("suggests nothing when this browser's session is still being used", () => {
    const devices = offerOrder(
      [session("Chrome on macOS", HOUR), session("Safari on iPhone", 3 * DAY)],
      "Chrome on macOS",
      NOW,
    );

    expect(devices.map((device) => device.suggested)).toEqual([false, false]);
  });

  it("waits the full day before suggesting one", () => {
    const justUnder = offerOrder(
      [session("Chrome on macOS", DEVICE_STALE_MS - 1000)],
      "Chrome on macOS",
      NOW,
    );
    expect(justUnder[0]?.suggested).toBe(false);

    const justOver = offerOrder(
      [session("Chrome on macOS", DEVICE_STALE_MS)],
      "Chrome on macOS",
      NOW,
    );
    expect(justOver[0]?.suggested).toBe(true);
  });

  /**
   * Two stale sessions on this browser is a cookie that went twice, and
   * "both of these are probably you" is the same question again rather than
   * advice. Only the older is marked — of the pair it has been dead longest.
   */
  it("marks only one when two sessions both look abandoned", () => {
    const devices = offerOrder(
      [session("Chrome on macOS", 2 * DAY, "newer"), session("Chrome on macOS", 5 * DAY, "older")],
      "Chrome on macOS",
      NOW,
    );

    expect(devices.map((device) => device.id)).toEqual(["older", "newer"]);
    expect(devices.map((device) => device.suggested)).toEqual([true, false]);
  });

  it("offers every device, never only the suggested one", () => {
    const devices = offerOrder(
      [session("Chrome on macOS", 3 * DAY, "stale"), session("Safari on iPhone", HOUR, "phone")],
      "Chrome on macOS",
      NOW,
    );

    expect(devices).toHaveLength(2);
    expect(devices.map((device) => device.id).sort()).toEqual(["phone", "stale"]);
  });
});
