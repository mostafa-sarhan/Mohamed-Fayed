import type { PageKey } from "../routes/paths";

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
 * The footer's legal column, in the order the design draws it.
 *
 * `page: null` means the page does not exist yet and the link is left out;
 * with all three null the column is not drawn at all. All three exist now,
 * so all three appear. A page key rather than a path, because every address
 * on this site carries a language and the footer builds one for whichever
 * language is being read — a literal "/privacy" would be right in neither.
 */
export const LEGAL_LINKS: {
  key: "privacy" | "terms" | "refund";
  page: PageKey | null;
}[] = [
  { key: "privacy", page: "privacy" },
  { key: "terms", page: "terms" },
  { key: "refund", page: "refund" },
];
