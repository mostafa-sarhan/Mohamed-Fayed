import { useCallback, useEffect, useState } from "react";

/** How long "resend" stays locked after each press. */
export const RESEND_LOCK_SECONDS = 60;

/**
 * The countdown on every "resend" button.
 *
 * It exists for the person, not for the server — the server has its own limits
 * and they are the ones that matter. This is so that pressing a button that
 * has just sent an email does something visible, instead of nothing, which
 * reads as broken and gets pressed again.
 *
 * The lock starts on the press and not on the reply, because what it is
 * counting is "a message is on its way", which is true either way: the server
 * answers 200 whether or not it sent anything, and a refusal has still spent
 * one of the three the hour allows.
 *
 * It counts down to a **deadline** rather than subtracting a second at a time.
 * A phone that locks mid-countdown throttles timers to whatever it likes, so a
 * chain of one-second steps comes back owing most of a minute it has already
 * served. Reading the clock means coming back to the right number, and means
 * the interval only has to be frequent enough to look smooth.
 */
export function useResendLock(seconds: number = RESEND_LOCK_SECONDS) {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (endsAt === null) return;

    const tick = (): void => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSecondsLeft(left);
      // Clearing the deadline tears this effect down, so nothing is left
      // running once the lock has lifted.
      if (left === 0) setEndsAt(null);
    };

    tick();
    const timer = window.setInterval(tick, 250);

    return () => {
      window.clearInterval(timer);
    };
  }, [endsAt]);

  const start = useCallback(() => {
    setEndsAt(Date.now() + seconds * 1000);
    // Set here as well as in the effect, so the button says the right thing
    // on the render the press causes rather than a quarter of a second later.
    setSecondsLeft(seconds);
  }, [seconds]);

  return { secondsLeft, locked: secondsLeft > 0, start };
}
