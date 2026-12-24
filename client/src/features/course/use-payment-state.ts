import { useEffect, useRef, useState } from "react";
import { fetchPaymentState, type PaymentState } from "./payment-status";

/** How long before the page says this is taking longer than usual. */
const SLOW_AFTER_MS = 60_000;

/** How often the page asks again while it is still waiting. */
const EVERY_MS = 3000;

/** How long to keep asking at all, before giving up on its own. */
const GIVE_UP_AFTER_MS = 10 * 60 * 1000;

export type PaymentWatch = {
  payment: PaymentState | null;
  /** The server has not answered yet, or there is no such payment. */
  loading: boolean;
  missing: boolean;
  /** Still waiting, and it has been a while. */
  slow: boolean;
};

/**
 * Watches one payment until it settles.
 *
 * It asks again every few seconds while the answer is `waiting`, and stops
 * the moment it is anything else. The asking is what makes a missed webhook
 * invisible to the student: the server settles from XPay itself when the page
 * asks, so by the third or fourth question the course is open whether or not
 * a delivery ever arrived.
 *
 * It gives up after ten minutes rather than asking forever. A tab left open
 * on this page overnight should not still be making a request every three
 * seconds in the morning — and by then the answer will not change without a
 * reload anyway.
 */
export function usePaymentState(sessionId: string | undefined): PaymentWatch {
  const [payment, setPayment] = useState<PaymentState | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [slow, setSlow] = useState(false);
  const since = useRef(Date.now());

  useEffect(() => {
    if (sessionId === undefined || sessionId === "") {
      setLoading(false);
      setMissing(true);
      return;
    }

    const controller = new AbortController();
    let timer: number | undefined;
    let stopped = false;
    since.current = Date.now();

    const ask = async (): Promise<void> => {
      try {
        const answer = await fetchPaymentState(sessionId, controller.signal);
        if (stopped) return;
        setPayment(answer);
        setMissing(false);

        if (answer.state === "waiting") {
          // "Longer than usual" is measured from when the attempt was made,
          // not from when this page opened: somebody who closed the tab and
          // came back should not be told it has only just started.
          const age = Date.now() - new Date(answer.startedAt).getTime();
          setSlow(age > SLOW_AFTER_MS);

          if (Date.now() - since.current < GIVE_UP_AFTER_MS) {
            timer = window.setTimeout(() => void ask(), EVERY_MS);
          }
        }
      } catch {
        if (stopped) return;
        /*
         * Either there is no such payment, or ours is not answering.
         *
         * Both are shown the same way, and deliberately: a student has no
         * use for the difference, and a page that said "this payment is not
         * yours" would be confirming that it is somebody's.
         */
        setMissing(true);
      } finally {
        if (!stopped) setLoading(false);
      }
    };

    void ask();

    return () => {
      stopped = true;
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [sessionId]);

  return { payment, loading, missing, slow };
}
