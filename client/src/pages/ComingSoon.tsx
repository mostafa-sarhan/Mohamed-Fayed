import { useEffect } from "react";
import { ThemeToggle } from "../components/layout/ThemeToggle";
import { BRAND_NAME } from "../components/layout/nav-links";

/** Fades up once on load. Under prefers-reduced-motion it simply appears. */
const RISE = "motion-safe:animate-rise";

export function ComingSoon() {
  const year = new Date().getFullYear();

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${BRAND_NAME} — Coming soon`;

    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.appendChild(robots);

    return () => {
      document.title = previousTitle;
      robots.remove();
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="flex h-[68px] shrink-0 items-center justify-between px-5 nav:h-[76px] nav:px-[72px]">
        <span className="text-[18px] font-semibold tracking-[-0.025em] text-ink">{BRAND_NAME}</span>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-5 text-center">
        {/* The wrapper fades up; the ring inside spins, so the two animations
            do not overwrite each other on one element. */}
        <div className={RISE}>
          <span
            role="status"
            aria-label="Opening soon"
            data-keep-motion
            className="block h-11 w-11 rounded-full border-2 border-line border-t-ink motion-safe:animate-spin-ring motion-reduce:animate-pulse-soft"
          />
        </div>

        <h1
          className={`mt-7 text-[40px] font-medium leading-none tracking-[-0.05em] text-ink [animation-delay:80ms] nav:text-[64px] ${RISE}`}
        >
          Coming soon
        </h1>

        <p className={`mt-4 text-[15px] leading-[normal] text-muted [animation-delay:160ms] ${RISE}`}>
          A course on AI visuals and AI video. Opening soon.
        </p>
      </main>

      <footer className="shrink-0 pb-6 text-center text-[13px] leading-[normal] text-muted">
        © {year} {BRAND_NAME}
      </footer>
    </div>
  );
}
