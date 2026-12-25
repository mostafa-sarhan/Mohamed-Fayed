import { useRef } from "react";
import { SidebarContents } from "./SidebarContents";
import { useFocusTrap, useScrollLock } from "./useFocusTrap";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * The sidebar, slid in from the side the page starts on — the left in
 * English, the right in Arabic, which the flex row gives us for nothing.
 *
 * Modal, with the same four guarantees as a dialog — focus goes in, Tab stays
 * in, Escape closes it, focus goes back to the menu button — because a menu
 * covering most of the screen that the keyboard can walk out of is worse than
 * no menu at all.
 *
 * It also closes on navigation. A drawer still standing open over the page it
 * just moved to is the commonest way this component is got wrong, and on a
 * phone it looks like the tap did nothing.
 */
export function NavDrawer({ onClose }: { onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const { t } = useI18n();

  useScrollLock();
  useFocusTrap(panel, { onEscape: onClose });

  return (
    <div className="fixed inset-0 z-50 flex nav:hidden">
      <button
        type="button"
        aria-label={t.admin.nav.closeMenu}
        tabIndex={-1}
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 cursor-default border-0 bg-overlay"
      />

      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={t.admin.nav.menuLabel}
        className="relative flex h-full w-[min(84vw,300px)] flex-col bg-canvas p-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[8px_0_40px_var(--shadow)] rtl:shadow-[-8px_0_40px_var(--shadow)]"
      >
        <SidebarContents onNavigate={onClose} />
      </div>
    </div>
  );
}
