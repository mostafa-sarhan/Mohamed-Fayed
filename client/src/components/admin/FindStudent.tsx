import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * "Find a student" in the sidebar and the drawer.
 *
 * A button, not a text field. It opens the Students page with its own search
 * box focused, rather than being a second search box with its own state to
 * keep in step with the list's. One search, in one place, in the address.
 *
 * Cmd+K and Ctrl+K do the same thing from anywhere in the dashboard, which is
 * the shortcut everyone already tries.
 */
export function FindStudent({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const go = useRef(() => undefined as void);

  go.current = () => {
    onNavigate?.();
    // Carried in the router's state rather than the query string, so it is
    // read once and never ends up in a link somebody shares. `focus` also
    // tells the frame to leave focus alone on arrival — see DashboardLayout.
    void navigate("/admin/students", { state: { focus: "search" } });
  };

  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key !== "k" && event.key !== "K") return;
      if (!event.metaKey && !event.ctrlKey) return;

      event.preventDefault();
      go.current();
    }

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        go.current();
      }}
      className="mb-1 flex h-11 w-full items-center gap-2 rounded-[12px] bg-surface px-3 text-start text-[13.5px] text-muted shadow-[inset_0_0_0_1px_var(--line)] transition-colors duration-200 hover:text-ink nav:h-10"
    >
      <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true" className="flex-none">
        <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="m13.2 13.2 3.3 3.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>

      <span className="flex-1 truncate">{t.admin.nav.find.label}</span>

      {/* Decoration: the shortcut works whether or not this is on screen, and
          a phone has no ⌘ key to show. `dir="ltr"`, because a key and the
          letter it is pressed with are read in that order in both
          languages — left to the paragraph's direction, Arabic shows it as
          "K⌘". */}
      <kbd
        dir="ltr"
        aria-hidden="true"
        className="hidden flex-none rounded-[6px] bg-chip px-1.5 py-0.5 font-sans text-[11px] font-semibold text-muted nav:block"
      >
        ⌘K
      </kbd>
    </button>
  );
}
