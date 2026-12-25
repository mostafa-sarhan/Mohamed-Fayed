import { useId, useRef, type ReactNode, type RefObject } from "react";
import { useFocusTrap, useScrollLock } from "./useFocusTrap";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * The one dialog the dashboard uses.
 *
 * Centred from 900px up and a bottom sheet below it, which is the same thing
 * the design draws for every one of these: changing a password, making new
 * codes, moving to a new phone, confirming a mass sign-out. Writing four of
 * them would have meant four focus traps to keep right.
 *
 * `dismissable` is the one piece that is not uniform. The view that shows ten
 * recovery codes cannot be closed by Escape, by the backdrop or by the X: the
 * codes exist nowhere else by then, and a stray tap on the dark area outside
 * is how someone loses the only copy. So the close button disappears and the
 * two shortcuts stop working until the box is ticked — the real way out is
 * the button that says so.
 */
export function Dialog({
  title,
  onClose,
  dismissable = true,
  initialFocus,
  children,
  footer,
  describedBy,
}: {
  title: string;
  /** Not called while `dismissable` is false. */
  onClose: () => void;
  dismissable?: boolean;
  initialFocus?: RefObject<HTMLElement> | undefined;
  children: ReactNode;
  /** The button row. Separated so it sits against the bottom on a phone. */
  footer?: ReactNode;
  describedBy?: string | undefined;
}) {
  const close = useI18n().t.admin.common.close;
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useScrollLock();
  useFocusTrap(panel, {
    onEscape: dismissable ? onClose : undefined,
    initial: initialFocus,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center nav:items-center nav:p-6">
      {/* Decoration and a hit area; the dialog beside it carries the
          semantics. A button rather than a div so it is a real target, and
          `cursor-default` because it is not a thing to click so much as a
          place to click away. */}
      <button
        type="button"
        aria-label={close}
        tabIndex={-1}
        aria-hidden="true"
        onClick={dismissable ? onClose : undefined}
        className="absolute inset-0 cursor-default border-0 bg-overlay"
      />

      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        className={[
          "relative flex max-h-[92dvh] w-full flex-col overflow-hidden bg-surface",
          "rounded-t-[28px] shadow-[0_-8px_40px_var(--shadow)]",
          "nav:max-h-[86dvh] nav:w-[460px] nav:rounded-[20px] nav:shadow-[0_24px_60px_-20px_var(--shadow)]",
        ].join(" ")}
      >
        <div className="flex flex-none items-start justify-between gap-4 px-5 pb-1 pt-6 nav:px-6 nav:pt-6">
          <h2
            id={titleId}
            dir="auto"
            className="m-0 text-start text-[20px] font-semibold leading-[1.2] tracking-[-0.03em] text-ink nav:text-[19px] rtl:tracking-normal"
          >
            {title}
          </h2>

          {dismissable && (
            <button
              type="button"
              onClick={onClose}
              aria-label={close}
              // 44px on a phone, where it is a thumb target, and the
              // design's 32px circle from 900px up where it is a cursor one.
              className="-me-1 -mt-1 grid h-11 w-11 flex-none place-items-center rounded-full text-muted transition-colors duration-200 hover:bg-chip hover:text-ink nav:-me-2 nav:-mt-2 nav:h-8 nav:w-8"
            >
              <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="m5.5 5.5 9 9M14.5 5.5l-9 9"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          )}
        </div>

        {/* The body scrolls, not the dialog: the footer has to stay reachable
            on a short phone screen with the keyboard up. */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-1 pt-4 nav:px-6">{children}</div>

        {footer !== undefined && (
          <div className="flex flex-none flex-col gap-2 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-5 nav:flex-row nav:justify-end nav:px-6 nav:pb-6">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The buttons in a dialog's footer.
 *
 * Full width and stacked on a phone, where they are thumb targets and the
 * sheet is the whole screen; auto width and side by side from 900px up, as
 * the design draws them. 44px tall either way, which is the floor for a
 * touch target and happens to match the design's desktop pill.
 */
const FOOTER_BUTTON = [
  "h-11 w-full cursor-pointer rounded-full border-0 px-5 text-[14px] font-semibold",
  "transition-[background-color,opacity] duration-200",
  "disabled:cursor-not-allowed disabled:opacity-40",
  "nav:w-auto",
].join(" ");

export function DialogPrimary({
  children,
  pending = false,
  pendingLabel,
  disabled = false,
  onClick,
  form,
  tone = "accent",
}: {
  children: ReactNode;
  pending?: boolean;
  pendingLabel?: string;
  disabled?: boolean;
  onClick?: () => void;
  /** The id of the form to submit, when the button sits outside it. */
  form?: string;
  /** `danger` for the one button that signs other devices out. */
  tone?: "accent" | "danger";
}) {
  const colours =
    tone === "danger"
      ? "bg-danger text-white hover:opacity-90"
      : "bg-accent text-on-accent hover:bg-accent-2";

  return (
    <button
      type={form ? "submit" : "button"}
      disabled={pending || disabled}
      {...(onClick ? { onClick } : {})}
      {...(form ? { form } : {})}
      className={`${FOOTER_BUTTON} ${colours}`}
    >
      {pending ? (pendingLabel ?? "Working…") : children}
    </button>
  );
}

export function DialogSecondary({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      // Second in the markup so the keyboard reaches the main action first,
      // and moved in front of it on desktop where the design puts Cancel on
      // the left.
      className={`${FOOTER_BUTTON} order-last bg-chip text-ink hover:bg-line nav:order-first`}
    >
      {children}
    </button>
  );
}
