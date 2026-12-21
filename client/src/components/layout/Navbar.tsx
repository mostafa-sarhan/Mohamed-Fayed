import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ThemeToggle } from "./ThemeToggle";
import { BRAND_NAME, ENROL_HREF, MAIN_LINKS, SECTION_IDS, type SectionId } from "./nav-links";

const ArrowIcon = ({ size = 14, width = 1.6 }: { size?: number; width?: number }) => (
  <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true">
    <path
      d="M2 7h9M7.5 3.5 11 7l-3.5 3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Highlights whichever section is in view. Only runs on the home page; on any
 * other route nothing is current.
 */
function useActiveSection(enabled: boolean): SectionId | null {
  const [active, setActive] = useState<SectionId | null>(null);

  useEffect(() => {
    if (!enabled) {
      setActive(null);
      return;
    }

    const sections = SECTION_IDS.map((id) => document.getElementById(id)).filter(
      (element): element is HTMLElement => element !== null,
    );
    if (sections.length === 0) return;

    const ratios = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          ratios.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0);
        }
        let best: SectionId | null = null;
        let bestRatio = 0;
        for (const id of SECTION_IDS) {
          const ratio = ratios.get(id) ?? 0;
          if (ratio > bestRatio) {
            bestRatio = ratio;
            best = id;
          }
        }
        setActive(best);
      },
      // Discount the sticky bar at the top and the bottom half of the viewport,
      // so the section you are reading is the one that counts.
      { rootMargin: "-76px 0px -45% 0px", threshold: [0, 0.2, 0.5, 0.8, 1] },
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [enabled]);

  return active;
}

export function Navbar() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const activeSection = useActiveSection(location.pathname === "/");

  // Close on route change.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  // Escape closes; the body does not scroll behind the sheet.
  useEffect(() => {
    if (!menuOpen) return;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      // The sheet becomes inert, so focus inside it would be dropped on the
      // body. Hand it back to the button that opened it.
      menuButtonRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  const isCurrent = (sectionId?: SectionId): boolean =>
    sectionId !== undefined && sectionId === activeSection;

  return (
    <>
      {/* ---- Desktop (≥ 900px) ---------------------------------------- */}
      <header className="sticky top-0 z-40 hidden h-[76px] grid-cols-[1fr_auto_1fr] items-center border-b border-line bg-bg px-[72px] [transition:background-color_.35s,border-color_.35s] nav:grid">
        <Link
          to="/"
          className="justify-self-start text-[18px] font-semibold tracking-[-0.025em]"
        >
          {BRAND_NAME}
        </Link>

        <nav aria-label="Main" className="flex gap-1 text-[15px]">
          {MAIN_LINKS.map((link) => (
            <Link
              key={link.href}
              to={link.href}
              {...(isCurrent(link.sectionId) ? { "aria-current": "true" as const } : {})}
              className={`inline-flex h-10 items-center rounded-[10px] px-[14px] font-medium [transition:background-color_.2s,color_.2s] hover:bg-chip hover:text-ink ${
                isCurrent(link.sectionId) ? "text-ink" : "text-muted"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center justify-self-end gap-3">
          <ThemeToggle />
          <Link
            to={ENROL_HREF}
            className="group inline-flex h-11 items-center gap-3 whitespace-nowrap rounded-full bg-accent pl-5 pr-1.5 text-[15px] font-semibold text-on-accent transition-colors duration-200 hover:bg-accent-2"
          >
            Enrol now
            <span className="grid h-8 w-8 place-items-center rounded-full bg-accent-soft transition-transform duration-300 ease-out group-hover:translate-x-[3px]">
              <ArrowIcon />
            </span>
          </Link>
        </div>
      </header>

      {/* ---- Phone (< 900px) ------------------------------------------ */}
      <header className="sticky top-0 z-40 nav:hidden">
        <div className="relative z-20 flex h-[68px] items-center justify-between border-b border-line bg-bg pl-5 pr-3 [transition:background-color_.35s,border-color_.35s]">
          <Link to="/" className="text-[17px] font-semibold tracking-[-0.025em]">
            {BRAND_NAME}
          </Link>

          <div className="flex items-center gap-2">
            <Link
              to={ENROL_HREF}
              className="inline-flex h-10 items-center whitespace-nowrap rounded-full bg-accent px-4 text-sm font-semibold text-on-accent"
            >
              Enrol
            </Link>

            <button
              type="button"
              id="menu-button"
              ref={menuButtonRef}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              aria-controls="menu-sheet"
              onClick={() => setMenuOpen((open) => !open)}
              className="relative h-11 w-11 cursor-pointer rounded-full border-0 bg-chip"
            >
              {[0, 1, 2].map((line) => (
                <span
                  key={line}
                  aria-hidden="true"
                  className={[
                    "absolute left-[13px] h-[1.6px] w-[18px] rounded-[2px] bg-ink",
                    "[transition:transform_.35s_var(--ease-inout),opacity_.2s]",
                    line === 0 ? "top-[15px]" : line === 1 ? "top-[21px]" : "top-[27px]",
                    menuOpen && line === 0 ? "translate-y-[6px] rotate-45" : "",
                    menuOpen && line === 1 ? "opacity-0" : "",
                    menuOpen && line === 2 ? "-translate-y-[6px] -rotate-45" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />
              ))}
            </button>
          </div>
        </div>

        <div
          id="menu-sheet"
          className={[
            "absolute inset-x-0 top-full z-10 rounded-b-[24px] border-b border-line bg-bg p-2 pb-3",
            "shadow-[0_24px_40px_-28px_var(--shadow)]",
            "[transition:opacity_.3s,transform_.4s_var(--ease-out)]",
            menuOpen ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-3 opacity-0",
          ].join(" ")}
          {...(menuOpen ? {} : { inert: "" })}
        >
          <nav aria-label="Main">
            {MAIN_LINKS.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                onClick={() => setMenuOpen(false)}
                className="flex h-16 items-center justify-between rounded-2xl px-4 text-[28px] font-medium tracking-[-0.04em] transition-colors duration-200 hover:bg-chip"
              >
                {link.label}
                <span className="text-muted">
                  <ArrowIcon size={18} width={1.4} />
                </span>
              </Link>
            ))}
          </nav>

          <div className="mx-2 mt-2 flex items-center justify-between border-t border-line px-2 pb-[6px] pt-[14px]">
            <span className="text-[15px] font-medium text-muted">Appearance</span>
            <ThemeToggle />
          </div>

          <Link
            to={ENROL_HREF}
            onClick={() => setMenuOpen(false)}
            className="mx-2 mt-3 grid h-[52px] place-items-center rounded-full bg-accent text-[15px] font-semibold text-on-accent"
          >
            Enrol now →
          </Link>
        </div>
      </header>

      <div
        aria-hidden="true"
        onClick={() => setMenuOpen(false)}
        className={`fixed inset-0 z-30 bg-scrim transition-opacity duration-300 nav:hidden ${
          menuOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
    </>
  );
}
