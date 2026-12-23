/**
 * The few facts about the offer that the chrome states out loud.
 *
 * They are here, in one file, because they are the owner's to change and
 * because they are about to stop being constants: the next stage reads them
 * from the dashboard's settings, and when it does, this file is the only
 * thing that has to become a fetch. Nothing else in the client knows the
 * price.
 *
 * Amounts are plain numbers in Egyptian pounds. Formatting them — the
 * separators, the digits, where the currency sits — belongs to the language,
 * not here, so it happens in the dictionaries.
 */
export const OFFER = {
  /** What the course costs today. */
  price: 4000,
  /** What it will cost after the launch; shown struck through beside it. */
  oldPrice: 6000,
  /** How many places the launch price covers. */
  seats: 50,
};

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
