import { NavLink } from "react-router-dom";
import { useAdminSession } from "../../features/admin/useAdminSession";
import { DASHBOARD_NAV, SECTION_LABELS, type NavSection } from "../../features/admin/dashboard-nav";
import { BRAND_NAME } from "../layout/nav-links";

/**
 * What the sidebar holds: the brand, the links, and who is signed in.
 *
 * Drawn once and used twice — pinned down the left from 900px up, and slid in
 * from the edge as a drawer below that — because they are the same thing at
 * two widths, and keeping them as one component is what stops a section
 * appearing in the menu on a laptop and not on a phone.
 */
export function SidebarContents({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const { owner, signOut } = useAdminSession();

  const sections: NavSection[] = ["main", "site"];

  return (
    <>
      <div className="flex items-center gap-2 px-2.5 pb-4 pt-1.5">
        <span className="text-[16px] font-semibold tracking-[-0.025em] text-ink">{BRAND_NAME}</span>
        <span className="inline-flex h-7 items-center rounded-full bg-chip px-3 text-[12px] font-semibold text-ink">
          Admin
        </span>
      </div>

      <nav aria-label="Dashboard">
        {sections.map((section) => {
          const entries = DASHBOARD_NAV.filter((entry) => entry.section === section);
          if (entries.length === 0) return null;

          const heading = SECTION_LABELS[section];

          return (
            <div key={section}>
              {heading === null ? null : (
                <p className="mx-3 mb-1.5 mt-[18px] text-[12px] font-medium text-muted">
                  {heading}
                </p>
              )}

              {entries.map((entry) => (
                <NavLink
                  key={entry.to}
                  to={entry.to}
                  // Only Overview matches exactly. Every other entry stays
                  // lit on its own child pages, so opening one student does
                  // not make the menu look like nowhere is selected.
                  end={entry.exact ?? false}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    [
                      "flex h-[38px] items-center gap-3 rounded-[10px] px-3 text-[14px] font-medium",
                      "transition-colors duration-200",
                      isActive
                        ? "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line),0_1px_2px_var(--ring)]"
                        : "text-muted hover:bg-chip hover:text-ink",
                    ].join(" ")
                  }
                >
                  {entry.icon}
                  <span>{entry.label}</span>
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>

      <div className="mt-auto flex items-center gap-2.5 rounded-[14px] bg-surface p-2 pl-2.5 shadow-[inset_0_0_0_1px_var(--line)]">
        <span
          aria-hidden="true"
          className="grid h-8 w-8 flex-none place-items-center rounded-full bg-chip text-[12px] font-semibold text-ink"
        >
          {initialsOf(owner?.name ?? "")}
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold tracking-[-0.02em] text-ink">
            {owner?.name ?? ""}
          </p>
          <p className="text-[12px] text-muted">Owner</p>
        </div>

        <button
          type="button"
          onClick={() => void signOut()}
          aria-label="Sign out"
          title="Sign out"
          // 44px on a phone where it is a thumb target; the design's 30px
          // square from 900px up.
          className="grid h-11 w-11 flex-none place-items-center rounded-[10px] text-muted transition-colors duration-200 hover:bg-chip hover:text-ink nav:h-[30px] nav:w-[30px]"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 20 20"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M8 3.5H5A1.5 1.5 0 0 0 3.5 5v10A1.5 1.5 0 0 0 5 16.5h3M12.5 13.5 16 10l-3.5-3.5M16 10H8" />
          </svg>
        </button>
      </div>
    </>
  );
}

/** First letters of the first two words, for the avatar. */
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}
