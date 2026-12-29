import type { CourseOverview } from "./course.api";
import type { Offer } from "./pricing.api";
import type { SavedSettings } from "../home/site.api";
import type { AdminCourseDict } from "../../i18n/types";

/**
 * Why a visitor is not seeing what the owner thinks they are seeing.
 *
 * Pure, and in its own file, so the rules can be read and tested without a
 * dialog, a request or a router around them. `pages/admin/CourseHealth`
 * fetches the three things below and draws what comes back.
 *
 * The wording is handed in rather than written here, because the panel is
 * read in both languages and these rules are the only place that decides
 * which sentence applies. The caller passes `t.admin.course.health`.
 */
export type Note = {
  key: string;
  /** What a visitor sees. Said first, because that is what he came to know. */
  sees: string;
  /** Why, and what to do about it. */
  why: string;
  fix: { label: string; to: string };
};


const SETTINGS = "/admin/settings";

/**
 * Each note is one thing a visitor is missing, in the order they would meet
 * it going down the page: the lessons, then the free films, then the price,
 * then the way to pay.
 *
 * They are not mutually exclusive on purpose. An unpublished course with no
 * price has two things wrong with it and will still have the second one
 * wrong after the first is fixed, so both are said now rather than one after
 * the other across two visits.
 */
export function whatIsWrong(
  course: CourseOverview,
  offer: Offer | null,
  settings: SavedSettings | null,
  words: AdminCourseDict["health"],
): Note[] {
  const notes: Note[] = [];

  const lessons = course.modules.flatMap((module) => module.lessons);
  const visible = lessons.filter((lesson) => lesson.visibleToStudents);
  const free = visible.filter((lesson) => lesson.isPreview);

  /* Somewhere to send him for a lesson: the first one that is hidden when
     something is hidden, else the first one there is. */
  const firstHidden = lessons.find((lesson) => !lesson.visibleToStudents);
  const firstVisible = visible[0];
  const lessonPath = (id: string): string => `/admin/course/lessons/${id}`;

  if (!course.isPublished) {
    notes.push({
      key: "unpublished",
      sees: words.unpublished.sees,
      why: words.unpublished.why,
      fix: { label: words.unpublished.fix, to: "/admin/course" },
    });
  } else if (visible.length === 0) {
    notes.push({
      key: "no-visible-lessons",
      sees: words.noVisibleLessons.sees,
      why:
        lessons.length === 0
          ? words.noVisibleLessons.whyNone
          : words.noVisibleLessons.whyHidden,
      fix:
        firstHidden === undefined
          ? { label: words.noVisibleLessons.addLesson, to: "/admin/course" }
          : {
              label: words.noVisibleLessons.openLesson(firstHidden.title),
              to: lessonPath(firstHidden.id),
            },
    });
  }

  if (course.isPublished && visible.length > 0 && free.length === 0) {
    notes.push({
      key: "no-free",
      sees: words.noFree.sees,
      why:
        course.previewCount === 0 ? words.noFree.whyNoneMarked : words.noFree.whyNotVisible,
      fix:
        firstVisible === undefined
          ? { label: words.noFree.openALesson, to: "/admin/course" }
          : {
              label: words.noFree.markFree(firstVisible.title),
              to: lessonPath(firstVisible.id),
            },
    });
  }

  if (offer !== null && offer.priceCents <= 0) {
    notes.push({
      key: "no-price",
      sees: words.noPrice.sees,
      why: words.noPrice.why,
      fix: { label: words.noPrice.fix, to: SETTINGS },
    });
  }

  if (offer !== null && !offer.isEnrollmentOpen) {
    notes.push({
      key: "closed",
      sees: words.closed.sees,
      why: words.closed.why,
      fix: { label: words.closed.fix, to: SETTINGS },
    });
  }

  /*
   * A way to pay, which is two separate facts the dashboard shows as one
   * switch each.
   *
   * InstaPay needs its switch **and** a WhatsApp number, because the button
   * opens a message to that number; a card needs the owner's switch **and** a
   * provider on the server, which is not his to turn on and is not yet
   * built. The note says which half is missing rather than "no way to pay",
   * because "I did switch it on" is the first thing he would say.
   */
  if (offer !== null && offer.priceCents > 0 && offer.isEnrollmentOpen && settings !== null) {
    const instapay = settings.isInstapayOn && (settings.whatsappNumber ?? "") !== "";
    if (!instapay && !settings.cardPaymentAvailable) {
      notes.push({
        key: "no-way-to-pay",
        sees: words.noWayToPay.sees,
        why: settings.isInstapayOn
          ? words.noWayToPay.whyNoNumber
          : settings.isCardPaymentOn
            ? words.noWayToPay.whyCardOnly
            : words.noWayToPay.whyNeither,
        fix: { label: words.noWayToPay.fix, to: SETTINGS },
      });
    }
  }

  return notes;
}
