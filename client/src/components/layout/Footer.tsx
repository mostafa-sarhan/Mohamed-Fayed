import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { prefersReducedMotion } from "../../lib/motion";
import { ThemeToggle } from "./ThemeToggle";
import {
  BRAND_DESCRIPTION,
  BRAND_NAME,
  COURSE_COLUMN,
  FOOTER_COLUMNS,
  HELP_COLUMN,
  LEGAL_COLUMN,
  SOCIAL_LINKS,
  type NavLink,
  type SocialName,
} from "./nav-links";

const SOCIAL_ICONS: Record<SocialName, ReactNode> = {
  instagram: (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
      <rect x="3" y="3" width="14" height="14" rx="4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="10" cy="10" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="14.1" cy="5.9" r="1" fill="currentColor" />
    </svg>
  ),
  tiktok: (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M11.5 2.75v9.6a2.9 2.9 0 1 1-2.9-2.9M11.5 2.75c.35 2.3 1.85 3.75 4.1 3.95"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  ),
  youtube: (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
      <rect x="2.5" y="4.75" width="15" height="10.5" rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8.5 7.75v4.5l3.9-2.25z" fill="currentColor" />
    </svg>
  ),
  whatsapp: (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M10 2.75a7.25 7.25 0 0 0-6.25 10.9L2.75 17.25l3.7-.97A7.25 7.25 0 1 0 10 2.75z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  ),
};

const ICON_BUTTON =
  "grid h-11 w-11 place-items-center rounded-full bg-chip text-ink [transition:transform_.25s_var(--ease-out),background-color_.2s,color_.2s] hover:-translate-y-[3px] hover:bg-ink hover:text-bg";

/** The underline that draws itself in on hover. */
const DRAW_LINK =
  "inline-flex items-center text-[15px] font-medium bg-[linear-gradient(currentColor,currentColor)] bg-[length:0_1px] bg-[position:0_calc(100%_-_7px)] bg-no-repeat [transition:background-size_.3s_var(--ease-out)] hover:bg-[length:100%_1px]";

function scrollToTop(): void {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

function Socials() {
  return (
    <div className="flex gap-2">
      {SOCIAL_LINKS.map((social) => (
        <a key={social.name} href={social.href} aria-label={social.label} className={ICON_BUTTON}>
          {SOCIAL_ICONS[social.name]}
        </a>
      ))}
    </div>
  );
}

function LinkColumn({
  title,
  links,
  height,
  titleMargin = "mb-2.5",
}: {
  title: string;
  links: NavLink[];
  /** Row height: 36px on desktop, 40px on the phone. */
  height: string;
  titleMargin?: string;
}) {
  return (
    <div>
      <p className={`${titleMargin} text-[13px] font-medium text-muted`}>{title}</p>
      {links.map((link) => (
        <div key={link.href}>
          <Link to={link.href} className={`${DRAW_LINK} ${height}`}>
            {link.label}
          </Link>
        </div>
      ))}
    </div>
  );
}

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-rule-strong [transition:border-color_.35s]">
      {/* ---- Desktop (≥ 900px) ---------------------------------------- */}
      <div className="mx-auto hidden max-w-[1680px] px-[max(5vw,16px)] pb-7 pt-20 nav:block">
        <div className="grid grid-cols-12 gap-6">
          <div className="col-span-5">
            <Link to="/" className="text-[20px] font-semibold tracking-[-0.025em]">
              {BRAND_NAME}
            </Link>
            <p className="mt-3 max-w-[36ch] text-[15px] leading-[1.5] text-muted">
              {BRAND_DESCRIPTION}
            </p>
            <div className="mt-7">
              <Socials />
            </div>
          </div>

          <div className="col-span-6 col-start-7 grid grid-cols-3 gap-6">
            {FOOTER_COLUMNS.map((column) => (
              <LinkColumn key={column.title} title={column.title} links={column.links} height="h-9" />
            ))}
          </div>
        </div>

        <div className="mt-[72px] flex items-center justify-between gap-6 border-t border-line pt-5">
          <span className="text-[13px] text-muted">
            © {year} {BRAND_NAME}. All rights reserved.
          </span>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={scrollToTop}
              className="inline-flex h-10 cursor-pointer items-center rounded-full bg-chip px-4 text-[13px] font-semibold text-ink transition-transform duration-200 hover:-translate-y-px"
            >
              Back to top ↑
            </button>
          </div>
        </div>
      </div>

      {/* ---- Phone (< 900px) ------------------------------------------ */}
      <div className="px-5 pb-5 pt-12 nav:hidden">
        <div className="flex items-start justify-between gap-4">
          <div>
            <Link to="/" className="text-[20px] font-semibold tracking-[-0.025em]">
              {BRAND_NAME}
            </Link>
            <p className="mt-2 max-w-[30ch] text-[15px] leading-[1.5] text-muted">
              {BRAND_DESCRIPTION}
            </p>
          </div>
          <button
            type="button"
            onClick={scrollToTop}
            aria-label="Back to top"
            className={`${ICON_BUTTON} shrink-0 cursor-pointer border-0`}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M8 13V3M3.5 7.5 8 3l4.5 4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>

        <div className="mt-6">
          <Socials />
        </div>

        <div className="mt-8 grid grid-cols-2 gap-4 border-t border-line pt-6">
          <LinkColumn title={COURSE_COLUMN.title} links={COURSE_COLUMN.links} height="h-10" titleMargin="mb-1" />
          <LinkColumn title={HELP_COLUMN.title} links={HELP_COLUMN.links} height="h-10" titleMargin="mb-1" />
        </div>

        <div className="mt-6 flex flex-wrap gap-x-4 border-t border-line pt-3">
          {LEGAL_COLUMN.links.map((link) => (
            <Link
              key={link.href}
              to={link.href}
              className="inline-flex h-8 items-center text-[13px] font-medium text-muted transition-colors duration-200 hover:text-ink"
            >
              {link.label}
            </Link>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between">
          <span className="text-[13px] text-muted">
            © {year} {BRAND_NAME}
          </span>
          <ThemeToggle />
        </div>
      </div>
    </footer>
  );
}
