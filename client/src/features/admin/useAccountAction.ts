import { useCallback, useRef, useState } from "react";
import { useI18n } from "../../i18n/useAdminI18n";
import { codeLockMessage, describeAccountError, type AccountFailure } from "./account-errors";
import { useAdminSession } from "./useAdminSession";

/**
 * Running one credential change, and what to do when it is refused.
 *
 * Every dialog on the Account page does the same four things around its one
 * call, and all four are easy to get subtly wrong in four separate places:
 *
 * - **One at a time.** These requests spend a code. A double-click that sends
 *   two uses two of the five attempts and the second is guaranteed to fail,
 *   because the first spent the step. A `disabled` button is not enough on
 *   its own — Enter in a field and a click can race — so the guard is a ref,
 *   set before the await.
 * - **Never retried.** The client is already told not to retry a path that
 *   carries a code; this is the half of that promise the page keeps.
 * - **The lock ends the session.** Five wrong codes and the server has
 *   already revoked the cookie, so the page has nothing to recover: it hands
 *   the reason to the provider, which drops to anonymous and lets the guard
 *   move. Trying to show anything in the dialog after that is a race against
 *   a redirect.
 * - **A code that was refused is cleared**, so the next attempt starts from
 *   an empty field rather than six digits that are already spent. The same
 *   callback runs when the refusal says to start the whole thing again, with
 *   the failure passed in so the dialog can tell the two apart.
 */
export type AccountAction = {
  pending: boolean;
  failure: AccountFailure | null;
  /** Runs the call, or does nothing if one is already in flight. */
  run: (call: () => Promise<void>) => Promise<void>;
  clearFailure: () => void;
};

export function useAccountAction(
  onCodeRefused?: (failure: AccountFailure) => void,
): AccountAction {
  const { endSession } = useAdminSession();
  const { t, locale } = useI18n();
  const words = t.admin.errors;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<AccountFailure | null>(null);
  const inFlight = useRef(false);

  const clearFailure = useCallback(() => setFailure(null), []);

  const run = useCallback(
    async (call: () => Promise<void>): Promise<void> => {
      if (inFlight.current) return;
      inFlight.current = true;
      setPending(true);
      setFailure(null);

      try {
        await call();
      } catch (thrown) {
        const described = describeAccountError(thrown, words);

        if (described.lockedUntil) {
          endSession(codeLockMessage(described.lockedUntil, words, locale));
          return;
        }

        setFailure(described);
        if (described.clearCode || described.restart) onCodeRefused?.(described);
      } finally {
        inFlight.current = false;
        setPending(false);
      }
    },
    [endSession, locale, onCodeRefused, words],
  );

  return { pending, failure, run, clearFailure };
}
