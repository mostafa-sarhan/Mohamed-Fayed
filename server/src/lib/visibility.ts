/**
 * When a student may see a lesson.
 *
 * One definition, in one place, because this question is about to be asked
 * from several: the owner's course screen explains it, the public course page
 * lists what can be watched before paying, the student's lesson page enforces
 * it, and the video stage will ask it again once a video can become READY.
 * Four copies of a rule like this is how a lesson ends up listed on one
 * screen and missing from another.
 *
 * **A student sees a lesson only when the lesson is published and its video
 * is READY.** Both halves, always. Published-but-no-video is a lesson the
 * owner has finished writing and not finished filming; listing it would
 * promise something that cannot be played. A ready video on an unpublished
 * lesson is work in progress.
 *
 * What this rule is *not* about is the course being published. That decides
 * whether new visitors can find the course and whether it can be bought — it
 * does not reach inside and hide lessons from students who already paid.
 * Someone who bought a course keeps what they bought.
 */
import { AssetStatus } from "@prisma/client";

/** The least a caller has to know about a lesson to answer the question. */
export type VisibilityFacts = {
  isPublished: boolean;
  videoStatus: AssetStatus | null;
};

export function isVisibleToStudents(lesson: VisibilityFacts): boolean {
  return lesson.isPublished && lesson.videoStatus === AssetStatus.READY;
}

/**
 * Why a published lesson is still not visible, or null when it is.
 *
 * The owner's screen needs this, not just the yes/no: "published, and
 * students still cannot see it" is the single most confusing state in the
 * whole section, and the cure is a sentence saying which half is missing.
 */
export type HiddenReason = "unpublished" | "no_video" | "video_not_ready";

export function hiddenReason(lesson: VisibilityFacts): HiddenReason | null {
  if (!lesson.isPublished) return "unpublished";
  if (lesson.videoStatus === null) return "no_video";
  if (lesson.videoStatus !== AssetStatus.READY) return "video_not_ready";
  return null;
}
