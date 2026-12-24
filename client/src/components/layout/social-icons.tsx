import type { ReactNode } from "react";
import type { ContactName } from "../../features/home/use-site-settings";

/**
 * The contact marks. None of them is flipped: a logo mirrored is not a logo,
 * and an envelope that opens leftwards is nobody's envelope.
 *
 * Typed against the contact list, so adding a way of being reached without
 * drawing it — which is how Facebook came to be savable and invisible —
 * stops the typecheck instead of shipping.
 */
export const SOCIAL_ICONS: Record<ContactName, ReactNode> = {
  email: (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
      <rect x="2.5" y="4.5" width="15" height="11" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="m3.4 6.2 6.6 4.7 6.6-4.7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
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
  facebook: (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M11.9 18V10.8h2.3l.35-2.75H11.9V6.3c0-.8.22-1.34 1.35-1.34h1.44V2.5A19 19 0 0 0 12.59 2.4c-2.08 0-3.5 1.3-3.5 3.67v2h-2.3v2.75h2.3V18z"
        fill="currentColor"
      />
    </svg>
  ),
};
