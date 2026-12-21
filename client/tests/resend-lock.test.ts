import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESEND_LOCK_SECONDS, useResendLock } from "../src/features/auth/use-resend-lock";

/**
 * The countdown on its own, with the clock under control.
 *
 * Tested here rather than through a page because fake timers and Testing
 * Library's `waitFor` do not get along — `waitFor` polls on a `setInterval`
 * that fake timers never fire, so a test that mixes the two hangs instead of
 * failing. The pages assert on what the button says the moment it is pressed,
 * which needs no clock at all.
 */
beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useResendLock", () => {
  it("starts unlocked", () => {
    const { result } = renderHook(() => useResendLock());

    expect(result.current.locked).toBe(false);
    expect(result.current.secondsLeft).toBe(0);
  });

  it("locks for sixty seconds and counts down", () => {
    const { result } = renderHook(() => useResendLock());

    act(() => {
      result.current.start();
    });

    expect(result.current.locked).toBe(true);
    expect(result.current.secondsLeft).toBe(RESEND_LOCK_SECONDS);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.secondsLeft).toBe(RESEND_LOCK_SECONDS - 1);

    act(() => {
      vi.advanceTimersByTime(9000);
    });
    expect(result.current.secondsLeft).toBe(RESEND_LOCK_SECONDS - 10);
  });

  it("unlocks when it reaches zero, and stops there", () => {
    const { result } = renderHook(() => useResendLock());

    act(() => {
      result.current.start();
    });
    act(() => {
      vi.advanceTimersByTime(RESEND_LOCK_SECONDS * 1000);
    });

    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.locked).toBe(false);

    // No timer is still running: another minute does not take it negative.
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current.secondsLeft).toBe(0);
  });

  it("starts the full minute again on a second press", () => {
    const { result } = renderHook(() => useResendLock());

    act(() => {
      result.current.start();
    });
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(result.current.secondsLeft).toBe(30);

    act(() => {
      result.current.start();
    });
    expect(result.current.secondsLeft).toBe(RESEND_LOCK_SECONDS);
  });

  it("leaves no timer behind when the page goes", () => {
    const { result, unmount } = renderHook(() => useResendLock());

    act(() => {
      result.current.start();
    });
    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
