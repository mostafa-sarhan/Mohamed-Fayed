import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { useAuth } from "../auth/useAuth";
import { joinCourse } from "../auth/destinations";
import { useLinks } from "../../routes/use-links";

/**
 * The three things the course can say instead of a lesson.
 *
 * Each is a whole, kind sentence rather than a code: "you do not have the
 * course yet" with the way to get it, "the lessons are coming" with what
 * happens next, and "something went wrong" with a way to try again. A
 * student who paid and sees an empty page needs to be told which of these it
 * is.
 */

/**
 * Reads the session again, once.
 *
 * The server has just said this account may not have the course, and the
 * session in this tab was read before that was true. Left alone, the button
 * below would still think it is talking to a student and lead straight back
 * to this page.
 */
function useFreshSession(): void {
  const { refresh } = useAuth();
  useEffect(() => {
    void refresh();
  }, [refresh]);
}

export function NotYours() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  useFreshSession();

  return (
    <Explanation title={t.learn.notEnrolled.title} detail={t.learn.notEnrolled.detail}>
      <Link
        to={joinCourse({ user, lang })}
        className="rounded-[10px] bg-accent px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-accent-2"
      >
        {t.learn.notEnrolled.action}
      </Link>
    </Explanation>
  );
}

/**
 * Access taken away while the lesson was open.
 *
 * A different sentence from `NotYours`, deliberately. Somebody who was
 * watching a minute ago and is told "you do not have the course yet" is told
 * something they know to be false, and the first thing they will do is doubt
 * the rest of it. This says what happened and offers the one thing that can
 * help — getting in touch — without guessing at a reason we do not know.
 */
export function AccessEnded() {
  const { t, lang } = useI18n();
  const { user } = useAuth();

  useFreshSession();

  return (
    <Explanation title={t.learn.trouble.access.title} detail={t.learn.trouble.access.detail}>
      <Link
        to={joinCourse({ user, lang })}
        className="rounded-[10px] border border-line px-5 py-2.5 text-[15px] font-semibold hover:bg-chip"
      >
        {t.learn.notEnrolled.action}
      </Link>
    </Explanation>
  );
}

export function StillComing() {
  const { t } = useI18n();
  const { to } = useLinks();

  /*
   * Nothing to do but leave, so the way out is the site itself.
   *
   * This used to offer the account page, which was the only other door the
   * course had. It is gone, and sending a paid student who is waiting for
   * lessons to the page that sells them the course would be worse than
   * useless.
   */
  return (
    <Explanation title={t.learn.empty.title} detail={t.learn.empty.detail}>
      <Link
        to={to("home")}
        className="rounded-[10px] border border-line px-5 py-2.5 text-[15px] font-semibold hover:bg-chip"
      >
        {t.common.brand}
      </Link>
    </Explanation>
  );
}

export function WentWrong({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();

  return (
    <Explanation title={t.learn.trouble.network.title} detail={t.learn.trouble.network.detail}>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-[10px] bg-accent px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-accent-2"
      >
        {t.learn.trouble.retry}
      </button>
    </Explanation>
  );
}

function Explanation({
  title,
  detail,
  children,
}: {
  title: string;
  detail: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[460px] py-16 text-center">
      <h1 className="text-[26px] font-bold leading-[1.3] text-fg">{title}</h1>
      <p className="mt-3 text-[16px] leading-[1.65] text-muted">{detail}</p>
      <div className="mt-7">{children}</div>
    </div>
  );
}
