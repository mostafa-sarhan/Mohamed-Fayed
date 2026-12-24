/**
 * The course outline, fetched once and shared by both learn pages.
 *
 * One fetch rather than one per page: the sidebar is on every lesson, and
 * refetching the whole course on every lesson click would redraw the list a
 * student is reading. The lesson pages ask it to refresh after a change that
 * moves a tick, and nothing else.
 */

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../../lib/api";
import { fetchOutline } from "./learn.api";
import type { Outline } from "./learn.types";

export type CourseState = {
  outline: Outline | null;
  loading: boolean;
  /** True when the server says this account may not have the course. */
  refused: boolean;
  failed: boolean;
  refresh: () => void;
};

/**
 * `enabled: false` asks nothing at all.
 *
 * A hook cannot be called conditionally, so the condition has to live
 * inside it. The account page is the case: it mounts the "carry on" card for
 * everybody and the card decides what to draw — and without this, somebody
 * who has not bought the course would make a request on every visit for the
 * server to refuse.
 */
export function useCourse({ enabled = true }: { enabled?: boolean } = {}): CourseState {
  const [outline, setOutline] = useState<Outline | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [refused, setRefused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;

    const abort = new AbortController();
    let alive = true;

    void (async () => {
      try {
        const course = await fetchOutline(abort.signal);
        if (!alive) return;
        setOutline(course);
        setRefused(false);
        setFailed(false);
      } catch (error) {
        if (!alive || abort.signal.aborted) return;
        // 403 NOT_ENROLLED is not a failure — it is an answer, and the page
        // has something kind to say about it.
        if (error instanceof ApiError && error.status === 403) setRefused(true);
        else if (error instanceof ApiError && error.status === 401) {
          // The wrapper has already ended the session; the guard will move
          // them to sign in. Saying anything here would flash a message on
          // the way out.
        } else setFailed(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
      abort.abort();
    };
  }, [attempt, enabled]);

  const refresh = useCallback(() => setAttempt((count) => count + 1), []);

  return { outline, loading, refused, failed, refresh };
}
