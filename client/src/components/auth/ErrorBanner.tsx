import type { ReactNode } from "react";

/**
 * The red banner above a form.
 *
 * `role="alert"` so it is announced the moment it appears — someone who has
 * just pressed a button and is not looking at the top of the form still hears
 * why nothing happened. It renders nothing when there is no message, rather
 * than sitting empty, so the alert fires on each new one.
 *
 * `action` is for the one refusal a student cannot fix and cannot wait out:
 * running out of device changes locks him out of a course he paid for, and a
 * banner that said "message us on WhatsApp" with nothing to press was a dead
 * end. Inside the alert, so it is read out with the sentence it belongs to.
 */
export function ErrorBanner({
  message,
  action,
}: {
  message: string | null;
  action?: ReactNode;
}) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="mb-5 flex items-start gap-2.5 rounded-[14px] bg-danger-bg px-4 py-3.5 text-[14px] font-medium leading-[1.4] text-danger"
    >
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" className="mt-px flex-none">
        <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M10 6.2v4.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="10" cy="13.6" r="1" fill="currentColor" />
      </svg>
      <span>
        {message}
        {action === undefined ? null : <> {action}</>}
      </span>
    </div>
  );
}
