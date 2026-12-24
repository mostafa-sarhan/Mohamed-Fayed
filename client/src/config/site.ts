/*
 * The price used to be three constants here.
 *
 * It is not any more: the owner sets it in the dashboard and the site reads
 * it from `GET /api/offer`, through `features/offer/OfferProvider`. The note
 * is left because the absence is the point — if a price ever reappears in
 * this file, the site and the till have started disagreeing.
 */

/** How many modules the curriculum menu lists. Read from the menu itself. */
export const CURRICULUM_MODULE_COUNT = 8;

export type SocialName = "instagram" | "tiktok" | "youtube" | "whatsapp";

/**
 * The footer's social row, in the order the design draws it.
 *
 * `href: null` means the account has no address yet, and an icon without a
 * real address is left out rather than drawn as a link to nowhere. Fill one
 * in and it appears; the list is ready, the markup does not change.
 */
export const SOCIALS: { name: SocialName; href: string | null }[] = [
  { name: "instagram", href: null },
  { name: "tiktok", href: null },
  { name: "youtube", href: null },
  { name: "whatsapp", href: null },
];

/**
 * The footer's legal column. Same rule as the socials: these three pages do
 * not exist yet, so the column is not drawn. Give one a path and it appears.
 */
export const LEGAL_LINKS: { key: "privacy" | "terms" | "refund"; href: string | null }[] = [
  { key: "privacy", href: null },
  { key: "terms", href: null },
  { key: "refund", href: null },
];
