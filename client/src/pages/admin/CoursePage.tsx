import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "../../components/auth/Spinner";
import { ApiError } from "../../lib/http";
import { describeAccountError } from "../../features/admin/account-errors";
import { isApiCode } from "../../features/admin/admin-errors";
import {
  type CourseOverview,
  deleteModule,
  getCourse,
  patchLesson,
  patchModule,
  postLesson,
  postModule,
  putCoursePublished,
} from "../../features/admin/course.api";
import {
  canStepLesson,
  canStepModule,
  describeLessonSpot,
  describeModuleSpot,
  type Direction,
  findLesson,
  moveLesson,
  moveModule,
  stepLesson,
  stepModule,
} from "../../features/admin/course-order";
import { useCourseOrder } from "../../features/admin/useCourseOrder";
import { isolate } from "../../i18n/isolate";
import { useI18n } from "../../i18n/useAdminI18n";
import { useDragSort } from "../../features/admin/useDragSort";
import {
  DeleteModuleDialog,
  LessonNameDialog,
  ModuleNameDialog,
  UnpublishCourseDialog,
} from "./CourseDialogs";
import { CourseHealth } from "./CourseHealth";
import { CourseModuleCard } from "./CourseModuleCard";
import { Switch } from "../../components/admin/Switch";
import type { AdminDictionary } from "../../i18n/types";

/**
 * The course: its modules, its lessons, and the order they are in.
 *
 * Two kinds of change happen here and they are handled differently on purpose.
 *
 * **Order** moves on screen first and is saved behind the scenes, because a
 * drag that waits for a server is not a drag, and because a failed save can be
 * put back — the old order is still an order.
 *
 * **Everything else** — publishing, adding, deleting — waits for the server
 * and redraws from its answer. A switch that flips before the server agrees is
 * a switch that will eventually be wrong about whether a lesson is live.
 */

type Dialog =
  | { kind: "add-module" }
  | { kind: "rename-module"; id: string; title: string; description: string | null }
  | { kind: "delete-module"; id: string; title: string; lessons: number }
  | { kind: "add-lesson"; moduleId: string; moduleTitle: string }
  | { kind: "unpublish" }
  | null;

/** How often the list asks again while a video is uploading or encoding. */
const VIDEO_POLL_MS = 5000;

/**
 * The course with its lists guaranteed to be lists.
 *
 * The type says `modules` and `lessons` are always there, and the server
 * always sends them — but the type is a description of the answer, not a
 * check on it, and the page reads `course.modules` half a dozen times on the
 * way to its first paint. One answer without them took the whole page down
 * with a thrown `undefined`, which is a worse way to say "no modules" than
 * the empty state this page already has. Done once, here, so nothing
 * downstream has to ask.
 */
function withLists(answer: CourseOverview): CourseOverview {
  return {
    ...answer,
    modules: (answer.modules ?? []).map((module) => ({
      ...module,
      lessons: module.lessons ?? [],
    })),
  };
}

export function CoursePage() {
  const { t, locale } = useI18n();
  const words = t.admin.course;
  const numbers = new Intl.NumberFormat(locale);

  const [course, setCourse] = useState<CourseOverview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [noCourse, setNoCourse] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [dialogFailure, setDialogFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [savingPublished, setSavingPublished] = useState(false);
  const [savingPreview, setSavingPreview] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(true);
  /** What to put the focus back on once a move has redrawn the list. */
  const refocus = useRef<{ row: string; direction: Direction } | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async (): Promise<CourseOverview | null> => {
    try {
      const answer = withLists(await getCourse());
      if (!mounted.current) return null;
      setCourse(answer);
      setProblem(null);
      setNoCourse(false);
      return answer;
    } catch (thrown) {
      if (!mounted.current) return null;
      // No course is a thing to say, not a thing to retry — and it must never
      // read as a lost session.
      if (isApiCode(thrown, "NO_COURSE")) setNoCourse(true);
      else
        setProblem(
          describeAccountError(thrown, t.admin.errors).message ?? t.admin.errors.generic,
        );
      return null;
    }
  }, [t.admin.errors]);

  useEffect(() => {
    void load();
  }, [load]);

  /*
   * While a video is moving, ask again every five seconds.
   *
   * Both conditions, and neither is optional. Only while something is
   * actually uploading or encoding, because a settled course has nothing to
   * poll for; and only while the tab is visible, because an encode runs for
   * forty minutes and a background tab asking all the way through is a
   * request every five seconds that nobody will ever look at the answer to.
   */
  /* Every step optional: an answer that arrives without its modules — or a
     module without its lessons — is a course with nothing moving in it, not
     a page that throws on the way to finding that out. */
  const moving =
    course?.modules?.some((module) =>
      module.lessons?.some(
        (lesson) => lesson.videoStatus === "UPLOADING" || lesson.videoStatus === "PROCESSING",
      ),
    ) ?? false;

  useEffect(() => {
    if (!moving) return;

    let timer: number | undefined;
    const tick = () => {
      if (document.visibilityState === "visible") void load();
      timer = window.setTimeout(tick, VIDEO_POLL_MS);
    };
    timer = window.setTimeout(tick, VIDEO_POLL_MS);

    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [moving, load]);

  /**
   * The server says the list is no longer the list.
   *
   * Another tab added a lesson, or deleted one, while this page was being
   * rearranged. There is nothing to merge: the order was built from rows that
   * have changed. Reload, and say so plainly.
   */
  const courseChanged = useCallback(() => {
    setNotice(words.changedElsewhere);
    void load().then((fresh) => {
      if (fresh !== null) order.settle(fresh);
    });
    // `order` is created below and is stable; naming it here would be a cycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, words.changedElsewhere]);

  const order = useCourseOrder({
    course,
    onCourse: setCourse,
    onCourseChanged: courseChanged,
  });

  /**
   * Keeps the focus on the thing that moved.
   *
   * Reordering a keyed list moves real DOM nodes, and a focused node that is
   * moved loses focus — which for a keyboard user means the second press of
   * Move down goes nowhere. So the control is found again and focused after
   * the list redraws.
   *
   * Twice, not once: the list redraws when the move is shown and again when
   * the server's answer arrives, and both redraws move the node. The target
   * is therefore kept until the save has settled rather than consumed on the
   * first render.
   *
   * And the button that was pressed is not always the one to focus. Nudging
   * something to the very top disables Move up — the browser then blurs it,
   * because a disabled control cannot hold focus, and focus falls to the body.
   * Which is how this was found: in a real browser, not in a test. So the
   * direction that was pressed is preferred and the other is the fallback,
   * and focus stays on the row either way.
   */
  useEffect(() => {
    const target = refocus.current;
    if (target === null || course === null) return;

    const button = (direction: Direction): HTMLButtonElement | null =>
      document.querySelector<HTMLButtonElement>(
        `[data-sortable="${target.row}"] button[data-move="${direction}"]`,
      );

    const wanted = button(target.direction);
    const other = button(target.direction === "up" ? "down" : "up");
    const usable = wanted !== null && !wanted.disabled ? wanted : other;

    if (usable !== null && !usable.disabled) usable.focus();
    if (!order.saving) refocus.current = null;
  }, [course, order.saving]);

  const rearrange = useCallback(
    (
      next: CourseOverview,
      announce: string,
      focus: { row: string; direction: Direction } | null,
    ) => {
      if (focus !== null) refocus.current = focus;
      setSaid(announce);
      order.apply(next);
    },
    [order],
  );

  /* -- the moves --------------------------------------------------------- */

  const stepTheLesson = useCallback(
    (lessonId: string, direction: Direction) => {
      if (course === null) return;
      const next = stepLesson(course, lessonId, direction);
      if (next === course) return;

      rearrange(next, describeLessonSpot(next, lessonId, words.spot, locale), {
        row: lessonId,
        direction,
      });
    },
    [course, locale, rearrange, words.spot],
  );

  const stepTheModule = useCallback(
    (moduleId: string, direction: Direction) => {
      if (course === null) return;
      const next = stepModule(course, moduleId, direction);
      if (next === course) return;

      rearrange(next, describeModuleSpot(next, moduleId, words.spot, locale), {
        row: moduleId,
        direction,
      });
    },
    [course, locale, rearrange, words.spot],
  );

  const drag = useDragSort({
    disabled: pending || savingPublished,
    onDropLesson: (lessonId, moduleId, beforeId) => {
      if (course === null) return;

      const target = course.modules.find((module) => module.id === moduleId);
      if (!target) return;

      const at =
        beforeId === null ? target.lessons.length : target.lessons.findIndex((l) => l.id === beforeId);
      if (at === -1) return;

      // The index is read against the list without the lesson in it, which is
      // what moveLesson expects: dropping onto a row below your own position
      // in the same module would otherwise land one place too far.
      const from = findLesson(course, lessonId);
      const index = from?.moduleId === moduleId && from.index < at ? at - 1 : at;

      const next = moveLesson(course, lessonId, { moduleId, index });
      if (next === course) return;
      rearrange(next, describeLessonSpot(next, lessonId, words.spot, locale), null);
    },
    onDropModule: (moduleId, beforeModuleId) => {
      if (course === null) return;
      const to = course.modules.findIndex((module) => module.id === beforeModuleId);
      if (to === -1) return;

      const next = moveModule(course, moduleId, to);
      if (next === course) return;
      rearrange(next, describeModuleSpot(next, moduleId, words.spot, locale), null);
    },
  });

  /* -- the switches ------------------------------------------------------ */

  const publish = useCallback(
    async (next: boolean): Promise<void> => {
      setSavingPublished(true);
      setNotice(null);
      try {
        setCourse(await putCoursePublished(next));
        setDialog(null);
        setSaid(next ? words.isPublished : words.isUnpublished);
      } catch (thrown) {
        setNotice(`${whyNot(thrown, words)} ${words.courseAsItWas}`);
      } finally {
        if (mounted.current) setSavingPublished(false);
      }
    },
    [words],
  );

  const setPreview = useCallback(
    async (lessonId: string, next: boolean): Promise<void> => {
      setSavingPreview(lessonId);
      setNotice(null);
      try {
        await patchLesson(lessonId, { isPreview: next });
        // Re-read rather than patching the row: the preview count in the
        // header is part of the answer and would otherwise drift.
        await load();
        setSaid(next ? words.lesson.previewOn : words.lesson.previewOff);
      } catch (thrown) {
        // A fixed sentence, not the server's. What matters here is that
        // nothing changed — the switch still shows what the site holds — and
        // the server's own wording ("Validation failed") does not say that.
        setNotice(`${whyNot(thrown, words)} ${words.switchAsItWas}`);
      } finally {
        if (mounted.current) setSavingPreview(null);
      }
    },
    [load, words],
  );

  /* -- the dialogs ------------------------------------------------------- */

  const act = useCallback(
    async (work: () => Promise<CourseOverview>, announce: string): Promise<void> => {
      setPending(true);
      setDialogFailure(null);
      try {
        const answer = await work();
        if (!mounted.current) return;
        setCourse(answer);
        order.settle(answer);
        setDialog(null);
        setSaid(announce);
        setNotice(null);
      } catch (thrown) {
        if (!mounted.current) return;
        if (isApiCode(thrown, "MODULE_NOT_EMPTY")) {
          setDialogFailure(words.moduleNotEmpty);
          void load();
          return;
        }
        setDialogFailure(
          describeAccountError(thrown, t.admin.errors).message ?? words.didntWork,
        );
      } finally {
        if (mounted.current) setPending(false);
      }
    },
    [load, order, t.admin.errors, words],
  );

  /* -- the states -------------------------------------------------------- */

  if (noCourse) {
    return (
      <Frame heading={heading} title={words.title}>
        <p className="mt-4 max-w-[56ch] text-[14px] leading-relaxed text-muted">{words.noCourse}</p>
      </Frame>
    );
  }

  if (problem !== null) {
    return (
      <Frame heading={heading} title={words.title}>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="m-0 flex-1 text-[14px] text-danger">
            {problem}
          </p>
          <button
            type="button"
            onClick={() => {
              setProblem(null);
              void load();
            }}
            className="h-11 cursor-pointer rounded-full border-0 bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line nav:h-[34px]"
          >
            {t.admin.common.tryAgain}
          </button>
        </div>
      </Frame>
    );
  }

  if (course === null) {
    return (
      <Frame heading={heading} title={words.title}>
        <p className="mt-4 flex items-center gap-2.5 text-[14px] text-muted">
          <Spinner className="h-4 w-4" />
          {words.loading}
        </p>
      </Frame>
    );
  }

  /*
   * Two kinds of busy, and the distinction matters.
   *
   * `busy` blocks the things that must not overlap: a dialog's request, a
   * switch, publishing. Saving the *order* is not one of them — a save in
   * flight must not stop the next nudge, because nudging something three
   * places is three presses and waiting for a round trip between each is the
   * difference between usable and not. Overlapping moves are safe because
   * they collapse into one arrangement; see useCourseOrder.
   */
  const busy = pending || savingPublished || savingPreview !== null;
  const settling = busy || order.saving;

  return (
    <div className="pt-4 nav:pt-5">
      {/* Everything this page wants to say, read out once, from one place. */}
      <p role="status" aria-live="polite" className="sr-only">
        {said}
      </p>

      <div className="flex flex-col gap-4 nav:flex-row nav:items-end nav:justify-between nav:gap-4">
        <div className="min-w-0">
          <h1
            ref={heading}
            tabIndex={-1}
            className="m-0 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none rtl:tracking-normal"
          >
            {words.title}
          </h1>
          {/* No `dir="auto"`: this is a sentence of ours with his name in it,
              and a sentence belongs to the language it is written in. With
              `auto` the English course name decided the direction of the
              whole line and the Arabic read "وحدات · 15 درس · 0 مجاني 6 ·
              AI Commercials" — every piece in the wrong place. The isolate
              around the name is what keeps the name itself in order; the
              paragraph takes its direction from the page, as `<html dir>`
              sets it. */}
          <p className="m-0 mt-2 text-start text-[14px] text-muted">
            {words.summary(
              // Isolated, because this is the owner's name inside our
              // sentence: see src/i18n/isolate.ts.
              isolate(course.title),
              words.modules(course.moduleCount),
              words.lessons(course.lessonCount),
              numbers.format(course.previewCount),
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3.5">
          <span className="flex items-center gap-2.5 text-[14px] font-medium text-ink">
            {words.published}
            <Switch
              checked={course.isPublished}
              saving={savingPublished}
              disabled={pending}
              label={words.published}
              describedBy="published-note"
              onChange={(next) => {
                // Turning it off asks first: it closes buying for everyone
                // who has not bought yet, which is not an undo away.
                if (next) void publish(true);
                else {
                  setDialogFailure(null);
                  setDialog({ kind: "unpublish" });
                }
              }}
            />
          </span>

          <button
            type="button"
            disabled={settling}
            onClick={() => {
              setDialogFailure(null);
              setDialog({ kind: "add-module" });
            }}
            className="h-[38px] cursor-pointer rounded-full border-0 bg-accent px-4 text-[13px] font-semibold text-on-accent transition-colors duration-200 hover:bg-accent-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            {words.addModule}
          </button>
        </div>
      </div>

      {/* What a visitor sees, and why, whenever it is not what he expects.
          Above the module list, because it is about the whole page rather
          than about any one lesson in it. */}
      <CourseHealth course={course} />

      <p id="published-note" className="sr-only">
        {course.isPublished ? words.publishedOn : words.publishedOff}
      </p>

      {/* One line for anything that went wrong, including an order put back. */}
      {order.failure ?? notice ? (
        <p
          role="alert"
          className="mt-4 flex items-start justify-between gap-3 rounded-[14px] bg-warn-bg px-4 py-3 text-[13.5px] font-medium leading-[1.45] text-warn"
        >
          <span>{order.failure ?? notice}</span>
          <button
            type="button"
            onClick={() => {
              order.dismiss();
              setNotice(null);
            }}
            aria-label={words.dismiss}
            className="-m-1 flex-none cursor-pointer rounded-[8px] border-0 bg-transparent p-1 text-current transition-opacity duration-200 hover:opacity-70"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 20 20"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            >
              <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
            </svg>
          </button>
        </p>
      ) : null}

      {course.modules.length === 0 ? (
        <div className="mt-5 rounded-[18px] bg-surface px-6 py-12 text-center shadow-[inset_0_0_0_1px_var(--line)]">
          <p className="m-0 text-[15px] font-semibold text-ink">{words.emptyTitle}</p>
          <p className="m-0 mt-2 text-[14px] leading-relaxed text-muted">{words.emptyBody}</p>
          <button
            type="button"
            onClick={() => {
              setDialogFailure(null);
              setDialog({ kind: "add-module" });
            }}
            className="mt-5 h-11 cursor-pointer rounded-full border-0 bg-accent px-5 text-[14px] font-semibold text-on-accent transition-colors duration-200 hover:bg-accent-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {words.addModule}
          </button>
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-3">
          {course.modules.map((module, index) => (
            <CourseModuleCard
              key={module.id}
              module={module}
              number={index + 1}
              busy={busy}
              settling={settling}
              savingPreview={savingPreview}
              dragging={drag.dragging}
              over={drag.over}
              canUp={canStepModule(course, module.id, "up")}
              canDown={canStepModule(course, module.id, "down")}
              canStepLesson={(lessonId, direction) => canStepLesson(course, lessonId, direction)}
              onRename={() => {
                setDialogFailure(null);
                setDialog({
                  kind: "rename-module",
                  id: module.id,
                  title: module.title,
                  description: module.description,
                });
              }}
              onDelete={() => {
                setDialogFailure(null);
                setDialog({
                  kind: "delete-module",
                  id: module.id,
                  title: module.title,
                  lessons: module.lessons.length,
                });
              }}
              onAddLesson={() => {
                setDialogFailure(null);
                setDialog({ kind: "add-lesson", moduleId: module.id, moduleTitle: module.title });
              }}
              onStepModule={(direction) => stepTheModule(module.id, direction)}
              onStepLesson={stepTheLesson}
              onPreview={(lessonId, next) => void setPreview(lessonId, next)}
              onDragStartModule={(event) =>
                drag.start({ kind: "module", id: module.id }, event)
              }
              onDragStartLesson={(lessonId, event) =>
                drag.start({ kind: "lesson", id: lessonId, moduleId: module.id }, event)
              }
              onDragEnd={drag.end}
              onDragOverModule={(event) => drag.overTarget(`module:${module.id}`, event)}
              onDragOverLesson={(key, event) => drag.overTarget(key, event)}
              onDropModule={(event) => drag.drop({ kind: "module", id: module.id }, event)}
              onDropLesson={(beforeId, event) =>
                drag.drop({ kind: "lesson", moduleId: module.id, beforeId }, event)
              }
            />
          ))}
        </div>
      )}

      {dialog?.kind === "add-module" ? (
        <ModuleNameDialog
          heading={words.dialogs.addModule}
          action={words.dialogs.addModule}
          pending={pending}
          failure={dialogFailure}
          onClose={() => setDialog(null)}
          onSave={(title) => void act(() => postModule(title), words.dialogs.moduleAdded(title))}
        />
      ) : null}

      {dialog?.kind === "rename-module" ? (
        <ModuleNameDialog
          heading={words.dialogs.editModule}
          action={t.admin.common.save}
          initial={dialog.title}
          initialDescription={dialog.description}
          describable
          pending={pending}
          failure={dialogFailure}
          onClose={() => setDialog(null)}
          onSave={(title, description) =>
            void act(
              () => patchModule(dialog.id, { title, description }),
              words.dialogs.moduleSaved,
            )
          }
        />
      ) : null}

      {dialog?.kind === "delete-module" ? (
        <DeleteModuleDialog
          title={dialog.title}
          lessonCount={dialog.lessons}
          pending={pending}
          failure={dialogFailure}
          onClose={() => setDialog(null)}
          onConfirm={() => void act(() => deleteModule(dialog.id), words.dialogs.moduleDeleted)}
        />
      ) : null}

      {dialog?.kind === "add-lesson" ? (
        <LessonNameDialog
          moduleTitle={dialog.moduleTitle}
          pending={pending}
          failure={dialogFailure}
          onClose={() => setDialog(null)}
          onSave={(title) =>
            void act(
              () => postLesson(dialog.moduleId, title).then((answer) => answer.course),
              words.dialogs.lessonAdded(title),
            )
          }
        />
      ) : null}

      {dialog?.kind === "unpublish" ? (
        <UnpublishCourseDialog
          pending={savingPublished}
          failure={dialogFailure}
          onClose={() => setDialog(null)}
          onConfirm={() => void publish(false)}
        />
      ) : null}
    </div>
  );
}

function Frame({
  heading,
  title,
  children,
}: {
  heading: React.RefObject<HTMLHeadingElement>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="pt-4 nav:pt-5">
      <h1
        ref={heading}
        tabIndex={-1}
        className="m-0 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none rtl:tracking-normal"
      >
        {title}
      </h1>
      {children}
    </div>
  );
}

/**
 * The first half of "that didn't save" — why it didn't.
 *
 * Deliberately not the server's own sentence. These are switches: the fact
 * the owner needs is that nothing changed, and "Validation failed" does not
 * say that. Only a request that never arrived is called out separately,
 * because "try again" is good advice then and nowhere else.
 */
function whyNot(thrown: unknown, words: AdminDictionary["admin"]["course"]): string {
  const silent = thrown instanceof ApiError && thrown.status === 0;
  return silent ? words.notSavedSilent : words.notSaved;
}
