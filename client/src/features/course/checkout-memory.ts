/**
 * The coupon and the way to pay, kept across the one interruption in buying.
 *
 * The journey this exists for: somebody reads the course page, types a
 * discount code, chooses InstaPay, presses the button — and is asked to make
 * an account. They fill in the form, go to their inbox, press the link, and
 * come back. Without this they come back to a page that has forgotten the
 * code, and they have to remember it was `FAYED10` and that they had chosen
 * InstaPay. Most people would not; some would simply leave.
 *
 * **`sessionStorage`, not `localStorage`.** This is the state of one attempt
 * to buy something, not a preference. It should survive a sign-up — which is
 * several navigations and, with the email link, often a second tab — and it
 * should not survive the browser being closed and opened next week, when the
 * code may have expired and the person has long since forgotten typing it.
 *
 * **Nothing here is trusted.** The code is a hint about what to type back
 * into the box; the server is asked again from scratch and is the only thing
 * that decides whether it still works or what it is worth. A code that stopped
 * working between the two visits is caught and explained, which is exactly
 * why this stores the code and never the price it produced.
 *
 * Every call is wrapped, like `i18n/storage`: in private mode or with storage
 * blocked, touching `sessionStorage` throws rather than returning null. The
 * page then simply does not remember, which is the most that can be done.
 */

/** How the visitor said they would pay. The server decides what is on offer. */
export type PayMethod = "card" | "instapay";

export type Checkout = {
  /** Upper case, as the box normalises it. Null for "no code typed". */
  code: string | null;
  method: PayMethod | null;
};

const KEY = "checkout";

const EMPTY: Checkout = { code: null, method: null };

function isMethod(value: unknown): value is PayMethod {
  return value === "card" || value === "instapay";
}

/** What was on the page when it was left. Empty for a first visit. */
export function recallCheckout(): Checkout {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw === null) return EMPTY;

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return EMPTY;

    const { code, method } = parsed as { code?: unknown; method?: unknown };

    return {
      // Length-bounded as well as type-checked. This came out of storage,
      // which anything running on this origin can write to, and it is about
      // to be put into an input and sent to the server.
      code: typeof code === "string" && code.length > 0 && code.length <= 20 ? code : null,
      method: isMethod(method) ? method : null,
    };
  } catch {
    return EMPTY;
  }
}

/** Remember it, for the trip through sign-up and back. */
export function rememberCheckout(checkout: Checkout): void {
  try {
    if (checkout.code === null && checkout.method === null) {
      sessionStorage.removeItem(KEY);
      return;
    }
    sessionStorage.setItem(KEY, JSON.stringify(checkout));
  } catch {
    /* This visit still works; the page simply will not remember. */
  }
}

/**
 * Forget it.
 *
 * Called once the course has actually been bought. Leaving it behind would
 * mean the next thing this browser does on the course page starts with a
 * discount code already in the box, applied to a course its owner has.
 */
export function forgetCheckout(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* Nothing to do. */
  }
}
