import type { ReactNode } from "react";
import { Outlet } from "react-router-dom";
import { useRobotsNoindex } from "../../lib/use-robots-noindex";
import { LanguageToggle } from "../admin/LanguageToggle";
import { useI18n } from "../../i18n/useI18n";
import { ThemeToggle } from "./ThemeToggle";

/**
 * The frame for the owner's door.
 *
 * Close to `AuthLayout` and deliberately not it. Three things are missing and
 * each is missing on purpose:
 *
 * - **No "Back to site" link.** Someone signing in to the dashboard arrived by
 *   typing the address or following a setup link; a way out of it is a way to
 *   not finish.
 * - **No `ConfirmEmailBar`.** It reads the students' session, which does not
 *   exist on these pages — this branch of the app never mounts `AuthProvider`.
 * - **No badge saying "Admin".** Nobody is signed in yet on two of the three
 *   pages, and labelling the door is of more use to someone who should not be
 *   at it than to the one person who should.
 *
 * The brand is plain text rather than a link home, for the same reason the
 * "Back to site" link is gone.
 *
 * The language switch is here, beside the theme switch, because the door is
 * read before there is any dashboard to change it from — somebody opening a
 * setup link in the wrong language has nowhere else to go.
 */
export function AdminLayout({ children }: { children?: ReactNode }) {
  useRobotsNoindex();
  const { t } = useI18n();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-[68px] flex-none items-center justify-between px-5 nav:h-[76px] nav:px-[72px]">
        <span className="text-[18px] font-semibold tracking-[-0.025em] text-ink rtl:tracking-normal">
          {t.common.brand}
        </span>

        <div className="flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle label={t.common.darkTheme} />
        </div>
      </header>

      {/* Top-aligned on phones, centred from 900px up: centring a tall step
          like the authenticator page would push its button under the fold. */}
      <main className="grid flex-1 place-items-start justify-items-center px-5 pb-8 pt-6 nav:place-items-center nav:pb-[72px]">
        <div className="w-full max-w-[400px]">
          {/* Routed pages come through the outlet. `children` is for the one
              caller that is not a route — the guard's unreachable screen,
              which sits outside both layouts and still has to look like the
              door it belongs to. */}
          {children ?? <Outlet />}
        </div>
      </main>
    </div>
  );
}
