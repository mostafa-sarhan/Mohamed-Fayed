import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { useLinks } from "../../routes/use-links";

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
  const { t } = useI18n();
  const { to } = useLinks();

  return (
    <Link
      to={to("forgotPassword", { email: email?.trim() })}
      className="-my-3.5 inline-block py-3.5 text-[13px] font-normal text-muted transition-colors duration-200 hover:text-ink"
    >
      {t.auth.fields.forgot}
    </Link>
  );
}
