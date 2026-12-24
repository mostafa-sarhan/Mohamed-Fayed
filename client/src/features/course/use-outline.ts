import { useCallback, useEffect, useState } from "react";
import { curriculumModules } from "../../components/layout/curriculum-menu";
import type { Lang } from "../../i18n/lang";
import { ApiError } from "../../lib/api";
import { fetchPublicOutline } from "./course.api";
import type { PublicLesson, PublicModule, PublicOutline } from "./course.types";

/**
 * What is inside the course, for the content page and the home page.
 *
 * Once the course is published, all of it is the owner's: his modules, his
 * names, his order. Until then the page still has something true to say, in
 * the list of modules that is built in. That list has no lengths and nothing
 * free in it, and `isLive` is how a page knows which of the two it is holding.
 */

/** A module as a page draws it: the server's, or the built-in list's. */
export type WayModule = {
  /** The server's id, or the built-in position — only React reads it. */
  key: string;
  title: string;
  /** The sentence the owner wrote for it, or null. Never one from here. */
  summary: string | null;
  lessons: PublicLesson[];
};

export type Way = {
  modules: WayModule[];
  lessonsTotal: number;
  secondsTotal: number | null;
  /** True once the server has answered with a published course. */
  isLive: boolean;
  /** True until the request has finished, one way or the other. */
  loading: boolean;
  /**
   * The server did not answer. Not the same as "nothing is published", which
   * is an answer: a page that cannot tell them apart would show the built-in
   * list to somebody whose connection dropped, and call it the course.
   */
  failed: boolean;
};

/** Modules that are there before the owner has published any. */
function builtIn(lang: Lang): WayModule[] {
  return curriculumModules(lang).map((module, index) => ({
    key: `built-${String(index)}`,
    title: module.title,
    summary: module.summary,
    lessons: module.points.map((title, at) => ({
      id: `built-${String(index)}-${String(at)}`,
      title,
      durationSec: null,
      isFree: false,
    })),
  }));
}

function combine(
  lang: Lang,
  outline: PublicOutline | null,
  { loading = false, failed = false } = {},
): Way {
  /* A published course with no modules in it has nothing to say either. */
  if (outline === null || outline.modules.length === 0) {
    const modules = builtIn(lang);
    return {
      modules,
      lessonsTotal: modules.reduce((sum, module) => sum + module.lessons.length, 0),
      secondsTotal: null,
      isLive: false,
      loading,
      failed,
    };
  }

  return {
    modules: outline.modules.map((module: PublicModule) => ({
      key: module.id,
      title: module.title,
      summary: module.description,
      lessons: module.lessons,
    })),
    lessonsTotal: outline.lessonsTotal,
    secondsTotal: outline.secondsTotal,
    isLive: true,
    loading: false,
    failed: false,
  };
}

export function useWay(lang: Lang): Way & { retry: () => void } {
  const [outline, setOutline] = useState<PublicOutline | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);

    void (async () => {
      try {
        setOutline(await fetchPublicOutline(controller.signal));
      } catch (error) {
        // 404 is the ordinary state of the site before launch.
        const unpublished = error instanceof ApiError && error.status === 404;
        if (!controller.signal.aborted && !unpublished) setFailed(true);
      } finally {
        // Not after an abort: this component is going away.
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => {
      controller.abort();
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  return { ...combine(lang, outline, { loading, failed }), retry };
}

/** Exported for the tests, which check the fallback without a network. */
export const combineForTest = combine;
