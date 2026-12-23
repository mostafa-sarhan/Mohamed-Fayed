import { z } from "zod";

/**
 * What the student routes accept.
 *
 * Strict objects everywhere: an unknown key is a mistake worth hearing about,
 * not something to ignore. A typo in a filter name should say so rather than
 * quietly return the wrong list.
 */

/**
 * Text Postgres can actually hold.
 *
 * A `text` column cannot store `\u0000`, and sending one raises a driver
 * error that arrives as a 500 — a server fault for what is plainly a bad
 * request. It is checked here, once, and every string below is built on it,
 * so a NUL anywhere is the same 422 as any other field that will not do.
 *
 * Nothing legitimate is being refused: no name, reference, note, search or
 * id has a reason to carry one.
 */
const storableText = z
  .string()
  .refine((value) => !value.includes("\u0000"), "That text contains a character we cannot store.");

/* -- the list -------------------------------------------------------------- */

/**
 * The views along the top of the list.
 *
 * `flagged` is not one of the others: a flagged student is also enrolled, or
 * unpaid, or suspended. It is a question about devices laid over the access
 * question, which is why it can overlap and the first four cannot.
 */
export const STUDENT_FILTERS = ["all", "enrolled", "unpaid", "suspended", "flagged"] as const;
export type StudentFilter = (typeof STUDENT_FILTERS)[number];

/** How many rows one page holds. The CSV ignores it; nothing else does. */
export const PAGE_SIZE = 25;

const search = storableText
  .trim()
  .max(120, "That search is too long.")
  // Collapse runs of whitespace so "sara   ali" and "sara ali" are one query
  // rather than two cache entries that answer the same question.
  .transform((value) => value.replaceAll(/\s+/g, " "));

export const studentListQuerySchema = z.strictObject({
  filter: z.enum(STUDENT_FILTERS).default("all"),
  q: search.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

/** The export takes the same view, minus the page: it is all of it or none. */
export const studentExportQuerySchema = z.strictObject({
  filter: z.enum(STUDENT_FILTERS).default("all"),
  q: search.optional(),
});

export type StudentListQuery = z.infer<typeof studentListQuerySchema>;
export type StudentExportQuery = z.infer<typeof studentExportQuerySchema>;

/* -- one student ----------------------------------------------------------- */

const identifier = storableText.min(1).max(64);

export const studentIdSchema = z.strictObject({ id: identifier });

export const studentDeviceSchema = z.strictObject({
  id: identifier,
  sessionId: identifier,
});

export type StudentIdParams = z.infer<typeof studentIdSchema>;
export type StudentDeviceParams = z.infer<typeof studentDeviceSchema>;

/* -- granting access ------------------------------------------------------- */

/**
 * Money, as the owner types it.
 *
 * Whole piastres, as an integer, never pounds with a decimal point. The
 * client parses what the owner types and converts it there, by building the
 * integer as a string: `2500.50` in binary floating point is not 2500.50,
 * and `* 100` on it gives 250049.99999999997. This is the second line of
 * that defence — it refuses a fraction outright, for anything that reaches
 * the API another way.
 */
const piastres = z
  .number()
  .int("Amounts are in whole piastres.")
  .positive("Enter an amount above zero.")
  // One hundred million piastres is a million pounds: far past anything real,
  // and small enough to stay an exact integer everywhere.
  .max(100_000_000, "That amount is too large.");

/**
 * Tidies text that was almost certainly pasted.
 *
 * NFKC folds the look-alikes — full-width digits, compatibility forms — into
 * the ordinary characters they stand for. Then every invisible formatting
 * character goes: a reference copied out of WhatsApp arrives wrapped in
 * right-to-left marks the owner cannot see, and without this it is refused
 * with a message about characters that are not on their screen.
 */
export function cleanPasted(text: string): string {
  return text.normalize("NFKC").replaceAll(/\p{Cf}/gu, "").trim();
}

/**
 * The form two references are compared in.
 *
 * Digits folded to 0-9, letters upper-cased, and everything that is neither
 * dropped. "AB 12 CD", "ab-12-cd", "AB/12/CD" and the same reference typed
 * with an Arabic keyboard are one transfer, and the bank does not care which
 * of them was pasted.
 */
export function compareForm(text: string): string {
  return [...cleanPasted(text)]
    .map((character) => {
      const code = character.codePointAt(0) ?? 0;
      // Arabic-Indic ٠-٩ and the Persian ۰-۹ that sit beside them.
      if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
      if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
      return character;
    })
    .join("")
    .toUpperCase()
    .replaceAll(/[^\p{L}\p{N}]/gu, "");
}

/**
 * An InstaPay transfer reference, as printed in the app.
 *
 * Length and character set are loose on purpose — this is somebody else's
 * identifier format and it is not ours to be strict about. What matters is
 * that it is short, printable, and compared in a normalised form so the same
 * transfer cannot be entered twice however it was typed.
 *
 * The minimum applies to the compared form, not to what was typed: "----" is
 * four characters and no reference at all, and accepting it would store an
 * empty providerRef that the next empty reference would then collide with.
 */
const instapayReference = storableText
  .transform(cleanPasted)
  .pipe(
    z
      .string()
      .max(64, "That reference is too long.")
      .regex(/^[\p{L}\p{N}\s/._-]+$/u, "Use letters, numbers, spaces, dots or dashes."),
  )
  .refine((value) => compareForm(value).length >= 4, {
    message: "Enter the InstaPay reference number.",
  });

const note = storableText.trim().max(500, "Use at most 500 characters.");

export const grantAccessSchema = z.discriminatedUnion("method", [
  z.strictObject({
    method: z.literal("INSTAPAY"),
    amountCents: piastres,
    reference: instapayReference,
    note: note.optional(),
  }),
  z.strictObject({
    method: z.literal("FREE"),
    note: note.optional(),
  }),
]);

export type GrantAccessInput = z.infer<typeof grantAccessSchema>;

/* -- taking things away ---------------------------------------------------- */

/**
 * A reason, required.
 *
 * Every one of these is something the owner will be asked about later —
 * by the student, or by themselves in three months. An action that records
 * only that it happened is an action nobody can explain.
 */
const reason = storableText
  .trim()
  .min(1, "Say why.")
  .max(500, "Use at most 500 characters.");

export const revokeAccessSchema = z.strictObject({ reason });
export const suspendSchema = z.strictObject({ reason });

export type RevokeAccessInput = z.infer<typeof revokeAccessSchema>;
export type SuspendInput = z.infer<typeof suspendSchema>;
