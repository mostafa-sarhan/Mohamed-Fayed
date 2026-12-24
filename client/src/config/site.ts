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

/*
 * The footer's contact row used to be here: four names with `href: null`
 * beside them, to be filled in one day.
 *
 * They are gone, and the absence is the point, as it is with the price a few
 * lines above. Every way of reaching him — WhatsApp, the email address,
 * Instagram, TikTok, YouTube, Facebook — is written in the dashboard
 * Settings and read from `GET /api/site`, through
 * `features/home/use-site-settings`, which also holds the order the row is
 * drawn in. A list of addresses here could only ever disagree with the one
 * he can actually edit; worse, it looked like somewhere an address might
 * legitimately be put. The lesson page was reading its WhatsApp number from
 * this list and so never had one.
 */

/**
 * The footer's legal column. Same rule as the socials: these three pages do
 * not exist yet, so the column is not drawn. Give one a path and it appears.
 */
export const LEGAL_LINKS: { key: "privacy" | "terms" | "refund"; href: string | null }[] = [
  { key: "privacy", href: null },
  { key: "terms", href: null },
  { key: "refund", href: null },
];
