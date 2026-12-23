/**
 * The home page's sections, which the navbar and footer link into.
 *
 * The page itself is the next stage; for now it renders these as empty
 * anchors so every link in the chrome lands somewhere real and the
 * active-section highlight has something to watch.
 */
export const SECTION_IDS = ["course", "work", "mentor", "price", "faq"] as const;

export type SectionId = (typeof SECTION_IDS)[number];

/** Where "Enrol now" goes, here and in the footer. */
export const ENROL_SECTION: SectionId = "price";
