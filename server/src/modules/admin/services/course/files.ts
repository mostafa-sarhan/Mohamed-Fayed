/**
 * The files attached to a lesson.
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
import { AssetKind, AssetStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import { MAX_FILES_PER_LESSON } from "../../../../lib/storage/file-types.js";
import { AppError } from "../../../../utils/app-error.js";
import { lessonNotFound, lockCourse, theCourse, type CourseActionContext } from "./rules.js";
import { getLesson, type LessonDetail } from "./reading.js";

function attachmentNotFound(): AppError {
  return new AppError(404, "FILE_NOT_FOUND", "That file is not there.");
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
