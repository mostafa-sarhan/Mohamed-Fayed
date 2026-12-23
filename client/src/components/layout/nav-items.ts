import type { Dictionary } from "../../i18n/types";
import type { SectionId } from "../../routes/sections";

/**
 * The five links in the main navigation, in the order the design draws them.
 *
 * The desktop bar shows the first four — "Curriculum" opens the menu rather
 * than scrolling — and the phone sheet shows all five, which is what the
 * design files have and why the list is one list with a flag on it rather
 * than two lists to keep in step.
 */
export type NavItem = {
  section: SectionId;
  label: (t: Dictionary) => string;
  /** Opens the curriculum menu on desktop instead of scrolling. */
  hasMenu?: boolean;
  /** Not drawn in the desktop bar, which has room for four. */
  phoneOnly?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { section: "course", label: (t) => t.nav.links.curriculum, hasMenu: true },
  { section: "work", label: (t) => t.nav.links.gallery },
  { section: "mentor", label: (t) => t.nav.links.instructor },
  { section: "price", label: (t) => t.nav.links.pricing },
  { section: "faq", label: (t) => t.nav.links.faq, phoneOnly: true },
];
