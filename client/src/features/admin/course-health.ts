import type { CourseOverview } from "./course.api";
import type { Offer } from "./pricing.api";
import type { SavedSettings } from "../home/site.api";

/**
 * Why a visitor is not seeing what the owner thinks they are seeing.
 *
 * Pure, and in its own file, so the rules can be read and tested without a
 * dialog, a request or a router around them. `pages/admin/CourseHealth`
 * fetches the three things below and draws what comes back.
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
      sees: "Nobody sees any lessons.",
      why: "The course is not published, so the page shows the eight built-in module names and no lesson rows at all.",
      fix: { label: "Publish it with the switch above", to: "/admin/course" },
    });
  } else if (visible.length === 0) {
    notes.push({
      key: "no-visible-lessons",
      sees: "Nobody sees any lessons.",
      why:
        lessons.length === 0
          ? "There are no lessons yet — a module on its own shows its name and sentence and nothing else."
          : "Every lesson is either unpublished or still waiting on its video, and a lesson only appears once both are done.",
      fix:
        firstHidden === undefined
          ? { label: "Add a lesson", to: "/admin/course" }
          : { label: `Open “${firstHidden.title}”`, to: lessonPath(firstHidden.id) },
    });
  }

  if (course.isPublished && visible.length > 0 && free.length === 0) {
    notes.push({
      key: "no-free",
      sees: "Nobody can watch anything before paying.",
      why:
        course.previewCount === 0
          ? "No lesson is marked free to watch, so the page shows the trailer in one wide door instead of three lessons."
          : "The lessons marked free are not visible yet — unpublished, or still waiting on their video.",
      fix:
        firstVisible === undefined
          ? { label: "Open a lesson", to: "/admin/course" }
          : {
              label: `Mark “${firstVisible.title}” free to watch`,
              to: lessonPath(firstVisible.id),
            },
    });
  }

  if (offer !== null && offer.priceCents <= 0) {
    notes.push({
      key: "no-price",
      sees: "Nobody sees a price.",
      why: "The price is not set, so the payment section shows no figures and no form.",
      fix: { label: "Set the price", to: SETTINGS },
    });
  }

  if (offer !== null && !offer.isEnrollmentOpen) {
    notes.push({
      key: "closed",
      sees: "Nobody can join.",
      why: "Enrolment is closed, so the page says the course is closed to new students.",
      fix: { label: "Open enrolment", to: SETTINGS },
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
        sees: "Nobody can pay.",
        why: settings.isInstapayOn
          ? "InstaPay is on but there is no WhatsApp number to send the message to. The page says the payment is being set up and offers whichever contact details are filled in."
          : settings.isCardPaymentOn
            ? "Card payment is switched on, but no card provider is connected to the server yet — that part is not built. InstaPay is off. The page says the payment is being set up."
            : "No way to pay is switched on. The page says the payment is being set up and offers whichever contact details are filled in.",
        fix: { label: "Set a way to pay", to: SETTINGS },
      });
    }
  }

  return notes;
}
