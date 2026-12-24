import { adminRequest } from "./admin.api";

/**
 * The course routes, as the dashboard sees them.
 *
 * Every write answers with the whole course as it now is, and the page
 * redraws from that — the same bargain the student routes make. Guessing what
 * changed and patching the screen is how a list ends up disagreeing with the
 * database, and order is exactly the thing that goes wrong invisibly when it
 * does.
 */

/** As the Asset table has it. "No video" is `null`, not a status. */
export type VideoStatus = "UPLOADING" | "PROCESSING" | "READY" | "FAILED";

export type LessonSummary = {
  id: string;
  title: string;
  position: number;
  isPreview: boolean;
  isPublished: boolean;
  durationSec: number | null;
  fileCount: number;
  videoStatus: VideoStatus | null;
  videoPercent: number | null;
  visibleToStudents: boolean;
};

export type ModuleSummary = {
  id: string;
  title: string;
  /** The sentence shown under this module's name on the course page. */
  description: string | null;
  position: number;
  lessons: LessonSummary[];
};

export type CourseOverview = {
  id: string;
  title: string;
  isPublished: boolean;
  moduleCount: number;
  lessonCount: number;
  previewCount: number;
  modules: ModuleSummary[];
};

export type LessonFile = {
  id: string;
  title: string;
  originalName: string;
  sizeBytes: number;
  position: number;
  createdAt: string;
};

/** Why students cannot see a lesson, or null when they can. */
export type HiddenReason = "unpublished" | "no_video" | "video_not_ready";

export type LessonDetail = {
  id: string;
  title: string;
  description: string | null;
  isPreview: boolean;
  isPublished: boolean;
  durationSec: number | null;
  videoStatus: VideoStatus | null;
  visibleToStudents: boolean;
  hiddenReason: HiddenReason | null;
  moduleId: string;
  moduleTitle: string;
  lessonNumber: number;
  moduleNumber: number;
  modules: { id: string; title: string }[];
  files: LessonFile[];
  studentsWithProgress: number;
};

/* -- reading --------------------------------------------------------------- */

export function getCourse(signal?: AbortSignal): Promise<CourseOverview> {
  return adminRequest<CourseOverview>("/course", signal ? { signal } : {});
}

export function getLesson(lessonId: string, signal?: AbortSignal): Promise<LessonDetail> {
  return adminRequest<LessonDetail>(
    `/course/lessons/${encodeURIComponent(lessonId)}`,
    signal ? { signal } : {},
  );
}

/* -- the course ------------------------------------------------------------ */

export function putCoursePublished(isPublished: boolean): Promise<CourseOverview> {
  return adminRequest<CourseOverview>("/course", { method: "PATCH", body: { isPublished } });
}

/* -- modules --------------------------------------------------------------- */

export function postModule(title: string): Promise<CourseOverview> {
  return adminRequest<CourseOverview>("/course/modules", { method: "POST", body: { title } });
}

/**
 * Edits a module: its name, the sentence under it, or both.
 *
 * `description` is sent only when it was given, so a caller that changes the
 * name does not have to know what the sentence currently is — and cannot
 * blank it by not knowing.
 */
export function patchModule(
  moduleId: string,
  change: { title?: string; description?: string | null },
): Promise<CourseOverview> {
  return adminRequest<CourseOverview>(`/course/modules/${encodeURIComponent(moduleId)}`, {
    method: "PATCH",
    body: change,
  });
}

export function deleteModule(moduleId: string): Promise<CourseOverview> {
  return adminRequest<CourseOverview>(`/course/modules/${encodeURIComponent(moduleId)}`, {
    method: "DELETE",
  });
}

/* -- lessons --------------------------------------------------------------- */

export function postLesson(
  moduleId: string,
  title: string,
): Promise<{ course: CourseOverview; lessonId: string }> {
  return adminRequest<{ course: CourseOverview; lessonId: string }>("/course/lessons", {
    method: "POST",
    body: { moduleId, title },
  });
}

export type LessonEdit = {
  title?: string;
  description?: string | null;
  isPreview?: boolean;
  isPublished?: boolean;
  moduleId?: string;
};

export function patchLesson(lessonId: string, edit: LessonEdit): Promise<LessonDetail> {
  return adminRequest<LessonDetail>(`/course/lessons/${encodeURIComponent(lessonId)}`, {
    method: "PATCH",
    body: edit,
  });
}

export function deleteLesson(lessonId: string): Promise<CourseOverview> {
  return adminRequest<CourseOverview>(`/course/lessons/${encodeURIComponent(lessonId)}`, {
    method: "DELETE",
  });
}

/* -- the order ------------------------------------------------------------- */

/**
 * The whole arrangement, every time.
 *
 * Not "move lesson X above lesson Y": the server checks that the ids are
 * exactly the ones it has and refuses with COURSE_CHANGED otherwise, which is
 * the only way an order built from a stale list can be caught. A relative
 * move would apply happily to a course that has changed underneath it.
 */
export function putOrder(
  modules: { id: string; lessonIds: string[] }[],
): Promise<CourseOverview> {
  return adminRequest<CourseOverview>("/course/order", { method: "PUT", body: { modules } });
}

/** The order the server would be sent for a course as it stands. */
export function orderOf(course: CourseOverview): { id: string; lessonIds: string[] }[] {
  return course.modules.map((module) => ({
    id: module.id,
    lessonIds: module.lessons.map((lesson) => lesson.id),
  }));
}

/* -- lesson files ---------------------------------------------------------- */

export function patchFile(
  lessonId: string,
  fileId: string,
  title: string,
): Promise<LessonDetail> {
  return adminRequest<LessonDetail>(
    `/course/lessons/${encodeURIComponent(lessonId)}/files/${encodeURIComponent(fileId)}`,
    { method: "PATCH", body: { title } },
  );
}

export function deleteFile(lessonId: string, fileId: string): Promise<LessonDetail> {
  return adminRequest<LessonDetail>(
    `/course/lessons/${encodeURIComponent(lessonId)}/files/${encodeURIComponent(fileId)}`,
    { method: "DELETE" },
  );
}

/** Where a file is downloaded from. Guarded, so it is a plain navigation. */
export function fileHref(lessonId: string, fileId: string): string {
  return `/api/admin/course/lessons/${encodeURIComponent(lessonId)}/files/${encodeURIComponent(fileId)}`;
}
