/**
 * What the site routes accept.
 *
 * Every piece of text arrives as a pair, because every piece of text on this
 * site exists in two languages and a shape that let one travel without the
 * other would make "both languages complete" a thing the service has to
 * reconstruct rather than simply check.
 */

import { z } from "zod";

const ID = z.string().regex(/^[a-z0-9]+$/iu).max(64);

/** One line, in both languages. Trimmed, because trailing spaces are noise. */
const pair = (max: number) =>
  z.object({
    en: z.string().trim().max(max),
    ar: z.string().trim().max(max),
  });

const LINE = pair(300);
const PARAGRAPH = pair(4000);

export const saveSiteSchema = z
  .object({
    home: z
      .object({
        heroKicker: LINE,
        heroTitle: LINE,
        heroSubtitle: LINE,
        heroCtaLabel: pair(80),
        mentorName: pair(120),
        mentorRole: LINE,
        mentorBio: PARAGRAPH,
        footerDescription: PARAGRAPH,
        trailerAssetId: ID.nullable(),
        trailerPosterAssetId: ID.nullable(),
        mentorPhotoAssetId: ID.nullable(),
        films: z
          .array(
            z.object({
              id: ID,
              caption: LINE,
              isVisible: z.boolean(),
              isInScene: z.boolean(),
            }),
          )
          .max(60),
        logos: z
          .array(z.object({ id: ID, name: pair(120), isVisible: z.boolean() }))
          .max(60),
        questions: z
          .array(
            z.object({
              id: ID,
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
  .refine((value) => value.length <= 500, { message: "That address is too long." });

export const PLATFORMS = [
  "INSTAGRAM",
  "TIKTOK",
  "YOUTUBE",
  "WHATSAPP",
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
    socials: z
      .array(z.object({ platform: z.enum(PLATFORMS), url: HTTPS_URL }))
      .max(PLATFORMS.length),
  })
  .strict();

export const assetIdParams = z.object({ assetId: ID });
