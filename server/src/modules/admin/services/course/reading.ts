/**
 * What the course pages read: the whole course, and one lesson.
 */
/**
 * The course, its modules, its lessons and their files.
 *
 * Three ideas run through this file.
 *
 * **One course.** The site sells one thing. Every route here finds it rather
 * than taking an id, which is one fewer thing a request can get wrong and one
 * fewer thing to check. If there is none, that is a state the owner has to
 * know about, not a 404 to puzzle over.
 *
 * **The course row is the lock.** Anything that moves content — creating,
 * deleting, moving between modules, writing the whole order — takes the same
 * row lock first. Positions are a shared sequence, and two writers deciding
 * independently what "position 3" means is how a list ends up with two
 * number threes and no way to tell which came first.
 *
 * **Order is sent whole, or not at all.** See `reorder`.
 */
import { AssetStatus, VideoJobStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { hiddenReason, isVisibleToStudents } from "../../../../lib/visibility.js";
import { lessonNotFound, theCourse } from "./rules.js";

/* -- reading --------------------------------------------------------------- */

export type LessonSummary = {
  id: string;
  title: string;
  position: number;
  isPreview: boolean;
  isPublished: boolean;
  durationSec: number | null;
  fileCount: number;
  videoStatus: AssetStatus | null;
  /**
   * How far an upload or an encode has got, 0-100, or null when nothing is
   * moving. The row shows it live, so the owner can see progress from the
   * course list without opening the lesson.
   */
  videoPercent: number | null;
  /** The one rule, answered here so no screen has to work it out again. */
  visibleToStudents: boolean;
};

export type ModuleSummary = {
  id: string;
  title: string;
  /** The sentence the course page shows under this module's name. */
  description: string | null;
  position: number;
  lessons: LessonSummary[];
};

export type CourseOverview = {
  id: string;
  title: string;
  /** The Arabic name, or null while the owner has not written one. */
  titleAr: string | null;
  isPublished: boolean;
  moduleCount: number;
  lessonCount: number;
  previewCount: number;
  modules: ModuleSummary[];
};

/**
 * The whole course, in order, in two queries.
 *
 * Two, and not two-plus-one-per-lesson. The file counts come from a single
 * grouped query rather than from `_count` on every row, because Prisma's
 * nested `_count` on a list this shape is a join that fans out — and a course
 * is read on every visit to the section, so the shape of this query is the
 * shape of the page's speed as the course grows.
 */
export async function getCourse(): Promise<CourseOverview> {
  const course = await theCourse();

  const modules = await prisma.module.findMany({
    where: { courseId: course.id },
    orderBy: { position: "asc" },
    select: {
      id: true,
      title: true,
      description: true,
      position: true,
      lessons: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          title: true,
          position: true,
          isPreview: true,
          isPublished: true,
          durationSec: true,
          videoAsset: { select: { status: true } },
        },
      },
    },
  });

  const lessonIds = modules.flatMap((module) => module.lessons.map((lesson) => lesson.id));
  const fileCounts = await countFiles(lessonIds);
  const inFlight = await videosInFlight(lessonIds);

  let lessonCount = 0;
  let previewCount = 0;

  const shaped: ModuleSummary[] = modules.map((module) => ({
    id: module.id,
    title: module.title,
    description: module.description,
    position: module.position,
    lessons: module.lessons.map((lesson) => {
      const settled = lesson.videoAsset?.status ?? null;
      /*
       * Something arriving beats what is already there.
       *
       * While a replacement uploads or encodes, the lesson still points at
       * the video students are watching — that is what keeps it playing —
       * so the row has to be told about the pending one separately. The row
       * shows the work in progress, because that is the thing the owner is
       * waiting on; what students see has not changed and is not what this
       * tag is for.
       */
      const moving = inFlight.get(lesson.id) ?? null;
      const videoStatus = moving?.status ?? settled;

      lessonCount += 1;
      if (lesson.isPreview) previewCount += 1;

      return {
        id: lesson.id,
        title: lesson.title,
        position: lesson.position,
        isPreview: lesson.isPreview,
        isPublished: lesson.isPublished,
        durationSec: lesson.durationSec,
        fileCount: fileCounts.get(lesson.id) ?? 0,
        videoStatus,
        videoPercent: moving?.percent ?? null,
        // The rule still asks about the *lesson's* video, not the one on its
        // way: a lesson whose replacement is half-encoded is exactly as
        // visible as it was this morning.
        visibleToStudents: isVisibleToStudents({
          isPublished: lesson.isPublished,
          videoStatus: settled,
        }),
      };
    }),
  }));

  return {
    id: course.id,
    title: course.title,
    titleAr: course.titleAr,
    isPublished: course.isPublished,
    moduleCount: shaped.length,
    lessonCount,
    previewCount,
    modules: shaped,
  };
}

/**
 * Every upload and encode in progress, in two flat queries.
 *
 * Two queries and not two-per-lesson: the same rule the file counts follow.
 * A course with four hundred lessons costs the same four round trips as one
 * with four, which is what keeps this page's speed independent of how much
 * work has been done on the course.
 */
async function videosInFlight(
  lessonIds: string[],
): Promise<Map<string, { status: AssetStatus; percent: number | null }>> {
  if (lessonIds.length === 0) return new Map();

  const [uploads, jobs] = await Promise.all([
    prisma.videoUpload.findMany({
      where: { lessonId: { in: lessonIds } },
      select: { lessonId: true, totalBytes: true, receivedBytes: true },
    }),
    prisma.videoJob.findMany({
      where: {
        lessonId: { in: lessonIds },
        status: { in: [VideoJobStatus.QUEUED, VideoJobStatus.RUNNING] },
      },
      // Lesson jobs only: the queue also carries the home page's films,
      // which have no lesson and belong to no card on this screen.
      select: { lessonId: true, progress: true },
    }),
  ]);

  const byLesson = new Map<string, { status: AssetStatus; percent: number | null }>();

  for (const job of jobs) {
    if (job.lessonId === null) continue;
    byLesson.set(job.lessonId, { status: AssetStatus.PROCESSING, percent: job.progress });
  }

  // Uploads last: a lesson with both is one where a *second* video is being
  // sent while the first encodes, and the upload is the newer fact.
  for (const upload of uploads) {
    byLesson.set(upload.lessonId, {
      status: AssetStatus.UPLOADING,
      percent:
        upload.totalBytes > 0n
          ? Math.min(100, Number((upload.receivedBytes * 100n) / upload.totalBytes))
          : 0,
    });
  }

  return byLesson;
}

/** One grouped query for every lesson's file count, however many there are. */
async function countFiles(lessonIds: string[]): Promise<Map<string, number>> {
  if (lessonIds.length === 0) return new Map();

  const rows = await prisma.lessonAttachment.groupBy({
    by: ["lessonId"],
    where: { lessonId: { in: lessonIds } },
    _count: { _all: true },
  });

  return new Map(rows.map((row) => [row.lessonId, row._count._all]));
}

export type LessonFile = {
  id: string;
  title: string;
  originalName: string;
  sizeBytes: number;
  position: number;
  createdAt: Date;
};

export type LessonDetail = {
  id: string;
  title: string;
  description: string | null;
  isPreview: boolean;
  isPublished: boolean;
  durationSec: number | null;
  videoStatus: AssetStatus | null;
  visibleToStudents: boolean;
  hiddenReason: ReturnType<typeof hiddenReason>;
  moduleId: string;
  moduleTitle: string;
  /** Its place in the module, counted from one, for the subtitle line. */
  lessonNumber: number;
  moduleNumber: number;
  /** Every module, so the page's Module select needs no second request. */
  modules: { id: string; title: string }[];
  files: LessonFile[];
  /**
   * How many students have watched any of this.
   *
   * On the detail answer rather than on the delete call, because the dialog
   * has to warn *before* the owner presses the button, and a dialog that
   * fetches when it opens is a dialog that sometimes opens empty.
   */
  studentsWithProgress: number;
};

export async function getLesson(lessonId: string): Promise<LessonDetail> {
  const course = await theCourse();

  const lesson = await prisma.lesson.findFirst({
    where: { id: lessonId, module: { courseId: course.id } },
    select: {
      id: true,
      title: true,
      description: true,
      isPreview: true,
      isPublished: true,
      durationSec: true,
      position: true,
      moduleId: true,
      videoAsset: { select: { status: true } },
      module: { select: { id: true, title: true, position: true } },
      attachments: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          title: true,
          position: true,
          createdAt: true,
          asset: { select: { originalName: true, sizeBytes: true } },
        },
      },
      _count: { select: { progress: true } },
    },
  });

  if (!lesson) throw lessonNotFound();

  const modules = await prisma.module.findMany({
    where: { courseId: course.id },
    orderBy: { position: "asc" },
    select: { id: true, title: true },
  });

  const videoStatus = lesson.videoAsset?.status ?? null;
  const facts = { isPublished: lesson.isPublished, videoStatus };

  return {
    id: lesson.id,
    title: lesson.title,
    description: lesson.description,
    isPreview: lesson.isPreview,
    isPublished: lesson.isPublished,
    durationSec: lesson.durationSec,
    videoStatus,
    visibleToStudents: isVisibleToStudents(facts),
    hiddenReason: hiddenReason(facts),
    moduleId: lesson.moduleId,
    moduleTitle: lesson.module.title,
    lessonNumber: lesson.position + 1,
    moduleNumber: lesson.module.position + 1,
    modules,
    files: lesson.attachments.map((file) => ({
      id: file.id,
      title: file.title,
      originalName: file.asset.originalName,
      // Number, not BigInt: a lesson file is capped at 200 MB, which is far
      // inside what a double holds exactly, and BigInt does not survive JSON.
      sizeBytes: Number(file.asset.sizeBytes),
      position: file.position,
      createdAt: file.createdAt,
    })),
    studentsWithProgress: lesson._count.progress,
  };
}
