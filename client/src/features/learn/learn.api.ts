import { apiRequest } from "../../lib/api";
import type { Lesson, Mark, Outline, StudentPayment } from "./learn.types";

/**
 * The student's course, through the same wrapper as everything else — so a
 * session that expired mid-lesson is refreshed once and retried, rather than
 * throwing the student out of a video they were watching.
 */
export function fetchOutline(signal?: AbortSignal): Promise<Outline> {
  return apiRequest<Outline>("/learn/course", signal ? { signal } : {});
}

export function fetchLesson(lessonId: string, signal?: AbortSignal): Promise<Lesson> {
  return apiRequest<Lesson>(`/learn/lessons/${lessonId}`, signal ? { signal } : {});
}

/**
 * Where the student has got to, in whole seconds.
 *
 * Rounded here as well as bounded on the server: the player reports
 * fractions, and sending 612.4083 would be refused by a schema that asks for
 * an integer — correctly, but the rounding belongs where the fraction comes
 * from.
 */
export function savePosition(lessonId: string, positionSec: number): Promise<Mark> {
  return apiRequest<Mark>(`/learn/lessons/${lessonId}/position`, {
    method: "PUT",
    body: { positionSec: Math.max(0, Math.floor(positionSec)) },
  });
}

export function setCompleted(lessonId: string, completed: boolean): Promise<Mark> {
  return apiRequest<Mark>(`/learn/lessons/${lessonId}/completion`, {
    method: "PUT",
    body: { completed },
  });
}

export function fetchPayments(signal?: AbortSignal): Promise<{ payments: StudentPayment[] }> {
  return apiRequest<{ payments: StudentPayment[] }>("/auth/payments", signal ? { signal } : {});
}

/* -- addresses the player hands to the browser ----------------------------- */

/**
 * These four are URLs rather than fetches: a `<video>` element and hls.js
 * fetch them themselves, with the session cookie, and the only thing this
 * module can usefully decide is where they live.
 *
 * `/api` and not the API wrapper's root, because the wrapper exists to parse
 * JSON and refresh sessions, and none of these is JSON.
 */
export function masterPlaylistUrl(lessonId: string): string {
  return `/api/learn/lessons/${lessonId}/media/master.m3u8`;
}

export function posterUrl(lessonId: string): string {
  return `/api/learn/lessons/${lessonId}/poster`;
}

export function fileUrl(fileId: string): string {
  return `/api/learn/files/${fileId}`;
}

/* -- addresses inside the course ------------------------------------------- */

/**
 * The address of one lesson, in a language.
 *
 * Here rather than in `paths.ts` because the lesson id is data, not a page:
 * the page list is what both languages' route tables are built from, and an
 * entry with a parameter in it would be generated into the address itself.
 */
export function lessonHref(lang: string, lessonId: string): string {
  return `/${lang}/learn/${lessonId}`;
}
