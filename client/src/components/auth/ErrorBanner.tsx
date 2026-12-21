/**
 * The red banner above a form.
 *
 * `role="alert"` so it is announced the moment it appears — someone who has
 * just pressed a button and is not looking at the top of the form still hears
 * why nothing happened. It renders nothing when there is no message, rather
 * than sitting empty, so the alert fires on each new one.
 */
export function ErrorBanner({ message }: { message: string | null }) {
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
      <span>{message}</span>
    </div>
  );
}
