import { Link } from "react-router-dom";

/**
 * "Forgot password?", for the password field's label row.
 *
 * NOT RENDERED YET. Resetting a password needs email delivery, which is a
 * later stage; a link to a page that cannot help would be a dead end at the
 * exact moment someone is already stuck.
 */
export function ForgotPasswordLink() {
  return (
    <Link
      to="/forgot-password"
      className="text-[13px] font-normal text-muted transition-colors duration-200 hover:text-ink"
    >
      Forgot password?
    </Link>
  );
}
