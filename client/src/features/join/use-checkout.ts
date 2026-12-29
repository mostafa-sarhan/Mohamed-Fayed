import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import type { Lang } from "../../i18n/lang";
import type { User } from "../auth/auth.types";
import { startCardPayment } from "../course/card-payment";
import type { PayMethod } from "../course/checkout-memory";
import { askToTransfer } from "../course/instapay";
import type { Coupon } from "../course/use-coupon";

/** What went wrong with a press, in terms the page can say out loud. */
export type CheckoutProblem = "changed" | "waiting" | "trouble" | null;

/** A transfer the server has just written down. */
export type Transfer = { orderNumber: number; amountCents: number; couponCode: string | null };

/** How long the button waits for the browser to leave for XPay. */
const LEAVING_MS = 15_000;

/**
 * One press of the pay button.
 *
 * In order: the price is checked again, the account is made if there is none,
 * and only then is a payment started. A press that finds a different price
 * stops at the first step, so nobody has an account made for a figure he has
 * not agreed to.
 *
 * **The account and the payment fail separately.** If the account was made and
 * the payment then failed, the person is signed in and the next press has only
 * the payment left to do: never a second account, never the form again.
 */
export function useCheckout({
  user,
  lang,
  method,
  coupon,
  payCents,
  onTransfer,
  refresh,
}: {
  user: User | null;
  lang: Lang;
  method: PayMethod | null;
  coupon: Coupon;
  /** The figure on the page at the moment of the press. */
  payCents: number | null;
  onTransfer: (transfer: Transfer, buyer: User) => void;
  refresh: () => Promise<User | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CheckoutProblem>(null);
  /* A ref beside the state: two presses can land before a render does. */
  const running = useRef(false);

  const stop = useCallback(() => {
    running.current = false;
    setBusy(false);
  }, []);

  /*
   * Coming back from XPay with the browser's back button.
   *
   * The page is restored exactly as it was left, which is with the button
   * turning. `persisted` is how the browser says it did that.
   */
  useEffect(() => {
    const restored = (event: PageTransitionEvent): void => {
      if (event.persisted) stop();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, [stop]);

  const press = useCallback(
    /** `makeAccount` answers null when it has already said what is wrong. */
    async (makeAccount: () => Promise<User | null>): Promise<void> => {
      if (running.current || method === null) return;
      running.current = true;
      setBusy(true);
      setProblem(null);
      let leaving = false;

      try {
        const wasApplied = coupon.state === "applied";
        const fresh = await coupon.recheck();
        if (fresh === null) {
          setProblem("trouble");
          return;
        }
        /*
         * The answer decides, not this render's idea of it: `coupon.state` in
         * here is still what was on the page when the button was pressed,
         * which is what the answer has to be compared with.
         */
        if ((wasApplied && !fresh.couponApplied) || fresh.payCents !== payCents) {
          setProblem("changed");
          return;
        }

        const buyer = user ?? (await makeAccount());
        // Signed into an account that already has the course: the page is
        // about to send him to it, and there is nothing to charge.
        if (buyer === null || buyer.isEnrolled) return;

        if (method === "instapay") {
          /* The request is written down before WhatsApp opens: the order
             number is the only thing the owner can match a transfer to. */
          const asked = await askToTransfer(fresh.couponCode, lang);
          onTransfer(
            {
              orderNumber: asked.orderNumber,
              amountCents: asked.amountCents,
              couponCode: fresh.couponCode,
            },
            buyer,
          );
          return;
        }

        await startCardPayment({ couponCode: fresh.couponCode, lang });
        /* On the way to XPay. The button keeps turning until the page goes:
           letting go of it here would invite a second press. */
        leaving = true;
        window.setTimeout(stop, LEAVING_MS);
      } catch (error) {
        // The last launch place, or the last use of a code, went to somebody
        // else a moment ago. There is a new price to agree to.
        const moved = ["COUPON_NO_LONGER_VALID", "NO_SEATS_LEFT"];
        if (error instanceof ApiError && moved.includes(error.code)) {
          setProblem("changed");
          void coupon.recheck();
        } else if (error instanceof ApiError && error.code === "PAYMENT_WAITING") {
          setProblem("waiting");
        } else if (error instanceof ApiError && error.code === "ALREADY_ENROLLED") {
          // Bought in another tab. Reading the session again moves him on.
          void refresh();
        } else {
          setProblem("trouble");
        }
      } finally {
        if (!leaving) stop();
      }
    },
    [coupon, lang, method, onTransfer, payCents, refresh, stop, user],
  );

  return { busy, problem, press };
}
