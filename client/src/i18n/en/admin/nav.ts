import { counterFor } from "../../plural";

const n = counterFor("en");

/** The sidebar, the phone drawer, the top bar and the browser tab. */
export const nav = {
  /** The badge beside the brand in the sidebar. */
  badge: "Admin",

  /** Who is signed in, under the links. */
  role: "Owner",
  signOut: "Sign out",

  /** Read out for the list of sections itself. */
  navLabel: "Dashboard",
  /** The drawer, which is a dialog. */
  menuLabel: "Dashboard menu",
  openMenu: "Open menu",
  closeMenu: "Close menu",

  /**
   * The link out of the dashboard, in the top bar.
   *
   * The arrow is part of the string rather than a separate element, because
   * it is the one glyph here that has to point the other way in Arabic and
   * a character does that without a rule or a wrapper.
   */
  viewSite: "View site \u2197",

  find: {
    /** The button that opens Students with its search focused. */
    label: "Find a student…",
  },

  /** The heading above the second group of links. The first has none. */
  sections: {
    site: "Site",
  },

  /** One name per section, in the sidebar, the drawer and the tab. */
  sectionNames: {
    overview: "Overview",
    students: "Students",
    payments: "Payments",
    course: "Course",
    coupons: "Coupons",
    homePage: "Home page",
    settings: "Settings",
    account: "Account",
  },

  /**
   * Pages reached from a list rather than from the menu. They have no entry
   * in the sidebar, but the top bar and the tab still need something to say.
   */
  childTitles: {
    student: "Student",
    lesson: "Edit lesson",
  },

  /** Said once, wherever the owner lands, after signing in with a code. */
  recoveryNotice: {
    /** "You signed in with a recovery code. 7 codes are left." */
    text: (codes: number) =>
      `You signed in with a recovery code. ${n(codes, {
        one: "{n} code is",
        other: "{n} codes are",
      })} left.`,
    makeNew: "Make new codes",
  },
};
