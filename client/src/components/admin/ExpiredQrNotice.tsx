/**
 * "That QR code expired" — the one thing the owner has to be told when a
 * pending secret is replaced.
 *
 * A secret the server has thrown away leaves the authenticator app in a state
 * nothing on screen explains: the app happily shows a fresh six-digit code
 * every thirty seconds, and every one of them is refused. The app is not
 * broken and the typing is not wrong — the entry simply belongs to a secret
 * that no longer exists, and the only way out is to delete it and scan again.
 *
 * So the notice says what to do, not what went wrong. Caution colours rather
 * than danger: nothing has failed yet, and the next code would fail only
 * because of an entry the owner has been given no reason to suspect.
 *
 * `role="status"` rather than `alert`: it appears beside a new QR code the
 * owner is about to use, so it is news to be read, not an interruption.
 */
export function ExpiredQrNotice({ children }: { children: string }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-[14px] bg-warn-bg px-4 py-3.5 text-[14px] font-medium leading-[1.45] text-warn"
    >
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" className="mt-px flex-none">
        <path
          d="M10 2.8 18 17H2z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M10 8v3.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="10" cy="14.3" r="1" fill="currentColor" />
      </svg>
      <span>{children}</span>
    </div>
  );
}

/**
 * Said the same way in both places that can replace a secret: setup, and
 * moving to a new phone. One sentence of cause, one of what to do.
 */
export const EXPIRED_QR_MESSAGE =
  "This QR code expired, so here is a new one. Delete the old entry in your " +
  "authenticator app before you scan it — codes from the old entry will keep " +
  "being refused.";
