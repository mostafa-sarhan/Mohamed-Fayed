import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { describeAccountError } from "./account-errors";
import { ApiError } from "../../lib/http";
import {
  getSiteForEditing,
  putHome,
  toSave,
  whatIsMissing,
  type HomeSave,
} from "./site.api";

/**
 * The home page, being edited.
 *
 * Everything the editor does happens here and nowhere else: the draft, what
 * has changed, what stops it saving, and the one thing that makes this screen
 * different from the rest of the dashboard — a page that is edited as a whole
 * and saved as a whole, rather than a list of rows each saved on its own.
 *
 * Saved as a whole because the page is read as a whole: a half-applied save,
 * with the English headline changed and the Arabic one not, is a page that is
 * wrong in public.
 */
export function useHomeEditor() {
  const { t, locale } = useI18n();
  const words = t.admin.home;

  const [draft, setDraft] = useState<HomeSave | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /** What was last loaded or saved, for Undo and for "has this changed?". */
  const settled = useRef<HomeSave | null>(null);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    try {
      const site = await getSiteForEditing();
      const save = toSave(site);
      settled.current = save;
      setDraft(save);
      setDirty(false);
      setProblem(null);
      return site;
    } catch (thrown) {
      setProblem(describeAccountError(thrown, t.admin.errors).message ?? t.admin.errors.generic);
      return null;
    }
  }, [t.admin.errors]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Change part of the page.
   *
   * Takes a function of the current draft rather than a patch, because most
   * of what this editor does is move something in a list, and "the list with
   * item 3 one place earlier" is far easier to say as code than as data.
   */
  const change = useCallback((make: (current: HomeSave["home"]) => HomeSave["home"]) => {
    setDraft((current) => {
      if (current === null) return current;
      return { ...current, home: make(current.home) };
    });
    setDirty(true);
    setProblem(null);
  }, []);

  /** Back to the last thing that was loaded or saved. */
  const undo = useCallback(() => {
    if (settled.current === null) return;
    setDraft(settled.current);
    setDirty(false);
    setProblem(null);
  }, []);

  const save = useCallback(async (): Promise<boolean> => {
    if (draft === null) return false;

    const missing = whatIsMissing(draft.home, words.missing, locale);
    if (missing.length > 0) {
      setProblem(missing.join(" "));
      return false;
    }

    setSaving(true);
    try {
      const site = await putHome(draft);
      const fresh = toSave(site);
      settled.current = fresh;
      setDraft(fresh);
      setDirty(false);
      setProblem(null);
      return true;
    } catch (thrown) {
      if (thrown instanceof ApiError && thrown.code === "CHANGED_ELSEWHERE") {
        setProblem(words.savedElsewhere);
      } else if (thrown instanceof ApiError && thrown.code === "INCOMPLETE") {
        setProblem(thrown.message);
      } else {
        setProblem(
          describeAccountError(thrown, t.admin.errors).message ?? words.notSavedTryAgain,
        );
      }
      return false;
    } finally {
      setSaving(false);
    }
  }, [draft, locale, t.admin.errors, words]);

  /*
   * A warning before the tab closes on unsaved work.
   *
   * The browser decides the wording — it has for years, because a page that
   * could write its own was a page that could hold somebody hostage. All this
   * does is say that there is something to lose.
   */
  useEffect(() => {
    if (!dirty) return;

    function ask(event: BeforeUnloadEvent): void {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", ask);
    return () => {
      window.removeEventListener("beforeunload", ask);
    };
  }, [dirty]);

  return {
    draft,
    dirty,
    saving,
    problem,
    missing: draft === null ? [] : whatIsMissing(draft.home, words.missing, locale),
    change,
    undo,
    save,
    reload: load,
  };
}

/** One item moved one place, for the Move up and Move down buttons. */
export function moved<T>(items: T[], from: number, by: -1 | 1): T[] {
  const to = from + by;
  if (from < 0 || from >= items.length || to < 0 || to >= items.length) return items;

  const next = [...items];
  const [row] = next.splice(from, 1);
  if (row === undefined) return items;
  next.splice(to, 0, row);
  return next;
}

/**
 * One item dropped on another, for dragging.
 *
 * Separate from `moved` because dropping is not a series of single steps:
 * dragging the last row to the top is one movement, and expressing it as
 * eight swaps would animate eight times and read wrong to anybody watching.
 */
export function dropped<T>(items: T[], from: number, onto: number): T[] {
  if (from === onto || from < 0 || onto < 0 || from >= items.length || onto >= items.length) {
    return items;
  }

  const next = [...items];
  const [row] = next.splice(from, 1);
  if (row === undefined) return items;
  next.splice(onto, 0, row);
  return next;
}
