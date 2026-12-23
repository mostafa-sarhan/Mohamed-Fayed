import type { ReactNode } from "react";
import { Spinner } from "./Spinner";

/**
 * The full-width pill at the end of a form.
 *
 * While a submit is in flight it is disabled and says so — that disabled
 * attribute is what stops a second submit, rather than trusting anyone not to
 * press twice. The inputs around it stay enabled, so nothing the person typed
 * becomes unreachable mid-request.
 */
export function SubmitButton({
  pending,
  pendingLabel,
  children,
  type = "submit",
  disabled = false,
  onClick,
  form,
}: {
  pending: boolean;
  pendingLabel: string;
  children: ReactNode;
  /** "button" for the pages that act on a click rather than a form submit. */
  type?: "submit" | "button";
  /** Disabled for a reason other than a request being in flight. */
  disabled?: boolean;
  onClick?: () => void;
  /**
   * The id of the form this submits, when the button is not inside it. A
   * dialog keeps its footer outside the scrolling body so it stays reachable
   * on a short screen, which puts the button out of the form's subtree.
   */
  form?: string;
}) {
  return (
    <button
      type={type}
      disabled={pending || disabled}
      {...(onClick ? { onClick } : {})}
      {...(form ? { form } : {})}
      className="flex h-[52px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-full border-0 bg-accent text-[15px] font-semibold text-on-accent transition-[background-color,opacity] duration-200 hover:bg-accent-2 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {pending ? (
        <>
          <Spinner className="h-[18px] w-[18px]" />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
