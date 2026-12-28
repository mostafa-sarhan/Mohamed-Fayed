import { useCallback, useState } from "react";
import { useLocation } from "react-router-dom";
import { isRateLimited, postResendVerification } from "../../features/auth/email.api";
import { useAuth } from "../../features/auth/useAuth";
import { useResendLock } from "../../features/auth/use-resend-lock";
import { useI18n } from "../../i18n/useI18n";
import { pagePath } from "../../routes/paths";
import { Email } from "./Email";

/**
 * The strip under the navbar for someone whose address is not confirmed yet.
 *
 * It is here because the confirmation email is easy to miss, and an address
 * nobody confirmed is one a password reset may never reach. A line at the top of every page says it early, says which
 * address the link went to — the most common reason it never arrived is a
 * typo in that address — and offers the one thing that fixes it.
 *
 * **Who sees it:** signed-in, and `emailVerified` false. That is the whole
 * rule, and it already covers "not Google users": an account that signed in
 * with Google arrives with its address proven by Google, so it is never in
 * this state. Signed-out visitors and confirmed accounts get nothing, and
 * confirming makes it disappear on the next read of /me.
 *
 * **Except on the confirm page itself**, which is the one page whose whole
 * subject this is. A strip saying "confirm your email, we sent a link to
 * ..." above a page saying the same thing in a heading is not twice as
 * useful: it is two resend buttons with two separate countdowns, one of
 * which will be wrong.
 */
export function ConfirmEmailBar() {
  const { t, lang } = useI18n();
  const { pathname } = useLocation();
  const { status, user } = useAuth();
  const { locked, start } = useResendLock();
  /* The outcome is kept as a key, not as a sentence, so the button follows a
     language switch like everything around it. */
  const [failure, setFailure] = useState<"tryLater" | "failed" | null>(null);

  const onResend = useCallback(() => {
    setFailure(null);
    // Started on the press: the server answers the same whether or not it
    // sent anything, and a refusal has still spent one of the hour's
    // attempts.
    start();

    void (async () => {
      try {
        await postResendVerification();
      } catch (error) {
        setFailure(isRateLimited(error) ? "tryLater" : "failed");
      }
    })();
  }, [start]);

  if (status !== "authenticated" || !user || user.emailVerified) return null;
  if (pathname === pagePath(lang, "confirmEmail")) return null;
  // The join page names the address itself, and the page after paying asks.
  if (pathname === pagePath(lang, "join")) return null;
  if (pathname.startsWith(`${pagePath(lang, "payment")}/`)) return null;

  const bar = t.auth.confirmBar;

  // The failure replaces "Sent ✓" for as long as the lock holds, then the
  // button goes back to offering itself rather than staying stuck on a
  // complaint about something that happened a minute ago.
  const label = locked ? (failure ? bar[failure] : bar.sent) : bar.resend;

  return (
    <div
      role="status"
      className="flex min-h-[52px] flex-col items-start justify-center gap-2.5 bg-chip px-5 py-3.5 text-[14px] text-ink nav:flex-row nav:items-center nav:gap-4 nav:px-[72px] nav:py-2"
    >
      {/* `min-w-0` so the text inside may actually shrink: a flex item's
          floor is its content width unless it is told otherwise, which on a
          narrow screen is what pushes a long address off the side. */}
      <span className="flex min-w-0 items-start gap-2.5 nav:items-center">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="mt-0.5 flex-none nav:mt-0"
        >
          <rect
            x="3"
            y="5.5"
            width="18"
            height="13"
            rx="2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <path
            d="m4 7.5 8 6 8-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {/* The spam sentence here as well as in the box. The box is shown
            once, for one message; this strip is on every page for as long as
            the address is unconfirmed, so it is what somebody coming back a
            day later actually reads. */}
        <span>
          {bar.lead} <Email>{user.email}</Email>
          {bar.tail} {bar.spam}
        </span>
      </span>

      <button
        type="button"
        onClick={onResend}
        disabled={locked}
        className={`h-9 flex-none cursor-pointer rounded-full border-0 px-3.5 text-[13px] font-semibold transition-colors duration-200 disabled:cursor-not-allowed ${
          locked ? "bg-ink text-bg" : "bg-bg text-ink hover:bg-line"
        }`}
      >
        {label}
      </button>
    </div>
  );
}
