/**
 * What the rest of the server may use from the course service.
 *
 * Exactly what the course controller imports, and nothing more. The files
 * beside this one import each other directly; this list is the way in from
 * outside the folder.
 */
export { getCourse, getLesson } from "./reading.js";
export type {
  CourseOverview,
  LessonDetail,
  LessonFile,
  LessonSummary,
  ModuleSummary,
} from "./reading.js";
export type { CourseActionContext } from "./rules.js";
export { setCoursePublished, setCourseArabicTitle } from "./publishing.js";
export { createModule, deleteModule, updateModule } from "./modules.js";
export { createLesson, deleteLesson, updateLesson } from "./lessons.js";
export { reorder } from "./ordering.js";
export { attachFile, fileForDownload, lessonAcceptingFiles, removeFile, renameFile } from "./files.js";
