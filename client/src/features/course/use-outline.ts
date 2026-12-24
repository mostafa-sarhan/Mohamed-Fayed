import { useEffect, useState } from "react";
import { curriculumModules } from "../../components/layout/curriculum-menu";
import type { Lang } from "../../i18n/lang";
import { fetchPublicOutline } from "./course.api";
import type { PublicLesson, PublicModule, PublicOutline } from "./course.types";

/**
 * What is inside the course, and what the page draws before it knows.
 *
 * The fallback is the point of this file. The course may not be published
 * yet, or may have no lessons filmed, or the request may simply be slow —
 * and in every one of those cases the page still has something true to say,
 * because the eight modules and what they cover are already in the bundle.
 * What it does not have is lesson names, lengths or counts, and it says none
 * of those rather than inventing them.
 */

/** A module as the page draws it: the server's, or the built-in list's. */
export type WayModule = {
  /** The server's id, or the built-in position — only React reads it. */
  key: string;
  title: string;
  /**
   * The sentence under the title, written by the owner, or null.
   *
   * It used to come from the home page's eight-module list matched **by
   * position**, and that was wrong in a way that only showed up once the
   * course was real: rename a module, reorder two, add a ninth, and every
   * sentence described a different module than the one it sat under. The
   * owner writes this in the dashboard, in his words, or the module has no
   * sentence and none is drawn.
   *
   * The built-in list is still used, but only for the eight modules shown
   * while nothing is published — where the server has said nothing at all
   * and there is no owner's text to be wrong about.
   */
  summary: string | null;
  lessons: PublicLesson[];
};

export type Way = {
  modules: WayModule[];
  lessonsTotal: number;
  secondsTotal: number | null;
  /** Every free lesson in the course, in the order the modules list them. */
  freeLessons: PublicLesson[];
  /**
   * True once the server has answered with a published course.
   *
   * The page uses it to decide whether it may say a number out loud: with no
   * outline there are no lesson counts, no total length and no promise of
   * free lessons.
   */
  isLive: boolean;
  /**
   * True until the request has finished, one way or the other.
   *
   * `isLive` alone cannot tell "still asking" from "asked, and there is no
   * published course" — it is false for both — and the two want opposite
   * things on screen: quiet grey rows for the first, a sentence and a way
   * back for the second. The course page ignores this and draws its eight
   * built-in modules either way, which is what it has always done.
   */
  loading: boolean;
};

function combine(lang: Lang, outline: PublicOutline | null, loading = false): Way {
  if (outline === null) {
    /* The only place the built-in list is read: before the server has said
       anything. Once it has, the modules and their sentences are his. */
    return {
      modules: curriculumModules(lang).map((module, index) => ({
        key: `built-${String(index)}`,
        title: module.title,
        summary: module.summary,
        lessons: [],
      })),
      lessonsTotal: 0,
      secondsTotal: null,
      freeLessons: [],
      isLive: false,
      loading,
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
    freeLessons: outline.modules.flatMap((module) =>
      module.lessons.filter((lesson) => lesson.isFree),
    ),
    isLive: true,
    loading: false,
  };
}

export function useWay(lang: Lang): Way {
  const [outline, setOutline] = useState<PublicOutline | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        setOutline(await fetchPublicOutline(controller.signal));
      } catch {
        /*
         * Nothing to say, and nobody to say it to.
         *
         * A 404 here is the ordinary state of the site before launch: the
         * course is not published, so there is no outline. A failure is the
         * same picture from the page's point of view — draw the eight
         * modules, name no lessons, promise no free ones.
         */
      } finally {
        // Not after an abort: this component is going away, and setting
        // state on the way out is a warning and nothing else.
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  return combine(lang, outline, loading);
}

/** Exported for the tests, which check the fallback without a network. */
export const combineForTest = combine;
