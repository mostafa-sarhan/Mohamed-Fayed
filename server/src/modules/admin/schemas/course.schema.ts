import { z } from "zod";

/**
 * What the course routes accept.
 *
 * Strict objects everywhere, as on the student routes: an unknown key is a
 * mistake worth hearing about, not something to ignore quietly.
 */

/**
 * Text Postgres can actually hold.
 *
 * A `text` column cannot store `\u0000`, and sending one raises a driver
 * error that arrives as a 500 — a server fault for what is plainly a bad
 * request. Checked here, once, with every string below built on it.
 */
const storableText = z
  .string()
  .refine((value) => !value.includes("\u0000"), "That text contains a character we cannot store.");

export const TITLE_MAX = 120;
export const DESCRIPTION_MAX = 2000;

const title = storableText
  .trim()
  .min(1, "Give it a title.")
  .max(TITLE_MAX, `Use at most ${String(TITLE_MAX)} characters.`);

/**
 * Empty means "there isn't one", not "a description of nothing".
 *
 * The textarea sends "" when the owner clears it, and storing that would
 * leave a lesson whose description is present and blank — which reads
 * differently everywhere it is shown. Null is the honest answer.
 */
const description = storableText
  .trim()
  .max(DESCRIPTION_MAX, `Use at most ${String(DESCRIPTION_MAX)} characters.`)
  .transform((value) => (value.length === 0 ? null : value))
  .nullable();

const id = storableText.trim().min(1).max(64);

/* -- ids in the path ------------------------------------------------------- */

export const moduleIdSchema = z.strictObject({ moduleId: id });
export const lessonIdSchema = z.strictObject({ lessonId: id });
export const attachmentIdSchema = z.strictObject({ lessonId: id, attachmentId: id });

/* -- modules --------------------------------------------------------------- */

export const createModuleSchema = z.strictObject({ title });

/**
 * Editing a module: its name, the sentence under it, or both.
 *
 * Both optional and at least one required, the same shape as a lesson's
 * edit, so the name can be changed without the form having to resend a
 * description it never loaded — and the description without the form
 * claiming anything about the name.
 */
export const updateModuleSchema = z
  .strictObject({ title: title.optional(), description: description.optional() })
  .refine((value) => Object.keys(value).length > 0, "Nothing to change.");

/* -- lessons --------------------------------------------------------------- */

/**
 * A new lesson is a title and nothing else.
 *
 * Everything else about it — where it sits, what it says, whether anyone can
 * see it — is decided on its own page, where there is room to decide it.
 * Asking for all of that in a one-line form is how an owner ends up
 * abandoning the form.
 */
export const createLessonSchema = z.strictObject({ moduleId: id, title });

/**
 * Editing a lesson sends only what changed.
 *
 * Every field optional, so a switch can be flipped without the page having to
 * send a description it never loaded, and a description can be saved without
 * claiming anything about the switches. `moduleId` is here because moving a
 * lesson is an edit like any other — the page has a Module select.
 */
export const updateLessonSchema = z
  .strictObject({
    title: title.optional(),
    description: description.optional(),
    isPreview: z.boolean().optional(),
    isPublished: z.boolean().optional(),
    moduleId: id.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Nothing to change.");

/* -- the course ------------------------------------------------------------ */

/**
 * The course itself: whether it is on the shelf, and its Arabic name.
 *
 * Both optional, and the service applies whichever arrived. `isPublished`
 * used to be the only field and was required; leaving it required would mean
 * the dashboard had to re-send the publish state in order to save a name,
 * which is how a form ends up publishing a course by accident.
 *
 * The Arabic name is what the card provider puts in front of a student
 * buying in Arabic. Empty is stored as null, not as an empty string: "the
 * owner has not written one" and "the owner wrote nothing" are the same
 * fact, and one of them makes the fallback read oddly.
 */
export const updateCourseSchema = z
  .strictObject({
    isPublished: z.boolean().optional(),
    titleAr: z
      .string()
      .trim()
      .max(200, "That name is too long.")
      .nullish()
      .transform((value) => (value === undefined ? undefined : value === "" ? null : value)),
  })
  .refine((body) => body.isPublished !== undefined || body.titleAr !== undefined, {
    message: "Nothing to change.",
  });

/* -- the order ------------------------------------------------------------- */

/**
 * The whole order, every time.
 *
 * Not "move lesson X to position 3": that is a patch against a list the
 * sender last saw, and two of them racing produce an order neither asked
 * for. The whole shape is sent, the server checks it against what exists,
 * and either writes all of it or none of it. A sender whose list is out of
 * date is told so rather than having its stale idea written over the truth.
 */
export const reorderSchema = z.strictObject({
  modules: z
    .array(
      z.strictObject({
        id,
        lessonIds: z.array(id).max(1000),
      }),
    )
    .max(200),
});

/* -- files ----------------------------------------------------------------- */

export const renameAttachmentSchema = z.strictObject({ title });

export type ModuleIdParams = z.infer<typeof moduleIdSchema>;
export type LessonIdParams = z.infer<typeof lessonIdSchema>;
export type AttachmentIdParams = z.infer<typeof attachmentIdSchema>;
export type CreateModuleInput = z.infer<typeof createModuleSchema>;
export type UpdateModuleInput = z.infer<typeof updateModuleSchema>;
export type CreateLessonInput = z.infer<typeof createLessonSchema>;
export type UpdateLessonInput = z.infer<typeof updateLessonSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;
export type ReorderInput = z.infer<typeof reorderSchema>;
export type RenameAttachmentInput = z.infer<typeof renameAttachmentSchema>;
