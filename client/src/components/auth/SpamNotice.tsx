import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useFocusTrap, useScrollLock } from "../admin/useFocusTrap";
import { isRateLimited, postResendVerification } from "../../features/auth/email.api";
import { clearSpamNotice, spamNoticeOwed } from "../../features/auth/spam-notice";
import { useResendLock } from "../../features/auth/use-resend-lock";
import { useAuth } from "../../features/auth/useAuth";
import { useI18n } from "../../i18n/useI18n";
import { useNothingPlaying } from "../../lib/use-nothing-playing";
import { pagePath } from "../../routes/paths";
import { ChangeEmail } from "./ChangeEmail";
import { Email } from "./Email";

const LINK =
  "min-h-11 cursor-pointer border-0 bg-transparent p-0 text-start text-[15px] text-muted underline underline-offset-4 transition-colors duration-200 hover:text-ink disabled:cursor-default disabled:no-underline disabled:hover:text-muted";

/**
 * "We've sent your confirmation email — and look in Spam."
 *
 * Raised once for each confirmation email, while there is still time for it
 * to be useful. Our mail is cold mail — a new address, and a link in the
 * first message it has ever had from us — so Gmail and Outlook file a fair
 * share of it away, and "it never arrived" is the commonest reason an account
 * sits unconfirmed for a week. The box asks for the one action that fixes it
 * for good rather than once: pressing "Not spam", which teaches the inbox to
 * accept the password reset and the receipt that come later.
 *
 * ## When it is not shown
 *
 * Four of the five rules are about not being in the way of something that
 * matters more.
 *
 * - **Never before or over paying.** Somebody on the join page is three
 *   fields from handing over money, and paying does not wait for a confirmed
 *   address. The notice waits in `sessionStorage` instead, which is also what
 *   gets it across the trip out to XPay's pages and back: the application is
 *   torn down and rebuilt by that round trip, and the box appears on the
 *   result page, where there is nothing left to interrupt.
 * - **Never over a playing film.** The home page plays a showreel and a piece
 *   to camera. A modal that locks the scroll and takes the keyboard in the
 *   middle of either, while the sound carries on behind it, is not a notice.
 * - **Never for a Google account**, which arrives with its address already
 *   proved by Google, **nor for a confirmed one** — `emailVerified` is the
 *   single test that covers both, and the state cannot be reached any other
 *   way.
 * - **Never for the owner.** He is not confirming anything, and this is not
 *   mounted in his dashboard in any case; the test is here so that it stays
 *   true if it ever is.
 *
 * The notice is cleared when the box is closed and not when it is opened: a
 * reload with the box still on screen has not told anybody anything yet.
 */
export function SpamNotice() {
  const { t, lang } = useI18n();
  const { user, status } = useAuth();
  const { pathname } = useLocation();
  const quiet = useNothingPlaying();

  const { locked, start } = useResendLock();
  const [failed, setFailed] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [owed, setOwed] = useState<string | null>(() => spamNoticeOwed());
  const understood = useRef<HTMLButtonElement>(null);
  const bodyId = useId();

  const words = t.auth.spamNotice;

  /*
   * Read again on every move.
   *
   * The notice is written by signing up and by correcting an address, both
   * of which are followed by a navigation — so the module that owes it and
   * the box that pays it never share a render. Watching the path is how the
   * box hears about it, and it is enough: there is no way to owe a notice
   * without the page changing straight afterwards.
   */
  useEffect(() => {
    setOwed(spamNoticeOwed());
  }, [pathname]);

  const close = useCallback(() => {
    clearSpamNotice();
    setOwed(null);
  }, []);

  const resend = useCallback(() => {
    setFailed(false);
    // Started on the press: the server answers the same whether or not it
    // sent anything, and a refusal has still spent one of the hour's goes.
    start();
    void postResendVerification().catch((error: unknown) => {
      // Rate limited means several are already on their way, which is not a
      // failure to report as one.
      if (!isRateLimited(error)) setFailed(true);
    });
  }, [start]);

  if (owed === null) return null;
  if (status !== "authenticated" || user === null) return null;
  if (user.emailVerified || user.role === "OWNER") return null;
  if (!quiet) return null;
  // The join page: the payment is on it, and the notice waits for the page
  // after it. Everything else, including `/payment/<session>`, may show it.
  if (pathname === pagePath(lang, "join")) return null;

  /*
   * The address the message went to, not the one the account has now.
   *
   * They differ for the few seconds between correcting an address and the
   * session being read again, and naming the newer one would send somebody
   * to search an inbox the email is not in.
   */
  const email = owed;

  return (
    <Panel title={words.title} describedBy={bodyId} initialFocus={understood} onClose={close}>
      {correcting ? (
        <ChangeEmail email={email} onClose={() => setCorrecting(false)} />
      ) : (
        <>
          <p id={bodyId} className="text-[15px] leading-[1.7] text-muted">
            {words.body}
          </p>

          <p className="mt-3 text-[15px] text-muted">
            {words.sentTo} <Email>{email}</Email>
          </p>

          <p aria-live="polite" className="mt-1 min-h-[22px] text-[15px] text-muted">
            {failed ? words.failed : null}
          </p>

          <div className="mt-1 flex flex-wrap items-center gap-x-6">
            <button type="button" className={LINK} disabled={locked && !failed} onClick={resend}>
              {locked && !failed ? words.sent : words.resend}
            </button>
            <button type="button" className={LINK} onClick={() => setCorrecting(true)}>
              {words.wrong}
            </button>
          </div>

          {/* Last in the markup and first by `order`, so the keyboard reaches
              the two ways out of the problem before the way out of the box. */}
          <button
            ref={understood}
            type="button"
            onClick={close}
            className="mt-5 h-11 w-full cursor-pointer rounded-full border-0 bg-accent px-5 text-[15px] font-semibold text-on-accent transition-colors duration-200 hover:bg-accent-2"
          >
            {words.understood}
          </button>
        </>
      )}
    </Panel>
  );
}

/**
 * The box itself: a sheet on a phone, a centred card from 900px up.
 *
 * Shaped like the dashboard's `Dialog` because the design draws them the
 * same, but not that component: it reads the dashboard's dictionary, and
 * everything here is in the student's.
 */
function Panel({
  title,
  describedBy,
  initialFocus,
  onClose,
  children,
}: {
  title: string;
  describedBy: string;
  initialFocus: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useScrollLock();
  useFocusTrap(panel, {
    onEscape: onClose,
    initial: initialFocus as React.RefObject<HTMLElement>,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center nav:items-center nav:p-6">
      {/* Decoration and a hit area; the dialog beside it carries the
          semantics. `cursor-default` because it is not a thing to click so
          much as a place to click away. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 cursor-default border-0 bg-overlay"
      />

      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        className={[
          "relative flex max-h-[92dvh] w-full flex-col overflow-y-auto bg-surface",
          "rounded-t-[28px] px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-6",
          "shadow-[0_-8px_40px_var(--shadow)]",
          "nav:max-h-[86dvh] nav:w-[460px] nav:rounded-[20px] nav:p-6",
          "nav:shadow-[0_24px_60px_-20px_var(--shadow)]",
        ].join(" ")}
      >
        <h2
          id={titleId}
          dir="auto"
          className="m-0 mb-2 text-start text-[20px] font-semibold leading-[1.2] tracking-[-0.03em] text-ink nav:text-[19px] rtl:tracking-normal"
        >
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}
