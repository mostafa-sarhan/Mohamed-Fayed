import { useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";

/** A transfer the student has told us about and the owner has not reviewed. */
export type WaitingTransfer = {
  orderNumber: number;
  amountCents: number;
  currency: string;
};

/**
 * Whether this student is already waiting on a transfer.
 *
 * Asked on load, and only when somebody is signed in — a visitor has nothing
 * to wait on, and asking would be a request that can only ever answer 401.
 *
 * The page needs this because it is the one thing it cannot work out for
 * itself. Somebody who sent the money yesterday and comes back to a page
 * offering to sell them the course again will reasonably conclude their
 * transfer went nowhere.
 */
export function useWaitingTransfer(enabled: boolean): {
  transfer: WaitingTransfer | null;
  loading: boolean;
} {
  const [transfer, setTransfer] = useState<WaitingTransfer | null>(null);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setTransfer(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    void (async () => {
      try {
        const answer = await apiRequest<{ transfer: WaitingTransfer | null }>(
          "/checkout/waiting",
          { signal: controller.signal },
        );
        setTransfer(answer.transfer);
      } catch {
        // Nothing waiting, as far as this page is concerned. The safe
        // direction: showing "we have your transfer" to somebody who has not
        // sent one would stop them paying at all.
        setTransfer(null);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => {
      controller.abort();
    };
  }, [enabled]);

  return { transfer, loading };
}
