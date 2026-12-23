/**
 * Lessons: making them, editing them, taking them away.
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
import { type Prisma } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import { purgeLessonVideo } from "../video/index.js";
import { lessonNotFound, lockCourse, moduleNotFound, type CourseActionContext } from "./rules.js";
import { getCourse, getLesson, type CourseOverview, type LessonDetail } from "./reading.js";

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
