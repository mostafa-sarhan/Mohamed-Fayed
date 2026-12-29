import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { useLinks } from "../../routes/use-links";
import { BackArrow } from "./BackArrow";

/** The quiet way off these pages, back to the sign-in form. */
export function BackToSignIn() {
  const { t } = useI18n();
  const { to } = useLinks();

  return (
    <p className="mt-7 text-center text-[14px] text-muted">
      <Link
        to={to("login")}
        className="-my-3 inline-flex items-center py-3 gap-1.5 font-medium text-muted transition-colors duration-200 hover:text-ink"
      >
        <BackArrow />
        {t.auth.backToSignIn}
      </Link>
    </p>
  );
}
