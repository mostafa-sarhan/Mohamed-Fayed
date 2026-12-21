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
}: {
  pending: boolean;
  pendingLabel: string;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      disabled={pending}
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
