import { Navigate } from "react-router-dom";
import { Spinner } from "../components/auth/Spinner";
import { LearnLayout } from "../features/learn/LearnLayout";
import { lessonHref } from "../features/learn/learn.api";
import { useCourse } from "../features/learn/use-course";
import { NotYours, StillComing, WentWrong } from "../features/learn/Explanations";
import { useI18n } from "../i18n/useI18n";
import { usePageTitle } from "../lib/use-page-title";

/**
 * The course's front door, at /:lang/learn.
 *
 * It has nothing of its own to show: a student arriving here wants the
 * lesson they were last on, which the server already works out for the
 * account page's Continue button. So it sends them there — unless there are
 * no lessons at all, which is the one thing it does say.
 */
export function LearnPage() {
  const { t, lang } = useI18n();
  usePageTitle(t.learn.title);

  const { outline, loading, refused, failed, refresh } = useCourse();

  if (loading) return <Centred><Spinner /></Centred>;
  if (refused) return <Centred><NotYours /></Centred>;
  if (failed || outline === null) return <Centred><WentWrong onRetry={refresh} /></Centred>;

  if (outline.resumeLessonId !== null) {
    // `replace`, so the back button goes where the student came from rather
    // than to this address, which would bounce them forward again.
    return <Navigate to={lessonHref(lang, outline.resumeLessonId)} replace />;
  }

  return (
    <LearnLayout outline={outline} currentId={null} hrefFor={(id) => lessonHref(lang, id)}>
      <StillComing />
    </LearnLayout>
  );
}

function Centred({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-svh place-items-center bg-bg px-6 text-fg">{children}</div>;
}
