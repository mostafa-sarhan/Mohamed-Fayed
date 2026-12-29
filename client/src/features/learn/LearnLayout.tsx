import { useCallback, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AccountMenu } from "../../components/layout/AccountMenu";
import { ChevronIcon, PersonIcon } from "../../components/layout/nav-icons";
import { useDismissable } from "../../components/layout/use-dismissable";
import { useI18n } from "../../i18n/useI18n";
import { useLinks } from "../../routes/use-links";
import { useAuth } from "../auth/useAuth";
import { Contents } from "./Contents";
import type { Outline } from "./learn.types";

type Props = {
  outline: Outline;
  currentId: string | null;
  hrefFor: (lessonId: string) => string;
  children: React.ReactNode;
};

/**
 * The course's own chrome: the list down one side, the lesson in the middle,
 * and a bar across the top saying how far through it somebody is.
 *
 * Its own layout rather than the site's. The site chrome sells the course —
 * a navbar of anchors into the home page, a footer of marketing links, a
 * buy bar — and none of it belongs on the inside of something already
 * bought. What a student needs at the top is where they are and the few
 * things the chrome can do for them.
 *
 * Those few things are the site's own account menu, dropped in here rather
 * than copied: the address, the language, the look, the way out. It used to
 * be a link to the account page, and when that page went the menu came here
 * in its place — which is the whole reason a page could be deleted without
 * anything being lost. One menu, the same four rows, wherever a student is
 * reading.
 */
export function LearnLayout({ outline, currentId, hrefFor, children }: Props) {
  const { t } = useI18n();
  const { to } = useLinks();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const accountId = useId();
  const accountButton = useRef<HTMLButtonElement>(null);
  const accountPanel = useRef<HTMLDivElement>(null);
  const closeAccount = useCallback(() => setAccountOpen(false), []);

  useDismissable({
    open: accountOpen,
    close: closeAccount,
    container: accountPanel,
    trigger: accountButton,
  });

  const onSignOut = useCallback(() => {
    setAccountOpen(false);
    void (async () => {
      await signOut();
      await navigate(to("login"), { replace: true });
    })();
  }, [signOut, navigate, to]);

  return (
    <div className="min-h-svh bg-bg text-fg">
      <header className="sticky top-0 z-30 border-b border-line bg-bg">
        <div className="flex h-[68px] items-center gap-3 px-4 nav:gap-4 nav:px-6">
          {/*
           * The site's name, at the start, going home — as on every other
           * page of the site.
           *
           * Without it a student inside a lesson had no way out at all: no
           * name, no link, no back, only the browser's own button or a row
           * tucked inside the account menu. It is the same name, the same
           * weight and the same place it has in the site's own navbar, so
           * there is nothing new to learn and no new box on the page.
           */}
          <Link
            to={to("home")}
            className="shrink-0 whitespace-nowrap text-[17px] font-semibold tracking-[-0.02em] hover:text-green-text rtl:tracking-normal"
          >
            {t.common.brand}
          </Link>

          {/* The list is a sheet on a phone and a column on a wide screen. */}
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-expanded={sheetOpen}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-line hover:bg-chip nav:hidden"
          >
            <span className="sr-only">{t.learn.contents}</span>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
              <path d="M3 5h14v1.6H3zM3 9.2h14v1.6H3zM3 13.4h14V15H3z" />
            </svg>
          </button>

          <p className="shrink-0 text-[15px] font-bold text-accent tabular-nums">
            {t.learn.progress(outline.progressPercent)}
          </p>
          <p className="hidden shrink-0 text-[14px] text-muted sm:block">
            {t.learn.lessonsDone(outline.lessonsCompleted, outline.lessonsTotal)}
          </p>

          {/* The bar. `aria-hidden` because both numbers beside it already
              say the same thing in words. */}
          <div aria-hidden="true" className="hidden h-[6px] min-w-0 flex-1 rounded-full bg-chip nav:block">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-500 motion-reduce:transition-none"
              style={{ width: `${outline.progressPercent}%` }}
            />
          </div>

          <div className="relative ms-auto shrink-0 nav:ms-0">
            <button
              type="button"
              ref={accountButton}
              aria-expanded={accountOpen}
              aria-controls={accountId}
              onClick={() => setAccountOpen((open) => !open)}
              className="flex h-10 cursor-pointer items-center gap-2 rounded-[10px] border border-line px-2.5 text-[15px] font-medium hover:bg-chip"
            >
              {/* A person, not an initial: no student's name or letter
                  appears anywhere a student can see. */}
              <PersonIcon />
              <span className="hidden sm:inline">{t.nav.account.label}</span>
              <ChevronIcon />
            </button>

            {accountOpen && user !== null ? (
              <AccountMenu
                id={accountId}
                ref={accountPanel}
                top="52px"
                email={user.email}
                onSignOut={onSignOut}
                onChoose={closeAccount}
              />
            ) : null}
          </div>
        </div>
      </header>

      <div className="nav:grid nav:grid-cols-[360px_minmax(0,1fr)]">
        <aside className="hidden border-e border-line nav:block">
          <div className="sticky top-[68px] max-h-[calc(100svh-68px)] overflow-y-auto">
            <div className="px-5 py-5">
              <p className="text-[17px] font-bold leading-[1.3]">{outline.course.title}</p>
              <BackToContents />
            </div>
            <Contents outline={outline} currentId={currentId} hrefFor={hrefFor} />
          </div>
        </aside>

        <main className="px-4 py-6 nav:px-10 nav:py-10">{children}</main>
      </div>

      {/* The phone sheet. */}
      {sheetOpen && (
        <div className="fixed inset-0 z-40 nav:hidden">
          <button
            type="button"
            aria-label={t.common.closeMenu}
            onClick={() => setSheetOpen(false)}
            className="absolute inset-0 bg-black/45"
          />
          <div className="absolute inset-y-0 w-[88vw] max-w-[360px] overflow-y-auto bg-bg ltr:left-0 rtl:right-0">
            <div className="flex items-center justify-between px-5 py-4">
              <div className="min-w-0">
                <p className="text-[16px] font-bold">{outline.course.title}</p>
                <BackToContents />
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-full hover:bg-chip"
              >
                <span className="sr-only">{t.common.closeMenu}</span>
                <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 4l12 12M16 4L4 16" />
                </svg>
              </button>
            </div>
            <Contents
              outline={outline}
              currentId={currentId}
              hrefFor={hrefFor}
              onFollow={() => setSheetOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The way back out to what the course contains.
 *
 * `/ar/content` is the page that lists every module and lesson, free ones
 * included, and it is where a student who wants to see the shape of the whole
 * course belongs — the list beside the lesson shows only what he can open.
 * The wording is the one the home page already uses for this same link, so
 * there is no second name for one destination.
 *
 * Quiet by design: a line of text under the course's name, not a button. It
 * is in the sheet as well as the sidebar, because on a phone the sidebar is
 * folded away and a way out that is only on a wide screen is not a way out.
 */
function BackToContents() {
  const { t } = useI18n();
  const { to } = useLinks();

  return (
    <Link
      to={to("content")}
      className="mt-1.5 inline-flex items-center gap-1.5 text-[14px] text-muted hover:text-green-text"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 20 20"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="shrink-0 rtl:-scale-x-100"
      >
        <path d="M12 4 L6 10 L12 16" />
      </svg>
      {t.nav.curriculum.seeContent}
    </Link>
  );
}
