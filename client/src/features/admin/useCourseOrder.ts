import { useCallback, useRef, useState } from "react";
import { ApiError } from "../../lib/http";
import { useI18n } from "../../i18n/useAdminI18n";
import { type CourseOverview, orderOf, putOrder } from "./course.api";

/**
 * Saving the order the owner has arranged.
 *
 * Three things have to be true at once, and each one is easy to get wrong on
 * its own:
 *
 * **The screen moves at once.** Waiting for the server before the row moves
 * makes dragging feel broken, and a keyboard move with a round trip in it is
 * unusable.
 *
 * **Saves cannot overtake each other.** Four quick nudges are four requests,
 * and if the second answers after the third the course ends up in the order
 * the owner passed *through* rather than the one they stopped at. So only one
 * save is ever in flight: the rest collapse into "save the current order when
 * this one is done", which is both correct and fewer requests, because the
 * endpoint takes the whole arrangement rather than a step.
 *
 * **A failure puts it back.** Not back one step — back to the last order the
 * server is known to hold, because the moves since then were never saved.
 */

export type OrderState = {
  /** Saving, so the row can show it and a second drag can be refused. */
  saving: boolean;
  /** Set when a save failed and the order was put back. */
  failure: string | null;
};

export function useCourseOrder(options: {
  /** The course as shown, and the setter the moves go through. */
  course: CourseOverview | null;
  onCourse: (course: CourseOverview) => void;
  /**
   * Called when the server says the list is no longer the list. The page
   * reloads and explains; nothing here can mend an order built on a course
   * that has changed.
   */
  onCourseChanged: () => void;
}) {
  const { course, onCourse, onCourseChanged } = options;

  // Read inside rather than taken as an argument: the wording changes with
  // the dashboard's language, and the two sentences below are the only ones
  // this hook ever shows.
  const words = useI18n().t.admin.course;

  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  /** The last order the server is known to hold, for putting back. */
  const saved = useRef<CourseOverview | null>(null);
  /** The order to send once the save in flight finishes, if any. */
  const queued = useRef<CourseOverview | null>(null);
  const inFlight = useRef(false);

  // Read through a ref so the callbacks below do not have to be rebuilt on
  // every render — they are handed to every row on the page.
  const latest = useRef({ onCourse, onCourseChanged, words });
  latest.current = { onCourse, onCourseChanged, words };

  const run = useCallback(async (next: CourseOverview): Promise<void> => {
    if (inFlight.current) {
      // Replaced, not appended: the newest arrangement is the only one worth
      // sending, and the ones it passed through are not states the owner
      // asked to keep.
      queued.current = next;
      return;
    }

    inFlight.current = true;
    setSaving(true);
    setFailure(null);

    let current = next;

    try {
      for (;;) {
        const answer = await putOrder(orderOf(current));
        saved.current = answer;

        const after = queued.current;
        queued.current = null;
        if (after === null) {
          // The server's own answer is what the page shows from here: it
          // carries the positions it actually wrote.
          latest.current.onCourse(answer);
          break;
        }
        current = after;
      }
    } catch (error) {
      queued.current = null;

      if (error instanceof ApiError && error.code === "COURSE_CHANGED") {
        latest.current.onCourseChanged();
        return;
      }

      // Back to the last order the server is known to hold. Not one step
      // back: every move since the last successful save is unsaved, and
      // leaving some of them on screen would show an order nothing holds.
      const back = saved.current;
      if (back !== null) latest.current.onCourse(back);

      setFailure(
        error instanceof ApiError && error.isUnreachable
          ? latest.current.words.orderNotSavedOffline
          : latest.current.words.orderNotSaved,
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }, []);

  /**
   * Shows a new arrangement and saves it.
   *
   * The first call also records what the order was, so a failure has
   * somewhere to go back to — the course as it arrived from the server, which
   * is by definition an order the server holds.
   */
  const apply = useCallback(
    (next: CourseOverview): void => {
      if (saved.current === null && course !== null) saved.current = course;
      latest.current.onCourse(next);
      void run(next);
    },
    [course, run],
  );

  /** After a reload: whatever was being saved is no longer worth putting back. */
  const settle = useCallback((fresh: CourseOverview): void => {
    saved.current = fresh;
    queued.current = null;
    setFailure(null);
  }, []);

  const dismiss = useCallback(() => setFailure(null), []);

  return { apply, settle, dismiss, saving, failure } satisfies OrderState & {
    apply: (next: CourseOverview) => void;
    settle: (fresh: CourseOverview) => void;
    dismiss: () => void;
  };
}
