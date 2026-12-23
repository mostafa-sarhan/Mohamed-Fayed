import { useEffect } from "react";
import { LanguageButton } from "../components/layout/LanguageButton";
import { ThemeToggle } from "../components/layout/ThemeToggle";
import { useI18n } from "../i18n/useI18n";

/** Fades up once on load. Under prefers-reduced-motion it simply appears. */
const RISE = "motion-safe:animate-rise";

export function ComingSoon() {
  const { t } = useI18n();
  // A year takes no thousands separator, in either language.
  const year = String(new Date().getFullYear());
  const brand = t.common.brand;
  const title = t.common.comingSoon.title;
  const separator = t.common.titleSeparator;

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${brand}${separator}${title}`;

    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.appendChild(robots);

    return () => {
      document.title = previousTitle;
      robots.remove();
    };
  }, [brand, title, separator]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg">
      <header className="flex h-[68px] shrink-0 items-center justify-between px-5 nav:h-[76px] nav:px-[72px]">
        <span className="text-[18px] font-semibold tracking-[-0.025em] text-ink rtl:tracking-normal">
          {brand}
        </span>
        <div className="flex items-center gap-2">
          <LanguageButton />
          <ThemeToggle label={t.common.darkTheme} />
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-5 text-center">
        {/* The wrapper fades up; the ring inside spins, so the two animations
            do not overwrite each other on one element. */}
        <div className={RISE}>
          <span
            role="status"
            aria-label={t.common.comingSoon.spinnerLabel}
            data-keep-motion
            className="block h-11 w-11 rounded-full border-2 border-line border-t-ink motion-safe:animate-spin-ring motion-reduce:animate-pulse-soft"
          />
        </div>

        <h1
          className={`mt-7 text-[40px] font-medium leading-none tracking-[-0.05em] text-ink [animation-delay:80ms] nav:text-[64px] ${RISE}`}
        >
          {t.common.comingSoon.heading}
        </h1>

        <p className={`mt-4 text-[15px] text-muted [animation-delay:160ms] ${RISE}`}>
          {t.common.comingSoon.body}
        </p>
      </main>

      <footer className="shrink-0 pb-6 text-center text-[13px] text-muted">
        © {year} {brand}
      </footer>
    </div>
  );
}
