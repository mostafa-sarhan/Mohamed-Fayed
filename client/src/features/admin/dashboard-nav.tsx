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

/**
 * Every section of the dashboard, once.
 *
 * Four things read this list and nothing else: the sidebar, the phone drawer,
 * the title in the top bar, and the browser tab. That is the point of it —
 * adding a section is one entry here and one `<Route>` in `AdminApp`, and
 * there is no second list to forget. A label changed here changes in all four
 * places at once, which is the only way four places stay in step.
 *
 * Most of the pages behind these entries are placeholders today: each says
 * what it will hold and nothing more. They are real routes all the same —
 * they have an address, they survive a reload, they can be bookmarked — so
 * the navigation is honest about where it goes even before the pages fill in.
 */

export type NavSection = "main" | "site";

export type NavEntry = {
  /**
   * The full path. Spelled out rather than built from a fragment, because
   * this is what `NavLink` wants and what the route table must agree with,
   * and a path you can grep for is worth more than one assembled at runtime.
   */
  to: string;
  /** In the sidebar and the drawer. */
  label: string;
  /** In the top bar and the browser tab, when they differ from the label. */
  title: string;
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

/** The heading above the second group, as the design has it. */
export const SECTION_LABELS: Record<NavSection, string | null> = {
  main: null,
  site: "Site",
};

export const DASHBOARD_NAV: NavEntry[] = [
  {
    to: "/admin",
    label: "Overview",
    title: "Overview",
    section: "main",
    icon: <OverviewIcon />,
    exact: true,
  },
  { to: "/admin/students", label: "Students", title: "Students", section: "main", icon: <StudentsIcon /> },
  { to: "/admin/payments", label: "Payments", title: "Payments", section: "main", icon: <PaymentsIcon /> },
  { to: "/admin/course", label: "Course", title: "Course", section: "main", icon: <CourseIcon /> },
  { to: "/admin/coupons", label: "Coupons", title: "Coupons", section: "main", icon: <CouponsIcon /> },
  { to: "/admin/home-page", label: "Home page", title: "Home page", section: "main", icon: <HomePageIcon /> },
  { to: "/admin/settings", label: "Settings", title: "Settings", section: "site", icon: <SettingsIcon /> },
  { to: "/admin/account", label: "Account", title: "Account", section: "site", icon: <PersonIcon /> },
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
const CHILD_TITLES: { prefix: string; title: string }[] = [
  { prefix: "/admin/students/", title: "Student" },
  { prefix: "/admin/course/lessons/", title: "Edit lesson" },
];

/**
 * What the top bar and the browser tab should say for a path.
 *
 * Longest match first, so `/admin/students/123` is answered by Students and
 * not by Overview at `/admin`, which is a prefix of everything.
 */
export function titleForPath(pathname: string): string {
  const child = CHILD_TITLES.find((entry) => pathname.startsWith(entry.prefix));
  if (child) return child.title;

  const matches = DASHBOARD_NAV.filter((entry) =>
    entry.exact ? pathname === entry.to : pathname === entry.to || pathname.startsWith(`${entry.to}/`),
  );

  return matches.sort((a, b) => b.to.length - a.to.length)[0]?.title ?? "";
}
