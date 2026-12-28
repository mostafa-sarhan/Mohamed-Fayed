import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Spinner } from "../components/auth/Spinner";
import { useAuth } from "../features/auth/useAuth";
import { LearnLayout } from "../features/learn/LearnLayout";
import { AccessEnded, NotYours, WentWrong } from "../features/learn/Explanations";
import { Player } from "../features/learn/Player";
import { fetchLesson, fileUrl, lessonHref, savePosition, setCompleted } from "../features/learn/learn.api";
import type { Lesson } from "../features/learn/learn.types";
import { useCourse } from "../features/learn/use-course";
import { useWhatsAppHref } from "../features/home/use-site-settings";
import { useI18n } from "../i18n/useI18n";
import { ApiError } from "../lib/api";
import { usePageTitle } from "../lib/use-page-title";

/**
 * One lesson: the film, what it is about, its files, and the way on.
 */
export function LessonPage() {
  const { t, lang } = useI18n();
  const { lessonId = "" } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  /* The number the owner saved in Settings. It used to come from a built-in
     list that was permanently empty, so this row never appeared however
     carefully he filled the dashboard in. */
  const whatsapp = useWhatsAppHref();

  const course = useCourse();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [refused, setRefused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [marking, setMarking] = useState(false);
  /*
   * Access taken away while the lesson is open.
   *
   * The player notices by itself when the server refuses a segment — but a
   * short lesson, or one already buffered to the end, fetches nothing more
   * and would play on to its final frame. The position save runs every ten
   * seconds whatever the player is doing, so it is in practice the fastest
   * thing we have that asks the server "is this still allowed?" — and a 403
   * from it is the answer. The film is taken off the page, not merely
   * paused: it is unmounted, which stops it and frees what it had buffered.
   */
  const [lostAccess, setLostAccess] = useState(false);

  usePageTitle(lesson?.title ?? t.learn.title);

  useEffect(() => {
    const abort = new AbortController();
    let alive = true;
    setLoading(true);
    setMissing(false);
    setRefused(false);
    setFailed(false);

    void (async () => {
      try {
        const found = await fetchLesson(lessonId, abort.signal);
        if (alive) setLesson(found);
      } catch (error) {
        if (!alive || abort.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) setMissing(true);
        else if (error instanceof ApiError && error.status === 403) setRefused(true);
        else if (!(error instanceof ApiError && error.status === 401)) setFailed(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
      abort.abort();
    };
  }, [lessonId]);

  /*
   * Saving a position must not redraw the page.
   *
   * It happens every ten seconds while a film runs. If each save set state,
   * the sidebar and the player would re-render six times a minute for a
   * number nobody is looking at. The answer is kept in a ref and only
   * promoted to state when it says something changed — which is when a
   * lesson crosses into "finished" and a tick has to appear.
   */
  const lastSaved = useRef(0);

  const onProgress = useCallback(
    (positionSec: number) => {
      if (Math.abs(positionSec - lastSaved.current) < 1) return;
      lastSaved.current = positionSec;

      void savePosition(lessonId, positionSec)
        .then((mark) => {
          if (mark.isCompleted) {
            setLesson((current) =>
              current && !current.isCompleted ? { ...current, isCompleted: true } : current,
            );
            course.refresh();
          }
        })
        .catch((error: unknown) => {
          // A 403 is the server saying this account may no longer watch.
          if (error instanceof ApiError && error.status === 403) setLostAccess(true);
          // Anything else is not worth interrupting a film for: the next save
          // is ten seconds away and the stored position is seconds stale.
        });
    },
    [lessonId, course],
  );

  const onEnded = useCallback(() => {
    void savePosition(lessonId, Number.MAX_SAFE_INTEGER)
      .then(() => {
        setLesson((current) => (current ? { ...current, isCompleted: true } : current));
        course.refresh();
      })
      .catch(() => undefined);
  }, [lessonId, course]);

  /*
   * A lesson that is not here sends the student back to the course.
   *
   * An effect rather than a `<Navigate>` returned from the middle of the
   * render, because the redirect has to happen whether or not the branch
   * that noticed is the one being drawn — and because a component declared
   * inside another is remade on every render, which remounts whatever it
   * draws.
   */
  useEffect(() => {
    if (missing) void navigate(`/${lang}/learn`, { replace: true });
  }, [missing, lang, navigate]);

  const toggleFinished = async () => {
    if (lesson === null) return;
    setMarking(true);
    try {
      const mark = await setCompleted(lesson.id, !lesson.isCompleted);
      setLesson({ ...lesson, isCompleted: mark.isCompleted });
      course.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) setLostAccess(true);
      // Anything else: nothing changed, and the button says what it did before.
    } finally {
      setMarking(false);
    }
  };

  if (course.loading || loading) return <Centred><Spinner /></Centred>;
  // Two different sentences for two different situations. Somebody who never
  // had the course is told how to get it; somebody who had it a minute ago is
  // told that it has ended, because telling them they never had it is telling
  // them something they know is untrue.
  if (lostAccess) return <Centred><AccessEnded /></Centred>;
  if (course.refused || refused) return <Centred><NotYours /></Centred>;
  // Hidden, or never theirs. Not an error to explain: the effect above has
  // already sent them to the course, and this is the moment in between.
  if (missing) return <Centred><Spinner /></Centred>;
  if (course.failed || course.outline === null || failed || lesson === null) {
    return <Centred><WentWrong onRetry={course.refresh} /></Centred>;
  }

  return (
    <LearnLayout
      outline={course.outline}
      currentId={lesson.id}
      hrefFor={(id) => lessonHref(lang, id)}
    >
      <div className="mx-auto max-w-[920px]">
        <Player
          key={lesson.id}
          lessonId={lesson.id}
          startAt={lesson.lastPositionSec}
          email={user?.email ?? ""}
          onProgress={onProgress}
          onEnded={onEnded}
        />

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          {/*
            dir="auto" because the name is the owner's, not the page's: a
            lesson called "01-GETTING CLIENTS" read as Arabic text came out
            "GETTING CLIENTS-01", with the leading number pulled to the far
            end. The side list already did this, which is why the two
            disagreed. See src/i18n/isolate.ts for the longer version.
          */}
          <h1
            dir="auto"
            className="text-start text-[clamp(24px,2.4vw,34px)] font-bold leading-[1.25]"
          >
            {lesson.title}
          </h1>

          {/* Only when there is a number to reach. An icon that opens
              nothing is worse than no icon. */}
          {whatsapp !== null && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer noopener"
              className="flex items-center gap-2 rounded-[12px] border border-line px-4 py-2.5 text-[15px] font-semibold hover:bg-chip"
            >
              <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d="M17 9.5a6.5 6.5 0 0 1-9.4 5.8L3 16.5l1.3-4.4A6.5 6.5 0 1 1 17 9.5z" />
              </svg>
              {t.learn.lesson.help}
            </a>
          )}
        </div>

        <div className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-[1fr_1.6fr_1fr]">
          <Step
            to={lesson.previousLessonId === null ? null : lessonHref(lang, lesson.previousLessonId)}
            label={t.learn.lesson.previous}
            arrow="back"
          />

          <button
            type="button"
            onClick={() => void toggleFinished()}
            aria-pressed={lesson.isCompleted}
            disabled={marking}
            className={`h-[54px] rounded-[12px] text-[16px] font-semibold transition-colors duration-200 motion-reduce:transition-none ${
              lesson.isCompleted
                ? "border border-accent bg-transparent text-accent"
                : "bg-accent text-white hover:bg-accent-2"
            } disabled:opacity-60`}
          >
            {marking
              ? t.learn.lesson.saving
              : lesson.isCompleted
                ? t.learn.lesson.markUnfinished
                : t.learn.lesson.markFinished}
          </button>

          {/*
           * The last lesson leads somewhere.
           *
           * "Next" used to become a grey box that could not be pressed, at
           * the exact moment a student had finished everything there was —
           * which is the one place in the course where being told what to do
           * next matters most. It now goes to the course page, which is what
           * says how far through he is and what is left.
           */}
          <Step
            to={
              lesson.nextLessonId === null
                ? `/${lang}/learn`
                : lessonHref(lang, lesson.nextLessonId)
            }
            label={
              lesson.nextLessonId === null
                ? t.learn.lesson.backToCourse
                : t.learn.lesson.next
            }
            arrow="forward"
          />
        </div>

        <div className="mt-10 grid gap-10 sm:grid-cols-2">
          {lesson.description !== null && lesson.description.trim() !== "" && (
            <section>
              <h2 className="text-[19px] font-bold">{t.learn.lesson.about}</h2>
              <p className="mt-3 whitespace-pre-line text-[15px] leading-[1.7] text-muted">
                {lesson.description}
              </p>
            </section>
          )}

          {lesson.files.length > 0 && (
            <section>
              <h2 className="text-[19px] font-bold">{t.learn.lesson.files}</h2>
              <ul className="mt-3">
                {lesson.files.map((file) => (
                  <li key={file.id}>
                    <a
                      href={fileUrl(file.id)}
                      download={file.originalName}
                      className="flex items-center gap-3 border-b border-line py-3.5 text-[15px] hover:bg-chip"
                    >
                      <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
                        <path d="M11.5 2.5H6a1.5 1.5 0 0 0-1.5 1.5v12A1.5 1.5 0 0 0 6 17.5h8a1.5 1.5 0 0 0 1.5-1.5V6.5z" />
                        <path d="M11.5 2.5v4h4" />
                      </svg>
                      <span dir="auto" className="min-w-0 flex-1 truncate text-start">
                        {file.title}
                      </span>
                      <span className="shrink-0 text-[13px] uppercase text-muted">
                        {describeFile(file.originalName, file.sizeBytes)}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </LearnLayout>
  );

}

function Step({
  to,
  label,
  arrow,
}: {
  to: string | null;
  label: string;
  arrow: "back" | "forward";
}) {
  const shape = (
    <>
      {arrow === "back" && <Arrow direction="back" />}
      {label}
      {arrow === "forward" && <Arrow direction="forward" />}
    </>
  );

  // A dead end is said, not hidden: a disabled-looking box keeps the row's
  // shape so "Mark as finished" does not jump sideways on the first lesson.
  if (to === null) {
    return (
      <span
        aria-disabled="true"
        className="flex h-[54px] items-center justify-center gap-2 rounded-[12px] bg-chip text-[15px] font-medium text-muted"
      >
        {shape}
      </span>
    );
  }

  return (
    <Link
      to={to}
      className="flex h-[54px] items-center justify-center gap-2 rounded-[12px] border border-line text-[15px] font-medium hover:bg-chip"
    >
      {shape}
    </Link>
  );
}

function Arrow({ direction }: { direction: "back" | "forward" }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      // The arrow follows the reading direction: "next" points right in
      // English and left in Arabic.
      className={direction === "back" ? "rtl:rotate-180" : "rotate-180 rtl:rotate-0"}
    >
      <path d="M12 5l-5 5 5 5" />
    </svg>
  );
}

function Centred({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-svh place-items-center bg-bg px-6 text-fg">{children}</div>;
}

/** "PDF 240 KB" — the kind from the name, the size in whole units. */
function describeFile(name: string, bytes: number): string {
  const dot = name.lastIndexOf(".");
  const kind = dot === -1 ? "" : name.slice(dot + 1).toUpperCase();
  const kb = bytes / 1024;
  const size = kb < 1024 ? `${Math.max(1, Math.round(kb))} KB` : `${Math.round(kb / 1024)} MB`;
  return kind === "" ? size : `${kind} ${size}`;
}
