import { isLang, LANGS, type Lang } from "../i18n/lang";
import { safeNextPath } from "../lib/safe-next";

/**
 * Every public and student page, once.
 *
 * This object is the only list of addresses in the client. Both languages'
 * routes are generated from it, the redirects for the old language-less
 * addresses are generated from it, and the link helper below takes its keys —
 * so a page cannot exist in English and be missing in Arabic, and adding one
 * is a single line here rather than four edits that have to agree.
 *
 * The segments stay English in both languages. "/ar/login" is a page in
 * Arabic, not a page named in Arabic: the address is for bookmarks, support
 * replies and the server's own emails, and keeping one spelling means a link
 * anyone pastes keeps working whichever language they were reading in.
 */
export const PAGES = {
  home: "",
  login: "login",
  register: "register",
  /**
   * The course's own page: what is in it, three lessons to watch for
   * nothing, and the price with the form to pay it.
   *
   * It is where every "Enrol now" and "Join the course" on the site leads,
   * and where somebody who has just made an account comes back to. It is
   * also what replaced the account page — see `RETIRED_PAGES` below.
   */
  course: "course",
  /**
   * Everything inside the course, written out: every module, and under each
   * of them every lesson with its number and its length.
   *
   * Its own address rather than a section of the course page, because it is
   * the page somebody sends to a friend who asked "what is actually in it?",
   * and because the course page's own module list is a sideways row built
   * for a glance. Public, and it reads the same outline the course page
   * does — a visitor sees padlocks, a student sees his ticks.
   */
  content: "content",
  devices: "devices",
  forgotPassword: "forgot-password",
  resetPassword: "reset-password",
  verifyEmail: "verify-email",
  /**
   * Where a new account waits while the confirmation email is on its way.
   *
   * Its own address rather than a state inside the sign-up page, because it
   * is somewhere a person can be sent, come back to and reload: they leave to
   * open their inbox, press the link in another tab, and this tab notices and
   * moves them on by itself. A page that only existed as state in the tab
   * they left would be gone by then.
   *
   * Not the same page as `verifyEmail`, which is what the link in the inbox
   * opens. This one is the waiting room; that one spends the token.
   */
  confirmEmail: "confirm-email",
  /**
   * The course itself, and one lesson of it.
   *
   * Two entries rather than one with a parameter, because this list is what
   * both languages' routes are generated from and a parameter inside a
   * segment would be generated into the address. `learnLesson` is the
   * prefix; the lesson id is appended by `lessonHref` in features/learn.
   */
  learn: "learn",
  /**
   * Where XPay sends a student back to, with the session id after it.
   *
   * Its own address and not a state on the course page, because it is a
   * place somebody *arrives* at from another site, reloads, and may sit on
   * for a minute while a webhook catches up. A state inside the course page
   * would be gone the moment they refreshed, which is precisely what a person
   * does when a payment page seems to be taking too long.
   *
   * The segment is the prefix; the session id is appended by
   * `paymentHref` in features/course. Noindex, like every page that is about
   * one person rather than about the course.
   */
  payment: "payment",
  /**
   * The three policies. Public, and linked from the footer, the sign-up line
   * and each other — so they are addresses people paste and support replies
   * carry, and the segments stay English in both languages like the rest.
   */
  refund: "refund",
  terms: "terms",
  privacy: "privacy",
  comingSoon: "coming-soon",
} as const;

/**
 * Addresses that were pages and are not any more.
 *
 * They are kept because they are *out there*: in emails already sent, in
 * bookmarks, in replies to support. An address that once worked and now
 * returns the home page is a small betrayal every time somebody follows it,
 * so each of these is routed and sent somewhere that makes sense instead.
 *
 * They are deliberately not in `PAGES`: nothing may link to one, and keeping
 * them out of that object is what makes that true rather than merely
 * intended — `to("account")` does not compile.
 *
 * - **account** — the account page is gone. Everything that was on it now
 *   lives where it is used: the sign-in details in the account menu, the
 *   devices on their own screen, the progress inside the course itself. The
 *   address goes to the course for a student who has it and to the course
 *   page for everybody else.
 */
export const RETIRED_PAGES = {
  account: "account",
} as const;

export type RetiredKey = keyof typeof RETIRED_PAGES;

export const RETIRED_KEYS = Object.keys(RETIRED_PAGES) as RetiredKey[];

/** "/ar/account" — a retired address, still routed so it can redirect. */
export function retiredPath(lang: Lang, page: RetiredKey): string {
  return `/${lang}/${RETIRED_PAGES[page]}`;
}

export type PageKey = keyof typeof PAGES;

export const PAGE_KEYS = Object.keys(PAGES) as PageKey[];

/** The dashboard, which has no language prefix and never gets one. */
export const ADMIN_PREFIX = "/admin";

/** "/ar", "/ar/login", "/en/forgot-password". */
export function pagePath(lang: Lang, page: PageKey): string {
  const segment = PAGES[page];
  return segment ? `/${lang}/${segment}` : `/${lang}`;
}

/**
 * The language an address is in, or null for one that carries none — "/",
 * the old language-less addresses, and anything under /admin.
 */
export function langFromPath(pathname: string): Lang | null {
  const first = pathname.split("/")[1] ?? "";
  return isLang(first) ? first : null;
}

/**
 * The same address in the other language.
 *
 * Only the first segment changes, so the rest of the path — and with it
 * whatever page someone is on — is kept exactly. An address with no language
 * gets one put in front.
 */
export function swapLang(pathname: string, lang: Lang): string {
  if (langFromPath(pathname)) {
    const rest = pathname.split("/").slice(2).join("/");
    return rest ? `/${lang}/${rest}` : `/${lang}`;
  }
  return pathname === "/" ? `/${lang}` : `/${lang}${pathname}`;
}

/**
 * The old addresses, which still arrive from emails already sent.
 *
 * The retired ones are in here too: "/account" with no language is exactly
 * the kind of link an email sent last month carries, and it has to land
 * somewhere deliberate rather than on the catch-all.
 */
export const LEGACY_PATHS: string[] = [
  ...PAGE_KEYS.map((key) => PAGES[key]),
  ...RETIRED_KEYS.map((key) => RETIRED_PAGES[key]),
]
  .filter((segment): segment is Exclude<typeof segment, ""> => segment !== "")
  .map((segment) => `/${segment}`);

/**
 * Where to go after signing in, in the reader's language.
 *
 * `safeNextPath` does the deciding and is left exactly as strict as it was:
 * `next` is attacker-controlled, and everything it refuses it still refuses.
 * This only puts a language in front of what comes back out, so a `next` from
 * an old email — "/account", with no language — lands on a real address in
 * one language or the other rather than on nothing at all. A `next` that
 * already names a language is kept as it is, and so is one into the dashboard.
 */
export function localisedNext(lang: Lang, next: string | null | undefined): string {
  const safe = safeNextPath(next);

  if (langFromPath(safe)) return safe;
  if (safe === ADMIN_PREFIX || safe.startsWith(`${ADMIN_PREFIX}/`)) return safe;

  return safe === "/" ? `/${lang}` : `/${lang}${safe}`;
}

/** Every address that has a Google button, in both languages and without one. */
export const GOOGLE_INTENT_PATHS: ReadonlySet<string> = new Set([
  ...LANGS.flatMap((lang) => [pagePath(lang, "login"), pagePath(lang, "register")]),
  `/${PAGES.login}`,
  `/${PAGES.register}`,
]);
