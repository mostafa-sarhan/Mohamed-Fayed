import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { NavDrawer } from "../admin/NavDrawer";
import { RecoveryNotice } from "../admin/RecoveryNotice";
import { SidebarContents } from "../admin/SidebarContents";
import { titleForPath } from "../../features/admin/dashboard-nav";
import { usePageTitle } from "../../lib/use-page-title";
import { useRobotsNoindex } from "../../lib/use-robots-noindex";
import { LanguageToggle } from "../admin/LanguageToggle";
import { useI18n } from "../../i18n/useAdminI18n";
import { ThemeToggle } from "./ThemeToggle";

/**
 * The frame the signed-in dashboard lives in.
 *
 * Separate from `AdminLayout`, which keeps sign-in, setup and the "can't
 * reach the server" screen. Those three are a single column on an empty page
 * and want nothing around them; this one is a chrome with a menu, and
 * sharing one layout between the two would mean a sidebar with no session
 * behind it on the sign-in page.
 *
 * Desktop pins the sidebar beside a rounded panel. Phone drops it for a top
 * bar with a menu button, and the sidebar comes back as a drawer.
 *
 * Which side the sidebar is pinned to is the writing direction's: the row is
 * laid out with logical padding, so Arabic puts it on the right and the panel
 * on the left without a rule of its own.
 */
export function DashboardLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  const location = useLocation();
  const { pathname } = location;
  const { t } = useI18n();

  const title = titleForPath(pathname, t);

  useRobotsNoindex();
  // The tab says the same thing the top bar says, from the same list, in the
  // same language.
  usePageTitle(title);

  // Closing on navigation is `NavDrawer`'s job through `onNavigate`, but a
  // move the drawer did not cause — the browser's back button, a redirect
  // after signing out — would otherwise leave it standing over a new page.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  /*
   * What a page change should do besides changing the page.
   *
   * A single-page app moves the content and leaves everything else where it
   * was, which is wrong in two ways a browser would normally handle for you.
   * The scroll stays halfway down the page you left, so the new one opens in
   * its middle. And focus stays on the link you clicked — which has just been
   * removed from under it on a phone, when the drawer closes — so somebody
   * reading with a keyboard or a screen reader is dropped at the top of the
   * document with no announcement that anything happened.
   *
   * Moving focus to the new page's heading fixes both: screen readers read
   * the heading, which is the page's name, and the next Tab continues from
   * there rather than from the start.
   *
   * Not on the first render. Arriving by typing an address is not a
   * navigation inside the app, and stealing focus from a page somebody just
   * opened would be taking something they never gave.
   */
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }

    // `scrollTop`, not `scrollTo`: the plain property, which every
    // browser and jsdom both have, and there is no animation to want.
    if (main.current) main.current.scrollTop = 0;
    // Unless the page arriving said it would place focus itself. "Find a
    // student" sends the owner here to type, so taking focus to the heading
    // would be answering a different question from the one they asked.
    const claimed =
      typeof location.state === "object" &&
      location.state !== null &&
      "focus" in location.state;

    if (!claimed) main.current?.querySelector<HTMLElement>("h1")?.focus();
  }, [pathname, location.state]);

  return (
    <div className="flex min-h-dvh flex-col bg-canvas nav:h-dvh nav:flex-row nav:p-2.5 nav:ps-0">
      {/* -- the sidebar, from 900px up ---------------------------------- */}
      <aside className="hidden w-[236px] flex-none flex-col p-3 nav:flex">
        <SidebarContents />
      </aside>

      {/* -- the panel ---------------------------------------------------- */}
      <div className="flex min-w-0 flex-1 flex-col overflow-clip bg-canvas nav:rounded-[18px] nav:bg-surface nav:shadow-[inset_0_0_0_1px_var(--line)]">
        <header className="flex h-[60px] flex-none items-center justify-between gap-3 border-b border-line px-4 nav:h-16 nav:px-7">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              ref={menuButton}
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={t.admin.nav.openMenu}
              aria-expanded={menuOpen}
              className="-ms-2.5 grid h-11 w-11 flex-none place-items-center rounded-[10px] text-ink transition-colors duration-200 hover:bg-chip nav:hidden"
            >
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M3 5.5h14M3 10h14M3 14.5h14"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
              </svg>
            </button>

            {/* 18px and ink on a phone, where it is the only title on screen
                until the page's own heading scrolls into view; 14px and muted
                on desktop, where it is a breadcrumb above a large one. */}
            <p className="truncate text-[18px] font-semibold tracking-[-0.03em] text-ink rtl:tracking-normal nav:text-[14px] nav:font-normal nav:tracking-normal nav:text-muted">
              {title}
            </p>
          </div>

          <div className="flex flex-none items-center gap-4 nav:gap-[18px]">
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="hidden text-[14px] font-medium text-muted transition-colors duration-200 hover:text-ink nav:inline"
            >
              {/* The arrow is part of the label: it points out of the page,
                  so Arabic carries the one that points the other way. */}
              {t.admin.nav.viewSite}
            </a>
            {/* Beside the theme switch, as the design has it. */}
            <LanguageToggle />
            <ThemeToggle label={t.common.darkTheme} />
          </div>
        </header>

        <main ref={main} className="min-h-0 flex-1 px-4 pb-10 nav:overflow-y-auto pt-1 nav:px-7 nav:pb-8 nav:pt-0">
          <RecoveryNotice />
          <Outlet />
        </main>
      </div>

      {menuOpen && <NavDrawer onClose={() => setMenuOpen(false)} />}
    </div>
  );
}
