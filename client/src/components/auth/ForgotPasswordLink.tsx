import { Link } from "react-router-dom";

/**
 * "Forgot password?", for the password field's label row.
 *
 * It carries whatever has been typed in the email field, so the page it opens
 * is already filled in. Someone who cannot remember their password is not
 * having a good minute, and retyping their address is one more thing in the
 * way; the address is theirs and is already on this screen, so nothing is
 * being revealed by passing it along.
 */
export function ForgotPasswordLink({ email }: { email?: string }) {
  const trimmed = email?.trim() ?? "";
  const to = trimmed ? `/forgot-password?email=${encodeURIComponent(trimmed)}` : "/forgot-password";

  return (
    <Link
      to={to}
      className="text-[13px] font-normal text-muted transition-colors duration-200 hover:text-ink"
    >
      Forgot password?
    </Link>
  );
}
