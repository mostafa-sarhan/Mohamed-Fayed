import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useI18n } from "../../i18n/useAdminI18n";
import { ApiError } from "../../lib/http";
import { describeAccountError } from "./account-errors";
import {
  getStudents,
  STUDENT_FILTERS,
  type StudentFilter,
  type StudentListResult,
  type StudentQuery,
} from "./students.api";

/** How long to wait after the last keystroke before asking the server. */
const TYPING_PAUSE = 300;

function readFilter(raw: string | null): StudentFilter {
  return STUDENT_FILTERS.includes(raw as StudentFilter) ? (raw as StudentFilter) : "all";
}

function readPage(raw: string | null): number {
  const page = Number.parseInt(raw ?? "1", 10);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/**
 * The student list, driven by the address bar.
 *
 * The query lives in the URL and nowhere else. That is what makes reload,
 * Back, Forward and a pasted link all work without a line of code about any
 * of them: there is no second copy of "what am I looking at" to keep in step.
 * It is also what makes returning from a student land on the same view — the
 * link back carries the query, so the page is rebuilt from it.
 *
 * Two problems come with typing into a URL, and both are handled here.
 *
 * **Waiting.** A request per keystroke is six requests for "sara" and five
 * wasted. The text in the box is local state and updates instantly; the URL
 * and the request follow about a third of a second later.
 *
 * **Races.** Those requests do not come back in the order they were sent. A
 * slow answer for "sa" arriving after a fast one for "sara" would replace
 * the right list with a stale one. Every request carries a sequence number
 * and only the newest may write to the screen — and the older one is
 * aborted, so it usually never arrives at all.
 */
export function useStudentList() {
  const { t } = useI18n();
  const words = t.admin.errors;

  const [params, setParams] = useSearchParams();

  const filter = readFilter(params.get("filter"));
  const page = readPage(params.get("page"));
  const q = params.get("q") ?? "";

  // What is in the box right now, which runs ahead of the URL while typing.
  const [typed, setTyped] = useState(q);

  // The address changed under us — Back, Forward, or the sidebar's "Find a
  // student" — so the box has to catch up with it.
  const lastQ = useRef(q);
  useEffect(() => {
    if (lastQ.current !== q) {
      lastQ.current = q;
      setTyped(q);
    }
  }, [q]);

  const [result, setResult] = useState<StudentListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);

  /** The sequence number of the newest request; older answers are dropped. */
  const latest = useRef(0);
  const inFlight = useRef<AbortController | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async (query: StudentQuery): Promise<void> => {
    const ticket = (latest.current += 1);

    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;

    setLoading(true);

    try {
      const answer = await getStudents(query, { signal: controller.signal });
      if (ticket !== latest.current) return;
      setResult(answer);
      setProblem(null);
    } catch (thrown) {
      // An abort is this hook's own doing, not a failure to report.
      if (controller.signal.aborted || ticket !== latest.current) return;
      setProblem(describeAccountError(thrown, words).message ?? words.generic);
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, [words]);

  useEffect(() => {
    void load({ filter, q, page });
  }, [load, filter, q, page, reloadKey]);

  useEffect(() => () => inFlight.current?.abort(), []);

  /** Writes the query to the address, replacing so typing leaves no history. */
  const put = useCallback(
    (next: Partial<StudentQuery>, options: { replace?: boolean } = {}) => {
      const merged: StudentQuery = { filter, q, page, ...next };
      const updated = new URLSearchParams();
      if (merged.filter !== "all") updated.set("filter", merged.filter);
      if (merged.q !== "") updated.set("q", merged.q);
      if (merged.page !== 1) updated.set("page", String(merged.page));

      lastQ.current = merged.q;
      setParams(updated, { replace: options.replace ?? false });
    },
    [filter, q, page, setParams],
  );

  // The pause. Typing moves `typed`; this moves the URL once it stops.
  useEffect(() => {
    if (typed === q) return;

    const timer = setTimeout(() => {
      // A new search starts at page one: page five of "sara" is not a place
      // the old page number has any claim on.
      put({ q: typed, page: 1 }, { replace: true });
    }, TYPING_PAUSE);

    return () => {
      clearTimeout(timer);
    };
  }, [typed, q, put]);

  return {
    filter,
    page,
    q,
    typed,
    setTyped,
    result,
    loading,
    problem,
    /** Switches tab, back to the first page. */
    setFilter: (next: StudentFilter) => {
      put({ filter: next, page: 1 });
    },
    setPage: (next: number) => {
      put({ page: next });
    },
    retry: () => {
      setReloadKey((key) => key + 1);
    },
    /** For the link back from a student, so the view is restored exactly. */
    query: { filter, q, page } satisfies StudentQuery,
  };
}

/** True when a failure was the student not being there, rather than a fault. */
export function isMissing(thrown: unknown): boolean {
  return thrown instanceof ApiError && thrown.status === 404;
}
