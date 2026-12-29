import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../components/auth/auth-text";
import { AuthSteps } from "../components/auth/AuthSteps";
import { ChangeEmail } from "../components/auth/ChangeEmail";
import { Email } from "../components/auth/Email";
import { afterSignIn } from "../features/auth/destinations";
import { isRateLimited, postResendVerification } from "../features/auth/email.api";
import { useAuth } from "../features/auth/useAuth";
import { useResendLock } from "../features/auth/use-resend-lock";
import { useI18n } from "../i18n/useI18n";
import { usePageTitle } from "../lib/use-page-title";
import { useLinks } from "../routes/use-links";

/**
 * How often to ask the server whether the address has been confirmed yet,
 * while this tab is on screen.
 *
 * Four seconds. The thing being waited for happens in another tab or on a
 * phone, so there is no event here to listen for — but it is also not a long
 * wait, and nobody should sit looking at a page that has already been
 * overtaken. Four seconds is frequent enough to feel immediate and rare
 * enough that a forgotten tab is not a request every second for an hour.
 */
const POLL_MS = 4000;

/**
 * The waiting room: the account exists, the email is on its way, and this is
 * where somebody sits until they press the link.
 *
 * Three ways out of it, and all three are automatic:
 *
 * - **The tab comes back.** Confirming happens in another tab or on a phone,
 *   so returning to this one is the single strongest signal that something
 *   changed. Checked on `focus` and on `visibilitychange`.
 * - **Time passes while it is visible.** For the phone case, where this tab
 *   never loses focus at all because the link was opened on another device.
 * - **Nothing, if the page is hidden.** A backgrounded tab asks nothing; the
 *   check on becoming visible catches up in one request.
 *
 * It never asks somebody to press anything to find out. The one button is for
 * sending the message again.
 */
export function ConfirmEmailPage() {
  const { t, lang } = useI18n();
  usePageTitle(t.auth.confirm.title);

  const { user, status, refresh } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { to } = useLinks();

  const lock = useResendLock();
  const { start } = lock;
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<"yes" | "failed" | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [correcting, setCorrecting] = useState(false);

  /** Where sign-up was heading before it was sent here. */
  const next = (location.state as { next?: string | null } | null)?.next ?? null;

  /*
   * Somebody who has nothing to wait for is not kept here.
   *
   * Signed out — a reload after the session went, or the address typed by
   * hand — means sign in first. Already confirmed means this page has done
   * its job before it was drawn, which is exactly what happens when the link
   * is pressed in this same tab.
   */
  useEffect(() => {
    if (status === "loading") return;

    if (user === null) {
      void navigate(to("login"), { replace: true });
      return;
    }

    if (user.emailVerified) {
      setConfirmed(true);
      void navigate(afterSignIn({ user, lang, next }), { replace: true });
    }
  }, [status, user, navigate, to, lang, next]);

  /**
   * Ask the server, and let the effect above act on the answer.
   *
   * `refresh` re-reads `/auth/me`, which is the only place the truth is. In
   * a ref because it goes into listeners and an interval that must not be
   * torn down and rebuilt every time the user object changes.
   */
  const check = useRef(refresh);
  useEffect(() => {
    check.current = refresh;
  }, [refresh]);

  const waiting = status !== "loading" && user !== null && !user.emailVerified;

  useEffect(() => {
    if (!waiting) return;

    const ask = (): void => {
      if (document.visibilityState === "hidden") return;
      void check.current();
    };

    const onVisible = (): void => {
      if (document.visibilityState === "visible") ask();
    };

    window.addEventListener("focus", ask);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(ask, POLL_MS);

    return () => {
      window.removeEventListener("focus", ask);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [waiting]);

  const resend = useCallback(() => {
    if (lock.locked || sending) return;

    setSending(true);
    setSent(null);
    // The lock starts on the press, not on the reply: what it is counting is
    // "a message is on its way", which is true either way, and a refusal has
    // still spent one of the attempts the hour allows.
    start();

    void (async () => {
      try {
        await postResendVerification();
        setSent("yes");
      } catch (error) {
        // A rate limit is not a failure to report as one: the server is
        // saying "that is enough for now", and the countdown already says the same thing.
        setSent(isRateLimited(error) ? "yes" : "failed");
      } finally {
        setSending(false);
      }
    })();
  }, [lock.locked, sending, start]);

  // Nothing to draw while the session is still unknown, or once this page has
  // handed over. Either way the effect above is what moves.
  if (status === "loading" || user === null) return null;

  return (
    <>
      <AuthSteps current="account" />

      <h1 className={AUTH_HEADING}>{t.auth.confirm.heading}</h1>
      <p className={AUTH_SUBHEADING}>
        {t.auth.confirm.sentTo} <Email>{user.email}</Email>
      </p>

      {/* Said on the page too, and not only in the box that was raised a
          moment ago. This is the page somebody comes back to — from a
          bookmark, from the strip at the top, or by pressing Resend — and by
          then the box has been closed and will not be shown again. */}
      <p className="mt-2 text-[15px] leading-[1.7] text-muted">{t.auth.spamNotice.body}</p>

      {/* The message itself, as the design draws it: what to look for in the
          inbox, so it is recognised rather than hunted for. It is a picture of
          an email and not a control — there is nothing here to press, because
          the thing to press is in their inbox. */}
      <div className="mt-6 rounded-2xl border border-line bg-surface p-5 shadow-[0_14px_40px_-22px_var(--shadow)] nav:p-[22px]">
        <div className="flex justify-between gap-4 text-[14px] text-muted">
          <span>{t.auth.confirm.mail.from}</span>
          <span>{t.auth.confirm.mail.when}</span>
        </div>
        <b className="mb-0.5 mt-1.5 block text-[18px] font-semibold nav:text-[19px]">
          {t.auth.confirm.mail.subject}
        </b>
        <p className="text-[15px] text-muted nav:text-base">{t.auth.confirm.mail.body}</p>

        <div className="mt-3.5 flex h-[54px] items-center justify-between gap-5 rounded-[14px] bg-accent pe-2 ps-[22px] text-[17px] font-semibold text-on-accent opacity-75">
          <span>{t.auth.confirm.mail.action}</span>
          <span className="grid h-10 w-10 flex-none place-items-center rounded-[9px] bg-on-accent text-accent">
            <svg
              width="18"
              height="18"
              viewBox="0 0 20 20"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="rtl:-scale-x-100"
            >
              <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
            </svg>
          </span>
        </div>
      </div>

      {/*
       * One live region for everything this page has to say, so a screen
       * reader is told the page moved on by itself rather than finding out
       * when the next one arrives.
       */}
      <p aria-live="polite" className="mt-3.5 min-h-[22px] text-[15px] text-muted">
        {confirmed ? t.auth.confirm.confirmed : sent === "yes" ? t.auth.confirm.resent : null}
        {sent === "failed" ? t.auth.confirm.resendFailed : null}
      </p>

      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-muted">
        <button
          type="button"
          onClick={resend}
          disabled={lock.locked || sending}
          className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-start underline underline-offset-4 transition-colors duration-200 hover:text-ink disabled:cursor-default disabled:no-underline disabled:hover:text-muted"
        >
          {lock.locked ? t.auth.confirm.resendIn(String(lock.secondsLeft)) : t.auth.confirm.resend}
        </button>

        {/* A way out for the commonest mistake of all: the wrong address. */}
        <button
          type="button"
          onClick={() => setCorrecting(true)}
          className="min-h-11 cursor-pointer border-0 bg-transparent p-0 underline underline-offset-4 hover:text-ink"
        >
          {t.auth.confirm.wrongEmail}
        </button>

        {/* Paying does not wait for this, so nor does the person. */}
        <Link
          to={afterSignIn({ user, lang, next })}
          className="font-semibold text-ink underline underline-offset-4"
        >
          {t.join.confirm.later}
        </Link>
      </p>

      {correcting ? (
        <div className="mt-5">
          <ChangeEmail email={user.email} onClose={() => setCorrecting(false)} />
        </div>
      ) : null}
    </>
  );
}
