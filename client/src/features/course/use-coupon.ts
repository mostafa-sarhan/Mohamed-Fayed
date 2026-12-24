import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import { fetchQuote } from "./course.api";
import { rememberCheckout, recallCheckout, type PayMethod } from "./checkout-memory";
import type { Quote } from "./course.types";

/**
 * The coupon box: what was typed, what the server said, and the price now.
 *
 * **The server owns every figure.** This hook holds a code and a `Quote`, and
 * the `Quote` is whatever came back from `POST /api/checkout/quote`. It never
 * multiplies a percentage, never subtracts a discount, never remembers an
 * amount across a reload. The page can therefore not disagree with the till,
 * because it is not doing the sum.
 *
 * Four states, and each gets its own sentence on the page:
 *
 * - **idle** — nothing typed, or the code was removed. The launch price.
 * - **applied** — the server took it. The bill grows a line and the big
 *   number rolls down to the new total.
 * - **rejected** — the server did not take it. The price is unchanged and
 *   says so. Unknown, switched off, out of date and used up are one answer
 *   from the server and one sentence here, which is deliberate: there is
 *   nothing to learn from trying.
 * - **stopped** — it worked a moment ago and does not now. The one case
 *   worth telling apart, because the person watched the price go down and is
 *   about to watch it go back up, and silence there reads as a trick.
 */
export type CouponState = "idle" | "applied" | "rejected" | "stopped" | "trouble";

export type Coupon = {
  /** What is in the box. Upper case, as the server stores it. */
  typed: string;
  setTyped: (value: string) => void;
  state: CouponState;
  busy: boolean;
  /** The server's answer. Null until it has given one. */
  quote: Quote | null;
  /** The code the server actually accepted, for the bill's own line. */
  appliedCode: string | null;
  apply: () => void;
  remove: () => void;
  /** Ask again, just before paying, in case it stopped working meanwhile. */
  recheck: () => Promise<Quote | null>;
};

export function useCoupon(method: PayMethod | null): Coupon {
  const remembered = useRef(recallCheckout()).current;

  const [typed, setTyped] = useState(remembered.code ?? "");
  const [state, setState] = useState<CouponState>("idle");
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [appliedCode, setAppliedCode] = useState<string | null>(null);

  /** The latest request wins, so a slow first answer cannot overwrite a fast second. */
  const attempt = useRef(0);

  /*
   * What is in the box, kept for the trip through sign-up and back.
   *
   * The code as typed rather than the one the server accepted: somebody who
   * typed a code, was sent to sign up and came back should find what they
   * typed still there, right or wrong, and the answer worked out again.
   */
  useEffect(() => {
    rememberCheckout({ code: typed.trim() === "" ? null : typed.trim(), method });
  }, [typed, method]);

  /**
   * Ask the server, and say what it answered.
   *
   * `was` is what the page believed a moment ago, which is the only way to
   * tell "that code does not work" from "that code has stopped working".
   */
  const ask = useCallback(
    async (code: string | null, was: CouponState): Promise<Quote | null> => {
      const mine = ++attempt.current;
      setBusy(true);

      try {
        const answer = await fetchQuote(code);
        if (mine !== attempt.current) return null;

        setQuote(answer);
        setAppliedCode(answer.couponCode);

        if (code === null) setState("idle");
        else if (answer.couponApplied) setState("applied");
        else setState(was === "applied" ? "stopped" : "rejected");

        return answer;
      } catch (error) {
        if (mine !== attempt.current) return null;

        /*
         * A refused code and a broken connection are different problems.
         *
         * The server answers 200 for a code that does not work, so anything
         * thrown here is the request itself failing — offline, rate limited,
         * a server having a bad minute. Saying "that code does not work"
         * would be a lie, and the person would go and find another code.
         */
        if (error instanceof ApiError && error.status === 422) {
          setState("rejected");
        } else {
          setState("trouble");
        }
        return null;
      } finally {
        if (mine === attempt.current) setBusy(false);
      }
    },
    [],
  );

  /*
   * The price with no code, asked for once when the page opens — and the
   * remembered code applied again if there was one.
   *
   * This is what makes "come back to `#pay` with the coupon still there"
   * true rather than merely look true: the box is refilled from memory and
   * the answer is fetched afresh, so a code that expired while somebody was
   * making their account is caught here and explained.
   */
  useEffect(() => {
    const start = remembered.code;
    void ask(start === null || start === "" ? null : start, "idle");
    // Once, on mount. `ask` is stable and `remembered` is a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const apply = useCallback(() => {
    const code = typed.trim().toUpperCase();
    if (code === "") return;
    setTyped(code);
    void ask(code, state);
  }, [typed, state, ask]);

  const remove = useCallback(() => {
    setTyped("");
    void ask(null, "idle");
  }, [ask]);

  const recheck = useCallback(async (): Promise<Quote | null> => {
    const code = typed.trim().toUpperCase();
    return ask(code === "" ? null : code, state);
  }, [typed, state, ask]);

  return { typed, setTyped, state, busy, quote, appliedCode, apply, remove, recheck };
}
