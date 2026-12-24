import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useOfferFigures } from "../../features/offer/useOffer";
import { isLearner, joinCourse } from "../../features/auth/destinations";
import { useAuth } from "../../features/auth/useAuth";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import { useLinks } from "../../routes/use-links";
import { AccountMenu } from "./AccountMenu";
import { CurriculumMenu } from "./CurriculumMenu";
import { LanguageButton } from "./LanguageButton";
import { LaunchStrip } from "./LaunchStrip";
import { ArrowIcon, ChevronIcon, CloseIcon, MenuIcon, PersonIcon } from "./nav-icons";
import { NAV_ITEMS } from "./nav-items";
import { SiteThemeToggle } from "./SiteThemeToggle";
import { useActiveSection } from "./use-active-section";
import { useNavTarget } from "./nav-target";
import { useDismissable } from "./use-dismissable";
import { useHideOnScroll } from "./use-hide-on-scroll";

const PILL =
  "inline-flex h-11 items-center justify-center rounded-[10px] px-3 xl:px-5 text-[15px] font-semibold whitespace-nowrap transition-colors duration-200";
const OUTLINE = `${PILL} border border-field hover:bg-chip`;
const FILLED = `${PILL} bg-accent text-on-accent hover:bg-accent-2`;

/**
 * The enrol button: filled, with the arrow that turns around in Arabic.
 *
 * It is one control with two jobs, because to the person pressing it there is
 * only ever one: "take me to the course". For somebody who has not bought it
 * that means the price; for a student it means the lessons, and it says
 * "Continue learning" instead.
 *
 * Where it goes is `joinCourse`'s decision and not this component's — the same
 * decision the price section and the phone bar make, so the four of them
 * cannot drift apart. The one thing it keeps for itself is the signed-out
 * case: a visitor is sent to the enrol *section* of the page they are already
 * on rather than away to a form, because that section is where the price and
 * the answer to "what is this" are.
 */
function EnrolButton({
  onClick,
  className = "",
}: {
  onClick?: () => void;
  className?: string;
}) {
  const { t, lang } = useI18n();
  const { user } = useAuth();

  const learner = isLearner(user);
  /*
   * One destination now, signed in or not.
   *
   * A visitor used to be sent to the price *section* of the page they were
   * already on, on the reasoning that the price and the answer to "what is
   * this" were there. They are not: they are on the course page, which also
   * has three lessons to watch for nothing. So everybody goes there, and
   * `joinCourse` is the one place that says so.
   */
  const target = joinCourse({ user, lang });

  return (
    <Link
      to={target}
      onClick={onClick}
      className={`${FILLED} group gap-2 rounded-xl pe-[5px] ps-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,.18),0_10px_20px_-12px_var(--accent)] xl:gap-3.5 xl:ps-5 ${className}`}
    >
      <span>{learner ? t.nav.continueLearning : t.nav.enrol}</span>
      <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-accent-soft transition-transform duration-300 ease-out group-hover:translate-x-[3px] rtl:group-hover:-translate-x-[3px]">
        <ArrowIcon />
      </span>
    </Link>
  );
}

export function Navbar() {
  const { t, locale } = useI18n();
  const figures = useOfferFigures();
  const { to } = useLinks();
  /*
   * On the course page "Curriculum" and "Pricing" are places on that page,
   * not on the home page, and the curriculum needs no menu because the real
   * one is right there.
   */
  const { target, onCoursePage } = useNavTarget();
  const location = useLocation();
  const navigate = useNavigate();
  const { status, user, signOut } = useAuth();

  const [curriculumOpen, setCurriculumOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [barHasFocus, setBarHasFocus] = useState(false);

  const curriculumId = useId();
  const accountId = useId();
  const sheetId = useId();

  const curriculumButton = useRef<HTMLButtonElement>(null);
  const curriculumPanel = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const accountPanel = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sheetPanel = useRef<HTMLDivElement>(null);

  const closeCurriculum = useCallback(() => setCurriculumOpen(false), []);
  const closeAccount = useCallback(() => setAccountOpen(false), []);
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  useDismissable({
    open: curriculumOpen,
    close: closeCurriculum,
    container: curriculumPanel,
    trigger: curriculumButton,
  });
  useDismissable({
    open: accountOpen,
    close: closeAccount,
    container: accountPanel,
    trigger: accountButton,
  });
  useDismissable({
    open: sheetOpen,
    close: closeSheet,
    container: sheetPanel,
    trigger: menuButton,
  });

  const activeSection = useActiveSection(
    location.hash === "" || location.hash.length > 1,
  );

  // Every menu closes on a move, including a move to the same page in the
  // other language — the switch is in two of them.
  useEffect(() => {
    setCurriculumOpen(false);
    setAccountOpen(false);
    setSheetOpen(false);
  }, [location.pathname, location.hash]);

  // The page does not scroll behind the phone sheet.
  useEffect(() => {
    if (!sheetOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [sheetOpen]);

  const anyMenuOpen = curriculumOpen || accountOpen || sheetOpen;
  const hidden = useHideOnScroll(anyMenuOpen || barHasFocus);

  const signedIn = status === "authenticated" && user !== null;

  /*
   * A student who has the course is not sold it again.
   *
   * The green strip and the phone buy bar are both a price and a count of
   * seats, which is an answer to a question they have already answered. Worse
   * than redundant: the bottom bar covers the last 80px of every page, so a
   * student reading a lesson list would be giving up a strip of screen to an
   * offer that no longer applies to them.
   */
  const selling = !isLearner(user);

  /*
   * And the course page brings its own bar.
   *
   * It has the course's name in it and it gets out of the way over the
   * payment section, neither of which this one can do. Two fixed bars at the
   * bottom of a phone would simply sit on top of each other.
   */
  const phoneBar = selling && !onCoursePage;

  const onSignOut = useCallback(() => {
    setAccountOpen(false);
    setSheetOpen(false);
    void (async () => {
      await signOut();
      await navigate(to("login"), { replace: true });
    })();
  }, [signOut, navigate, to]);

  const desktopItems = NAV_ITEMS.filter((item) => !item.phoneOnly);

  return (
    <>
      <header
        // Focus anywhere inside pins the bar in place: it must not slide away
        // under someone who is tabbing through it.
        onFocus={() => setBarHasFocus(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setBarHasFocus(false);
        }}
        className={`sticky top-0 z-40 [transition:transform_.35s_var(--ease-inout)] motion-reduce:transition-none ${
          hidden ? "-translate-y-full" : "translate-y-0"
        }`}
      >
        {/* ---- Desktop (≥ 900px) ---------------------------------------- */}
        <div className="hidden nav:block">
          {selling ? <LaunchStrip /> : null}

          <div className="relative border-b border-line bg-surface">
            <div className="relative flex h-20 items-center justify-between gap-2 px-4 xl:gap-6 xl:px-[clamp(16px,5.55vw,96px)]">
              <Link
                to={to("home")}
                className="inline-flex shrink-0 items-center whitespace-nowrap text-lg font-semibold tracking-[-0.02em] xl:text-2xl rtl:tracking-normal"
              >
                {t.common.brand}
              </Link>

              <nav
                aria-label={t.common.mainNavLabel}
                className="flex gap-0.5 text-[15px] font-medium xl:gap-3 xl:text-base"
              >
                {desktopItems.map((item) => {
                  const current = activeSection === item.section;
                  const label = item.label(t);
                  const classes = `inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-[10px] border-0 bg-transparent px-2 font-medium transition-colors duration-200 hover:bg-chip xl:px-3.5 ${
                    current ? "font-semibold text-green-text" : ""
                  }`;

                  if (!item.hasMenu || onCoursePage) {
                    return (
                      <Link
                        key={item.section}
                        to={target(item.section)}
                        {...(current
                          ? { "aria-current": "true" as const }
                          : {})}
                        className={classes}
                      >
                        {label}
                      </Link>
                    );
                  }

                  return (
                    <button
                      key={item.section}
                      type="button"
                      ref={curriculumButton}
                      aria-expanded={curriculumOpen}
                      aria-controls={curriculumId}
                      onClick={() => {
                        setAccountOpen(false);
                        setCurriculumOpen((open) => !open);
                      }}
                      className={`${classes} cursor-pointer ${curriculumOpen ? "bg-chip" : ""}`}
                    >
                      {label}
                      <ChevronIcon />
                    </button>
                  );
                })}
              </nav>

              <div className="relative flex shrink-0 items-center gap-1 xl:gap-3">
                {signedIn ? (
                  <button
                    type="button"
                    ref={accountButton}
                    aria-expanded={accountOpen}
                    aria-controls={accountId}
                    onClick={() => {
                      setCurriculumOpen(false);
                      setAccountOpen((open) => !open);
                    }}
                    className={`${OUTLINE} cursor-pointer gap-1.5 px-2.5 xl:gap-2 xl:px-3.5`}
                  >
                    <PersonIcon />
                    <span>{t.nav.account.label}</span>
                    <ChevronIcon />
                  </button>
                ) : (
                  <>
                    <div className="flex">
                      <LanguageButton />
                      <SiteThemeToggle />
                    </div>
                    <Link to={to("login")} className={OUTLINE}>
                      {t.nav.signIn}
                    </Link>
                  </>
                )}

                <EnrolButton />

                {signedIn && accountOpen ? (
                  <AccountMenu
                    id={accountId}
                    ref={accountPanel}
                    email={user.email}
                    onSignOut={onSignOut}
                    onChoose={closeAccount}
                  />
                ) : null}
              </div>
            </div>

            {curriculumOpen ? (
              <CurriculumMenu id={curriculumId} ref={curriculumPanel} />
            ) : null}
          </div>
        </div>

        {/* ---- Phone (< 900px) ------------------------------------------ */}
        <div className="nav:hidden">
          <div className="relative z-10 border-b border-line bg-surface">
            <div className="flex h-16 items-center justify-between px-4">
              <Link
                to={to("home")}
                className="text-xl font-semibold tracking-[-0.02em] rtl:tracking-normal"
              >
                {t.common.brand}
              </Link>

              <button
                type="button"
                ref={menuButton}
                aria-label={sheetOpen ? t.common.closeMenu : t.common.openMenu}
                aria-expanded={sheetOpen}
                aria-controls={sheetId}
                onClick={() => setSheetOpen((open) => !open)}
                className="grid h-[42px] w-[42px] cursor-pointer place-items-center rounded-xl border-0 bg-chip text-ink"
              >
                {sheetOpen ? <CloseIcon /> : <MenuIcon />}
              </button>
            </div>

            {sheetOpen ? (
              <div
                id={sheetId}
                ref={sheetPanel}
                className="border-t border-line px-4 pb-4 pt-1"
              >
                <nav aria-label={t.common.mainNavLabel}>
                  {NAV_ITEMS.map((item) => (
                    <Link
                      key={item.section}
                      to={target(item.section)}
                      onClick={closeSheet}
                      className="flex min-h-[54px] items-center justify-between border-b border-line px-1.5 text-[17px] font-medium"
                    >
                      <span>{item.label(t)}</span>
                      <span className="text-muted">
                        <ArrowIcon size={18} />
                      </span>
                    </Link>
                  ))}
                </nav>

                {signedIn ? (
                  <div className="py-1.5">
                    <AccountSheetItems
                      email={user.email}
                      onSignOut={onSignOut}
                      onChoose={closeSheet}
                    />
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-[56px_56px_1fr] gap-2">
                    <LanguageButton className="h-[50px] w-full rounded-xl bg-chip" />
                    <SiteThemeToggle className="h-[50px] w-full rounded-xl bg-chip" />
                    <Link
                      to={to("login")}
                      onClick={closeSheet}
                      className="flex h-[50px] items-center justify-center rounded-xl bg-accent text-base font-semibold text-on-accent"
                    >
                      {t.nav.signIn}
                    </Link>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/**
       * The veil and the buy bar, outside the bar rather than inside it.
       *
       * Both are fixed to the viewport, and a transformed ancestor becomes
       * the containing block for anything fixed inside it. The bar carries a
       * transform at all times — that is how it slides out of the way on
       * scroll — so in there "bottom: 0" means the bottom of the bar, and the
       * buy bar lands across the top of the screen on top of the brand.
       */}
      <div className="nav:hidden">
        {/* The veil over the page while the sheet is open. */}
        <div
          aria-hidden="true"
          onClick={closeSheet}
          className={`fixed inset-0 top-16 z-20 bg-overlay transition-opacity duration-300 motion-reduce:transition-none ${
            sheetOpen ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        />

        {/* The offer, where a thumb already is. The desktop strip carries it
            above the bar; on a phone the design puts it down here with the
            button it belongs to. Gone entirely for a student who has the
            course — see `selling` above. */}
        {phoneBar ? (
          <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-line bg-surface px-4 pb-[max(18px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-14px_30px_-22px_var(--shadow)]">
            <div className="min-w-0 flex-1">
              {/*
                Non-breaking spaces while the price is on its way, so the bar
                is the same height before and after — it is fixed to the
                bottom of a phone screen with a thumb on it, and a bar that
                grew by a line would move the button out from under that
                thumb.
              */}
              <b className="block text-[17px] font-semibold leading-[1.35] xs:text-[19px]">
                {figures.price === null
                  ? "\u00A0"
                  : t.nav.money(formatNumber(figures.price, locale))}
              </b>
              <small className="block truncate text-[12px] text-muted xs:text-[13px]">
                {figures.offerIsRunning && figures.oldPrice !== null ? (
                  <>
                    <del className="opacity-75">{formatNumber(figures.oldPrice, locale)}</del>{" "}
                    {t.nav.offer.tail(formatNumber(figures.seats ?? 0, locale))}
                  </>
                ) : (
                  "\u00A0"
                )}
              </small>
            </div>
            <EnrolButton className="h-[50px] flex-none rounded-xl pe-1.5 ps-3.5 text-[15px] xs:pe-2 xs:ps-[22px] xs:text-base" />
          </div>
        ) : null}
      </div>
    </>
  );
}

/**
 * The account rows, inside the phone sheet rather than in a popup.
 *
 * The same four as the popup on a computer, and for the same reason: the
 * account page they used to sit above is gone, so these are not a summary of
 * somewhere else to go — they are the whole of it.
 */
function AccountSheetItems({
  email,
  onSignOut,
  onChoose,
}: {
  email: string;
  onSignOut: () => void;
  onChoose: () => void;
}) {
  const { t } = useI18n();
  const { other, switchTo } = useLinks();
  const row =
    "flex min-h-11 w-full items-center gap-3 rounded-[10px] border-0 bg-transparent px-1.5 text-start text-[15px] font-medium";

  return (
    <>
      <p className="px-1.5 pb-1 text-[13px] text-muted">
        {t.nav.account.signedInAs}{" "}
        <bdi dir="ltr" className="font-medium text-ink">
          {email}
        </bdi>
      </p>

      <Link to={switchTo(other)} onClick={onChoose} className={row}>
        <span className="flex-1">{t.common.languageRowLabel}</span>
        <b lang={other} className="text-[14px] font-semibold text-muted">
          {t.common.languageLabel[other]}
        </b>
      </Link>

      <div className={row}>
        <span className="flex-1">{t.common.darkThemeShort}</span>
        <SiteThemeToggle />
      </div>

      <button
        type="button"
        onClick={onSignOut}
        className={`${row} text-danger`}
      >
        <span>{t.nav.account.signOut}</span>
      </button>
    </>
  );
}
