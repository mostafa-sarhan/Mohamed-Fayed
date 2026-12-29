/**
 * The refund rule, as two numbers.
 *
 * The policy is "within N days, if you have watched less than P% of the
 * course". Those two numbers appear in the heading, in the first answer, in
 * the three verdicts the calculator prints, and in the receipt email — and
 * they are also what the calculator actually decides on. Here once, so the
 * words and the check cannot disagree: a page that says seven days while its
 * own calculator allows eight is worse than a page with no calculator.
 *
 * Not from the server. Nothing on the server knows about refunds yet, and the
 * panel on this page only explains — see `verdictOf`.
 */

/** How long after paying a refund can be asked for. */
export const REFUND_DAYS = 7;

/** How much of the course may have been watched, as a percentage. */
export const REFUND_WATCHED_PERCENT = 20;

/**
 * The three things the panel can say.
 *
 * `inTime` is the only yes. The other two name the one condition that failed,
 * rather than a single "no" — somebody who is four days in and has watched
 * half the course should be told which half of the rule stopped them.
 */
export type Verdict = "inTime" | "tooLate" | "watchedTooMuch";

/**
 * Days first, then how much was watched.
 *
 * The order matters to what is printed: past the deadline nothing else is
 * looked at, because "you watched too much" would be beside the point to
 * somebody whose month-old payment was never going to come back anyway.
 *
 * `days` is the number of days since paying, counted from 1. The panel's last
 * chip stands for "more than REFUND_DAYS" and passes REFUND_DAYS + 1.
 */
export function verdictOf(days: number, watchedPercent: number): Verdict {
  if (days > REFUND_DAYS) return "tooLate";
  if (watchedPercent >= REFUND_WATCHED_PERCENT) return "watchedTooMuch";
  return "inTime";
}
