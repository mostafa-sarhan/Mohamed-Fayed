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
import {
  AssetKind,
  AssetStatus,
  type Prisma,
  type PrismaClient,
  VideoJobStatus,
} from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { type RequestOrigin, writeAuditLog } from "../../lib/audit.js";
import { MAX_FILES_PER_LESSON } from "../../lib/file-types.js";
import { hiddenReason, isVisibleToStudents } from "../../lib/visibility.js";
import { AppError } from "../../utils/app-error.js";
import { purgeLessonVideo } from "./video.service.js";

type Tx = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

export type CourseActionContext = {
  actorId: string;
  origin: RequestOrigin;
};

/* -- refusals -------------------------------------------------------------- */

/**
 * There is no course row at all.
 *
 * Its own code rather than a 404, because the two mean different things to
 * the screen: a 404 says "you asked for something that is not there", and
 * this says "the thing every other screen assumes exists has not been made
 * yet". The page can say so and offer the one action that helps.
 */
function noCourse(): AppError {
  return new AppError(404, "NO_COURSE", "There is no course yet.");
}

function moduleNotFound(): AppError {
  return new AppError(404, "MODULE_NOT_FOUND", "That module is not there.");
}

function lessonNotFound(): AppError {
  return new AppError(404, "LESSON_NOT_FOUND", "That lesson is not there.");
}

function attachmentNotFound(): AppError {
  return new AppError(404, "FILE_NOT_FOUND", "That file is not there.");
}

/**
 * A module still holding lessons.
 *
 * The schema cascades — deleting the module would take its lessons, their
 * files and every student's progress in them with it, quietly. So the check
 * lives inside the transaction that would do the deleting, where nothing can
 * slip in between a count and a delete.
 */
function moduleNotEmpty(lessons: number): AppError {
  return new AppError(
    409,
    "MODULE_NOT_EMPTY",
    "Move or delete its lessons first.",
    { lessons },
  );
}

/**
 * The order that arrived does not describe the course that exists.
 *
 * One answer for every way that can happen — a lesson added in another tab, a
 * module deleted, an id repeated, an id from somewhere else entirely —
 * because they all need the same thing from the page: fetch the list again.
 * Nothing is written.
 */
function courseChanged(): AppError {
  return new AppError(
    409,
    "COURSE_CHANGED",
    "The course changed while you were arranging it. Reloading the latest order.",
  );
}

/* -- the lock -------------------------------------------------------------- */

/**
 * Locks the course row for the rest of this transaction.
 *
 * `FOR UPDATE` on one row: every writer of positions queues behind it, so
 * "read the highest position, add one" is safe, and a whole-order write
 * cannot interleave with a create. The lock is held until commit, which for
 * these transactions is milliseconds.
 *
 * Returns the id, so callers that only wanted the course get it from the same
 * statement.
 */
async function lockCourse(tx: Tx): Promise<string> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Course" ORDER BY "createdAt" ASC LIMIT 1 FOR UPDATE
  `;
  const id = rows[0]?.id;
  if (id === undefined) throw noCourse();
  return id;
}

/** The one course, unlocked, for reads. */
async function theCourse() {
  const course = await prisma.course.findFirst({ orderBy: { createdAt: "asc" } });
  if (!course) throw noCourse();
  return course;
}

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
      select: { lessonId: true, progress: true },
    }),
  ]);

  const byLesson = new Map<string, { status: AssetStatus; percent: number | null }>();

  for (const job of jobs) {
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

/* -- the course itself ----------------------------------------------------- */

/**
 * Publishing, and unpublishing.
 *
 * Unpublishing takes the course off the shelf: new visitors cannot find it
 * and nobody can buy it. It does **not** reach inside and hide lessons from
 * students who already paid — they bought access, and taking it away because
 * the owner is rewriting the sales page would be a refund the owner did not
 * offer. `isEnrollmentOpen` moves with it, because a course nobody can see
 * should not be one somebody can still check out of a stale tab.
 */
export async function setCoursePublished(
  isPublished: boolean,
  context: CourseActionContext,
): Promise<CourseOverview> {
  const course = await theCourse();

  await prisma.course.update({
    where: { id: course.id },
    data: { isPublished, isEnrollmentOpen: isPublished },
  });

  await writeAuditLog({
    action: isPublished ? "course.published" : "course.unpublished",
    actorId: context.actorId,
    targetType: "Course",
    targetId: course.id,
    origin: context.origin,
  });

  return getCourse();
}

/* -- modules --------------------------------------------------------------- */

export async function createModule(
  input: { title: string },
  context: CourseActionContext,
): Promise<CourseOverview> {
  const moduleId = await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    // Under the lock, so two modules added at once cannot both claim the same
    // last position.
    const last = await tx.module.findFirst({
      where: { courseId },
      orderBy: { position: "desc" },
      select: { position: true },
    });

    const created = await tx.module.create({
      data: { courseId, title: input.title, position: (last?.position ?? -1) + 1 },
      select: { id: true },
    });

    return created.id;
  });

  await writeAuditLog({
    action: "course.module_created",
    actorId: context.actorId,
    targetType: "Module",
    targetId: moduleId,
    meta: { title: input.title },
    origin: context.origin,
  });

  return getCourse();
}

export async function renameModule(
  moduleId: string,
  input: { title: string },
  context: CourseActionContext,
): Promise<CourseOverview> {
  const course = await theCourse();

  const changed = await prisma.module.updateMany({
    where: { id: moduleId, courseId: course.id },
    data: { title: input.title },
  });
  if (changed.count === 0) throw moduleNotFound();

  await writeAuditLog({
    action: "course.module_renamed",
    actorId: context.actorId,
    targetType: "Module",
    targetId: moduleId,
    meta: { title: input.title },
    origin: context.origin,
  });

  return getCourse();
}

/**
 * Deletes an empty module, and closes the gap it leaves.
 *
 * The emptiness check is inside the transaction and after the lock, for a
 * reason worth spelling out: `Module -> Lesson` cascades, so without it,
 * deleting a module takes its lessons, their files and every student's
 * progress with it, and the owner's only warning would have been a row count
 * read a moment earlier in another statement.
 */
export async function deleteModule(
  moduleId: string,
  context: CourseActionContext,
): Promise<CourseOverview> {
  await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    const found = await tx.module.findFirst({
      where: { id: moduleId, courseId },
      select: { id: true, position: true, _count: { select: { lessons: true } } },
    });
    if (!found) throw moduleNotFound();
    if (found._count.lessons > 0) throw moduleNotEmpty(found._count.lessons);

    await tx.module.delete({ where: { id: found.id } });

    // Close the gap, so positions stay 0..n-1 and the numbers the owner sees
    // are the numbers stored.
    await tx.module.updateMany({
      where: { courseId, position: { gt: found.position } },
      data: { position: { decrement: 1 } },
    });
  });

  await writeAuditLog({
    action: "course.module_deleted",
    actorId: context.actorId,
    targetType: "Module",
    targetId: moduleId,
    origin: context.origin,
  });

  return getCourse();
}

/* -- lessons --------------------------------------------------------------- */

export async function createLesson(
  input: { moduleId: string; title: string },
  context: CourseActionContext,
): Promise<{ course: CourseOverview; lessonId: string }> {
  const lessonId = await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    const module = await tx.module.findFirst({
      where: { id: input.moduleId, courseId },
      select: { id: true },
    });
    if (!module) throw moduleNotFound();

    const last = await tx.lesson.findFirst({
      where: { moduleId: module.id },
      orderBy: { position: "desc" },
      select: { position: true },
    });

    const created = await tx.lesson.create({
      // isPublished is left to the schema default, which is false: a lesson
      // is written, filmed and then shown, in that order.
      data: { moduleId: module.id, title: input.title, position: (last?.position ?? -1) + 1 },
      select: { id: true },
    });

    return created.id;
  });

  await writeAuditLog({
    action: "course.lesson_created",
    actorId: context.actorId,
    targetType: "Lesson",
    targetId: lessonId,
    meta: { title: input.title, moduleId: input.moduleId },
    origin: context.origin,
  });

  return { course: await getCourse(), lessonId };
}

/**
 * Edits a lesson, including moving it to another module.
 *
 * The move is the part that needs the lock: it takes the lesson out of one
 * ordered list and puts it at the end of another, and both lists have to
 * stay 0..n-1 while that happens.
 */
export async function updateLesson(
  lessonId: string,
  input: {
    title?: string | undefined;
    description?: string | null | undefined;
    isPreview?: boolean | undefined;
    isPublished?: boolean | undefined;
    moduleId?: string | undefined;
  },
  context: CourseActionContext,
): Promise<LessonDetail> {
  await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    const lesson = await tx.lesson.findFirst({
      where: { id: lessonId, module: { courseId } },
      select: { id: true, moduleId: true, position: true },
    });
    if (!lesson) throw lessonNotFound();

    const data: Prisma.LessonUpdateInput = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description;
    if (input.isPreview !== undefined) data.isPreview = input.isPreview;
    // Publishing never asks about the video. A lesson can be marked ready to
    // show before it has one; the screen is what explains that students will
    // not see it until the video is. Refusing here would mean the owner
    // cannot record the decision until the upload finishes, which is backwards.
    if (input.isPublished !== undefined) data.isPublished = input.isPublished;

    if (input.moduleId !== undefined && input.moduleId !== lesson.moduleId) {
      const target = await tx.module.findFirst({
        where: { id: input.moduleId, courseId },
        select: { id: true },
      });
      if (!target) throw moduleNotFound();

      const last = await tx.lesson.findFirst({
        where: { moduleId: target.id },
        orderBy: { position: "desc" },
        select: { position: true },
      });

      data.module = { connect: { id: target.id } };
      data.position = (last?.position ?? -1) + 1;

      // And close the gap behind it in the module it left.
      await tx.lesson.updateMany({
        where: { moduleId: lesson.moduleId, position: { gt: lesson.position } },
        data: { position: { decrement: 1 } },
      });
    }

    await tx.lesson.update({ where: { id: lesson.id }, data });
  });

  await writeAuditLog({
    action: "course.lesson_updated",
    actorId: context.actorId,
    targetType: "Lesson",
    targetId: lessonId,
    meta: { changed: Object.keys(input) },
    origin: context.origin,
  });

  return getLesson(lessonId);
}

/**
 * Deletes a lesson, its files and the progress students had in it.
 *
 * The rows cascade; the bytes do not. So the stored files are collected
 * inside the transaction and deleted from storage **after** it commits, by
 * the caller. A file removed before the commit would be gone from a lesson
 * that still exists if the transaction then rolled back.
 */
export async function deleteLesson(
  lessonId: string,
  context: CourseActionContext,
): Promise<{
  course: CourseOverview;
  storageKeys: string[];
  videoKeys: string[];
  studentsAffected: number;
}> {
  const result = await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    const lesson = await tx.lesson.findFirst({
      where: { id: lessonId, module: { courseId } },
      select: {
        id: true,
        moduleId: true,
        position: true,
        attachments: { select: { assetId: true, asset: { select: { storageKey: true } } } },
        _count: { select: { progress: true } },
      },
    });
    if (!lesson) throw lessonNotFound();

    const assetIds = lesson.attachments.map((file) => file.assetId);
    const storageKeys = lesson.attachments.map((file) => file.asset.storageKey);
    const studentsAffected = lesson._count.progress;

    /*
     * The video goes too, whatever state it is in.
     *
     * A lesson being deleted mid-upload or mid-encode is not a rare case —
     * it is what happens when the owner films the wrong thing and starts
     * again — and leaving the rows behind would strand an asset nothing
     * points at and an ffmpeg process working on a lesson that is gone.
     * Deleting the job row is what stops the worker: its next heartbeat
     * fails and it aborts the encode.
     */
    const videoKeys = await purgeLessonVideo(tx, lesson.id);

    // Attachments and progress cascade from the lesson. The assets do not —
    // LessonAttachment.asset is Restrict, which is what stops bytes still in
    // use being deleted by accident — so they are removed explicitly, after
    // the rows that pointed at them have gone.
    await tx.lesson.delete({ where: { id: lesson.id } });
    if (assetIds.length > 0) await tx.asset.deleteMany({ where: { id: { in: assetIds } } });

    await tx.lesson.updateMany({
      where: { moduleId: lesson.moduleId, position: { gt: lesson.position } },
      data: { position: { decrement: 1 } },
    });

    return { storageKeys, videoKeys, studentsAffected };
  });

  await writeAuditLog({
    action: "course.lesson_deleted",
    actorId: context.actorId,
    targetType: "Lesson",
    targetId: lessonId,
    meta: {
      files: result.storageKeys.length,
      videoFiles: result.videoKeys.length,
      studentsAffected: result.studentsAffected,
    },
    origin: context.origin,
  });

  return { course: await getCourse(), ...result };
}

/* -- the order ------------------------------------------------------------- */

/**
 * Writes the whole order.
 *
 * The request carries every module id with its lesson ids, in the order they
 * should end up. Under the lock, that shape is compared against what actually
 * exists — not "does each id exist", but "are these exactly the ids there
 * are, each once". Anything else and nothing is written.
 *
 * That is what makes this safe against the cases that break a patch-shaped
 * endpoint. A lesson added in another tab means the incoming list is short:
 * caught. A module deleted means it is long: caught. A drag that fired twice
 * means an id appears twice: caught. An id from another course: caught. In
 * every case the page is told to fetch the list again, because its picture of
 * the course is out of date and writing from an out-of-date picture is how
 * somebody's lesson silently moves.
 */
export async function reorder(
  input: { modules: { id: string; lessonIds: string[] }[] },
  context: CourseActionContext,
): Promise<CourseOverview> {
  await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    const existing = await tx.module.findMany({
      where: { courseId },
      select: { id: true, lessons: { select: { id: true } } },
    });

    const existingModules = new Set(existing.map((module) => module.id));
    const existingLessons = new Set(existing.flatMap((m) => m.lessons.map((l) => l.id)));

    const sentModules = input.modules.map((module) => module.id);
    const sentLessons = input.modules.flatMap((module) => module.lessonIds);

    if (!sameSet(sentModules, existingModules)) throw courseChanged();
    if (!sameSet(sentLessons, existingLessons)) throw courseChanged();

    // Positions from 0, in the order sent. Every row is written, including
    // the ones that did not move: working out which changed would cost a
    // comparison for every row to save writes on a list of a few hundred.
    for (const [index, module] of input.modules.entries()) {
      await tx.module.update({ where: { id: module.id }, data: { position: index } });

      for (const [place, lessonId] of module.lessonIds.entries()) {
        await tx.lesson.update({
          where: { id: lessonId },
          data: { position: place, moduleId: module.id },
        });
      }
    }
  });

  await writeAuditLog({
    action: "course.reordered",
    actorId: context.actorId,
    targetType: "Course",
    meta: { modules: input.modules.length },
    origin: context.origin,
  });

  return getCourse();
}

/**
 * Are these ids exactly that set, each exactly once?
 *
 * Length first, which catches both "one short" and "one extra"; then
 * membership, which catches foreign ids; and the two together catch
 * repetition, because a repeated id makes the array longer than the set it
 * came from without introducing a new member.
 */
function sameSet(sent: string[], existing: Set<string>): boolean {
  if (sent.length !== existing.size) return false;
  const seen = new Set<string>();
  for (const id of sent) {
    if (!existing.has(id)) return false;
    if (seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/* -- files ----------------------------------------------------------------- */

export type AttachedFile = {
  lesson: LessonDetail;
  attachmentId: string;
};

/**
 * Records a file that has already been written to storage.
 *
 * The bytes land first — see the controller, which streams them — and this
 * writes the two rows that make them a lesson file. If this throws, the
 * caller deletes what it wrote, so a failure here leaves no orphan.
 */
export async function attachFile(
  lessonId: string,
  file: { storageKey: string; originalName: string; mimeType: string; sizeBytes: number },
  context: CourseActionContext,
): Promise<AttachedFile> {
  const attachmentId = await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    const lesson = await tx.lesson.findFirst({
      where: { id: lessonId, module: { courseId } },
      select: { id: true, _count: { select: { attachments: true } } },
    });
    if (!lesson) throw lessonNotFound();

    // Counted under the lock, so twenty-one simultaneous uploads cannot all
    // read twenty and all be allowed.
    if (lesson._count.attachments >= MAX_FILES_PER_LESSON) throw tooManyFiles();

    const last = await tx.lessonAttachment.findFirst({
      where: { lessonId: lesson.id },
      orderBy: { position: "desc" },
      select: { position: true },
    });

    const asset = await tx.asset.create({
      data: {
        kind: AssetKind.FILE,
        storageKey: file.storageKey,
        originalName: file.originalName,
        mimeType: file.mimeType,
        sizeBytes: BigInt(file.sizeBytes),
        // A lesson file needs no processing: the bytes that arrived are the
        // bytes that will be served.
        status: AssetStatus.READY,
        uploadedById: context.actorId,
      },
      select: { id: true },
    });

    const created = await tx.lessonAttachment.create({
      data: {
        lessonId: lesson.id,
        assetId: asset.id,
        title: file.originalName,
        position: (last?.position ?? -1) + 1,
      },
      select: { id: true },
    });

    return created.id;
  });

  await writeAuditLog({
    action: "course.file_added",
    actorId: context.actorId,
    targetType: "LessonAttachment",
    targetId: attachmentId,
    meta: { lessonId, name: file.originalName, sizeBytes: file.sizeBytes },
    origin: context.origin,
  });

  return { lesson: await getLesson(lessonId), attachmentId };
}

export function tooManyFiles(): AppError {
  return new AppError(
    409,
    "TOO_MANY_FILES",
    `A lesson can have at most ${String(MAX_FILES_PER_LESSON)} files.`,
  );
}

export async function renameFile(
  lessonId: string,
  attachmentId: string,
  input: { title: string },
  context: CourseActionContext,
): Promise<LessonDetail> {
  const course = await theCourse();

  const changed = await prisma.lessonAttachment.updateMany({
    where: { id: attachmentId, lessonId, lesson: { module: { courseId: course.id } } },
    data: { title: input.title },
  });
  if (changed.count === 0) throw attachmentNotFound();

  await writeAuditLog({
    action: "course.file_renamed",
    actorId: context.actorId,
    targetType: "LessonAttachment",
    targetId: attachmentId,
    meta: { lessonId, title: input.title },
    origin: context.origin,
  });

  return getLesson(lessonId);
}

/**
 * Removes a file: the row inside the transaction, the bytes after it commits.
 *
 * That order, and not the other one. Deleting the bytes first and then
 * failing to delete the row leaves a lesson listing a file that cannot be
 * downloaded — a broken link the owner can see and cannot fix. This way round
 * the worst case is bytes on disk that nothing points at, which costs disk
 * space and nothing else, and which the log records.
 */
export async function removeFile(
  lessonId: string,
  attachmentId: string,
  context: CourseActionContext,
): Promise<{ lesson: LessonDetail; storageKey: string }> {
  const storageKey = await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    const attachment = await tx.lessonAttachment.findFirst({
      where: { id: attachmentId, lessonId, lesson: { module: { courseId } } },
      select: { id: true, assetId: true, position: true, asset: { select: { storageKey: true } } },
    });
    if (!attachment) throw attachmentNotFound();

    await tx.lessonAttachment.delete({ where: { id: attachment.id } });
    await tx.asset.delete({ where: { id: attachment.assetId } });

    await tx.lessonAttachment.updateMany({
      where: { lessonId, position: { gt: attachment.position } },
      data: { position: { decrement: 1 } },
    });

    return attachment.asset.storageKey;
  });

  await writeAuditLog({
    action: "course.file_removed",
    actorId: context.actorId,
    targetType: "LessonAttachment",
    targetId: attachmentId,
    meta: { lessonId },
    origin: context.origin,
  });

  return { lesson: await getLesson(lessonId), storageKey };
}

/** What the download endpoint needs, and nothing else. */
export async function fileForDownload(
  lessonId: string,
  attachmentId: string,
): Promise<{ storageKey: string; originalName: string; mimeType: string; sizeBytes: number }> {
  const course = await theCourse();

  const attachment = await prisma.lessonAttachment.findFirst({
    where: { id: attachmentId, lessonId, lesson: { module: { courseId: course.id } } },
    select: { asset: { select: { storageKey: true, originalName: true, mimeType: true, sizeBytes: true } } },
  });
  if (!attachment) throw attachmentNotFound();

  return {
    storageKey: attachment.asset.storageKey,
    originalName: attachment.asset.originalName,
    mimeType: attachment.asset.mimeType,
    sizeBytes: Number(attachment.asset.sizeBytes),
  };
}

/** Checked before a byte is read, so a refusal costs nothing. */
export async function lessonAcceptingFiles(lessonId: string): Promise<void> {
  const course = await theCourse();

  const lesson = await prisma.lesson.findFirst({
    where: { id: lessonId, module: { courseId: course.id } },
    select: { _count: { select: { attachments: true } } },
  });
  if (!lesson) throw lessonNotFound();
  if (lesson._count.attachments >= MAX_FILES_PER_LESSON) throw tooManyFiles();
}

