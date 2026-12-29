/**
 * What the site routes accept.
 *
 * Every piece of text arrives as a pair, because every piece of text on this
 * site exists in two languages and a shape that let one travel without the
 * other would make "both languages complete" a thing the service has to
 * reconstruct rather than simply check.
 */

import { z } from "zod";
import { BUILT_IN_FILM_KEYS, BUILT_IN_LOGO_KEYS } from "../services/built-in.js";

/**
 * A row's name in the database. Nearly all are letters and digits, but the
 * questions that a migration wrote are UUIDs, so a hyphen is one too: without
 * it, a page holding those questions could never be saved.
 */
const ID = z.string().regex(/^[a-z0-9-]+$/iu).max(64);

/** A file the site ships with. Its name goes into an address, so it is looked up, never trusted. */
const startingFile = (known: ReadonlySet<string>) =>
  z
    .string()
    .max(20)
    .refine((key) => known.has(key), { message: "The site has no such file." })
    .nullable()
    .default(null);

/** One line, in both languages. Trimmed, because trailing spaces are noise. */
const pair = (max: number) =>
  z.object({
    en: z.string().trim().max(max),
    ar: z.string().trim().max(max),
  });

const LINE = pair(300);
const PARAGRAPH = pair(4000);

/** One of the two "who it is for" panels. */
const AUDIENCE = z.object({ heading: LINE, body: PARAGRAPH }).strict();

/**
 * One of the two figures beside the mentor.
 *
 * The figure is a whole number and is capped: it is counted up to on the
 * page one frame at a time, so a nine-digit one would animate for minutes.
 * Null is allowed and means "no figure here", which is how one of the two
 * is removed without a separate switch.
 */
const NUMBER = z
  .object({
    value: z.number().int().min(0).max(1_000_000).nullable(),
    suffix: z.string().trim().max(8),
    label: LINE,
  })
  .strict();

/**
 * A row is either one that exists or one that is new, never neither.
 *
 * An existing row carries its `id`; a new one carries the `assetId` of the
 * file just uploaded for it. A row with neither could not be written, and a
 * row with both would leave the service choosing between two meanings — so
 * both are refused here rather than being resolved by precedence further
 * in, where the rule would be invisible.
 *
 * A third kind names a file the site ships with, by its key. It is how the
 * films already on the page become rows the first time it is saved.
 */
function mustIdentifyItself(
  rows: { id: string | null; assetId: string | null; builtIn: string | null }[],
  ctx: z.RefinementCtx,
): void {
  for (const [index, row] of rows.entries()) {
    const hasId = row.id !== null;
    const said = [row.id, row.assetId, row.builtIn].filter((value) => value !== null).length;
    if (said !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [index],
        message: hasId
          ? "A row that already exists cannot also bring a new file."
          : "A new row needs the file it is of.",
      });
    }
  }
}

export const saveSiteSchema = z
  .object({
    home: z
      .object({
        heroKicker: LINE,
        heroTitle: LINE,
        heroSubtitle: PARAGRAPH,
        heroCtaLabel: pair(80),
        mentorName: pair(120),
        mentorRole: LINE,
        mentorBio: PARAGRAPH,
        footerDescription: PARAGRAPH,
        galleryLead: PARAGRAPH,
        audiences: z.tuple([AUDIENCE, AUDIENCE]),
        numbers: z.tuple([NUMBER, NUMBER]),
        trailerAssetId: ID.nullable(),
        trailerPosterAssetId: ID.nullable(),
        mentorPhotoAssetId: ID.nullable(),
        films: z
          .array(
            z.object({
              id: ID.nullable(),
              assetId: ID.nullable(),
              builtIn: startingFile(BUILT_IN_FILM_KEYS),
              caption: LINE,
              isVisible: z.boolean(),
              isInScene: z.boolean(),
            }),
          )
          .max(60)
          .superRefine(mustIdentifyItself),
        logos: z
          .array(
            z.object({
              id: ID.nullable(),
              assetId: ID.nullable(),
              builtIn: startingFile(BUILT_IN_LOGO_KEYS),
              name: pair(120),
              isVisible: z.boolean(),
            }),
          )
          .max(60)
          .superRefine(mustIdentifyItself),
        questions: z
          .array(
            z.object({
              id: ID.nullable(),
              question: LINE,
              answer: PARAGRAPH,
              isVisible: z.boolean(),
            }),
          )
          .max(60),
      })
      .strict(),
    savedAt: z.string().datetime().nullable(),
  })
  .strict();

/**
 * A WhatsApp number in international form.
 *
 * A plus and then digits, with spaces allowed while typing and stripped
 * before it is stored. International form rather than a local one because
 * the number is handed to `wa.me`, which has never understood an Egyptian
 * 01… and silently opens a chat with nobody.
 */
export const WHATSAPP = z
  .string()
  .trim()
  .transform((value) => value.replaceAll(/[\s()-]/gu, ""))
  .pipe(
    z
      .string()
      .regex(/^\+[1-9]\d{6,14}$/u, "A number in international form, like +20 10 1234 5678."),
  );

/**
 * A social address.
 *
 * `https` only, and not as fussiness: an `http` link in a footer is a link
 * that a network in a café can rewrite, and these point at the owner's own
 * accounts. `javascript:` and `data:` are refused by the same rule without
 * having to be named.
 */
export const HTTPS_URL = z
  .string()
  .trim()
  .url("That is not a web address.")
  .refine((value) => value.toLowerCase().startsWith("https://"), {
    message: "A social link has to start with https://.",
  })
  .refine((value) => value.length <= 500, { message: "That address is too long." })
  .refine(namesAnAccount, {
    message: "That address is the site's own home page, not an account on it.",
  });

/**
 * Whether a social address points at somebody rather than at a platform.
 *
 * `https://youtube.com` is a perfectly good web address and a useless social
 * link: it draws a YouTube icon in the footer that sends a visitor to
 * YouTube's own front page. Four of the six saved on the live site were
 * exactly that, so this is not a hypothetical.
 *
 * The test is deliberately the weakest one that catches it — there has to be
 * something after the host. Writing a pattern per platform would mean
 * guessing every shape each of them has ever used (`/@name`, `/c/name`,
 * `/channel/UC…`, `/in/name`, `/company/name`, `/profile.php?id=…`) and
 * refusing the owner's real account the day one of them changes. A bare host
 * is the failure that was actually happening, and it is unambiguous.
 */
export function namesAnAccount(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    // Not a URL at all; the rule above says so, and saying it twice would
    // show the owner two complaints about one mistake.
    return true;
  }
  const path = parsed.pathname.split("/").filter((part) => part !== "");
  return path.length > 0;
}

export const PLATFORMS = [
  "INSTAGRAM",
  "TIKTOK",
  "YOUTUBE",
  "FACEBOOK",
  "X",
  "LINKEDIN",
] as const;

export const saveSettingsSchema = z
  .object({
    whatsappNumber: WHATSAPP.nullish().transform((v) => v ?? null),
    supportEmail: z
      .string()
      .trim()
      .email("That is not an email address.")
      .max(254)
      .nullish()
      .transform((v) => v ?? null),
    instapayHandle: z
      .string()
      .trim()
      .max(120)
      .nullish()
      .transform((v) => v ?? null),
    replyTime: z.enum(["FEW_HOURS", "WITHIN_24_HOURS"]).nullish().transform((v) => v ?? null),
    isRegistrationOpen: z.boolean(),
    isCardPaymentOn: z.boolean(),
    isInstapayOn: z.boolean(),
    // Free text, and optional on both sides. An Egyptian address is not a
    // street-and-postcode shape, so asking for parts would make the owner
    // fight the form to write where he actually is.
    address: pair(300),
    socials: z
      .array(z.object({ platform: z.enum(PLATFORMS), url: HTTPS_URL }))
      .max(PLATFORMS.length),
  })
  .strict();

export const assetIdParams = z.object({ assetId: ID });
