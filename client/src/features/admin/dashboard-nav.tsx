import type { ReactNode } from "react";
import {
  CouponsIcon,
  CourseIcon,
  HomePageIcon,
  OverviewIcon,
  PaymentsIcon,
  PersonIcon,
  SettingsIcon,
  StudentsIcon,
} from "../../components/admin/nav-icons";
import type { AdminDictionary } from "../../i18n/types";

/**
 * Every section of the dashboard, once.
 *
 * Four things read this list and nothing else: the sidebar, the phone drawer,
 * the title in the top bar, and the browser tab. That is the point of it —
 * adding a section is one entry here and one `<Route>` in `AdminApp`, and
 * there is no second list to forget. A label changed here changes in all four
 * places at once, which is the only way four places stay in step.
 *
 * What the entries do *not* hold is their own words. A section's name is in
 * both dictionaries under `admin.nav.sectionNames`, and an entry carries the
 * key rather than the English: the list is a module-level constant, so a
 * string in it would be fixed at import time and could never be Arabic.
 */

export type NavSection = "main" | "site";

/** The key into `admin.nav.sectionNames`, which both languages fill in. */
export type NavName = keyof AdminDictionary["admin"]["nav"]["sectionNames"];

export type NavEntry = {
  /**
   * The full path. Spelled out rather than built from a fragment, because
   * this is what `NavLink` wants and what the route table must agree with,
   * and a path you can grep for is worth more than one assembled at runtime.
   *
   * No language in it, now or ever: see `AdminDocument`.
   */
  to: string;
  /** Its name, in the sidebar, the drawer, the top bar and the tab. */
  name: NavName;
  section: NavSection;
  icon: ReactNode;
  /**
   * Whether the entry lights up only on an exact match.
   *
   * Only Overview sets this. It sits at `/admin`, the parent of every other
   * path here, so without it every page in the dashboard would light Overview
   * up as well as itself. Every other entry wants the opposite: `/admin/
   * students/123` is still Students, and a child page that un-highlighted its
   * own section would leave the owner with no idea where they are.
   */
  exact?: boolean;
};

export const DASHBOARD_NAV: NavEntry[] = [
  { to: "/admin", name: "overview", section: "main", icon: <OverviewIcon />, exact: true },
  { to: "/admin/students", name: "students", section: "main", icon: <StudentsIcon /> },
  { to: "/admin/payments", name: "payments", section: "main", icon: <PaymentsIcon /> },
  { to: "/admin/course", name: "course", section: "main", icon: <CourseIcon /> },
  { to: "/admin/coupons", name: "coupons", section: "main", icon: <CouponsIcon /> },
  { to: "/admin/home-page", name: "homePage", section: "main", icon: <HomePageIcon /> },
  { to: "/admin/settings", name: "settings", section: "site", icon: <SettingsIcon /> },
  { to: "/admin/account", name: "account", section: "site", icon: <PersonIcon /> },
];

/** Where /admin itself lands, and where an unknown /admin path goes. */
export const DASHBOARD_HOME = "/admin";

/**
 * The titles of pages that are not in the sidebar.
 *
 * A student's page and a lesson's page are reached from a list, never from
 * the menu, so they have no entry — but the top bar and the tab still need
 * something to say.
 */
const CHILD_TITLES: { prefix: string; name: keyof AdminDictionary["admin"]["nav"]["childTitles"] }[] = [
  { prefix: "/admin/students/", name: "student" },
  { prefix: "/admin/course/lessons/", name: "lesson" },
];

/**
 * What the top bar and the browser tab should say for a path.
 *
 * Longest match first, so `/admin/students/123` is answered by Students and
 * not by Overview at `/admin`, which is a prefix of everything.
 */
export function titleForPath(pathname: string, t: AdminDictionary): string {
  const child = CHILD_TITLES.find((entry) => pathname.startsWith(entry.prefix));
  if (child) return t.admin.nav.childTitles[child.name];

  const matches = DASHBOARD_NAV.filter((entry) =>
    entry.exact ? pathname === entry.to : pathname === entry.to || pathname.startsWith(`${entry.to}/`),
  );

  const best = matches.sort((a, b) => b.to.length - a.to.length)[0];
  return best === undefined ? "" : t.admin.nav.sectionNames[best.name];
}
