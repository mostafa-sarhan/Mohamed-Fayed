import { useWhatsAppHref } from "../../features/home/use-site-settings";
import { useI18n } from "../../i18n/useI18n";
import { useFooterOnScreen } from "./use-footer-on-screen";

/**
 * Straight to the owner on WhatsApp, from any page of the site.
 *
 * The number is the one in the dashboard's Settings and nowhere else, and
 * without one there is no button. It stands clear of the phone's buy bar,
 * which is the more important thing down there.
 *
 * It stands clear of the footer too: see `useFooterOnScreen`. Nothing is lost
 * by going — the footer carries the same WhatsApp address in writing, so
 * while it is on screen the way to him is already on the page.
 */
export function WhatsAppButton({ aboveBar }: { aboveBar: boolean }) {
  const { t } = useI18n();
  const href = useWhatsAppHref();
  const footerOnScreen = useFooterOnScreen();
  if (href === null) return null;

  return (
    <a
      href={`${href}?text=${encodeURIComponent(t.nav.whatsapp.message)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t.nav.whatsapp.label}
      title={t.nav.whatsapp.label}
      aria-hidden={footerOnScreen}
      tabIndex={footerOnScreen ? -1 : undefined}
      className={`fixed end-4 z-[15] grid h-[54px] w-[54px] place-items-center rounded-full bg-[#1f9d55] text-white shadow-[0_10px_26px_-8px_rgba(0,0,0,0.45)] transition-[transform,opacity] duration-200 hover:scale-105 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-ink active:scale-95 motion-reduce:transition-none nav:bottom-6 nav:end-6 nav:h-[58px] nav:w-[58px] ${
        aboveBar ? "bottom-[104px]" : "bottom-5"
      } ${footerOnScreen ? "pointer-events-none opacity-0" : "opacity-100"}`}
    >
      <svg width="29" height="29" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path
          d="M14 3.6A10.3 10.3 0 0 0 5.2 19.3L3.8 24.2l5-1.3A10.3 10.3 0 1 0 14 3.6z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M10.4 8.9c.5 0 .8.2 1 .7l.7 1.6c.1.4 0 .7-.2 1l-.7.8c.8 1.5 1.9 2.6 3.5 3.4l.9-1c.3-.3.6-.3 1-.2l1.6.8c.5.2.6.6.5 1.1-.2 1.3-1.3 2-2.5 1.9-4-.4-7.4-3.8-7.7-7.6-.1-1.4.7-2.4 1.9-2.5z"
          fill="currentColor"
        />
      </svg>
    </a>
  );
}
