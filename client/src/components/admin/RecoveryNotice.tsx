import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAdminSession } from "../../features/admin/useAdminSession";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * "You signed in with a recovery code" — said once, wherever the owner lands.
 *
 * It lives in the frame rather than on the Account page because it is a fact
 * about the sign-in that has just happened, not about the account, and
 * because the owner lands on Overview. A notice that only Account shows is a
 * notice most sign-ins never deliver, and the one thing worth saying here is
 * that a code was spent without the owner meaning to spend it — which is
 * either something they did, or the first sign of someone else in their
 * account.
 *
 * Read into local state on the first render and cleared from the session
 * immediately, so it survives this page but not a reload: it is about one
 * sign-in, and repeating it on every load would turn it into furniture.
 */
export function RecoveryNotice() {
  const { recoveryNotice, dismissRecoveryNotice } = useAdminSession();
  const [left] = useState(recoveryNotice);
  const { t } = useI18n();

  useEffect(() => {
    if (recoveryNotice !== null) dismissRecoveryNotice();
  }, [recoveryNotice, dismissRecoveryNotice]);

  if (left === null) return null;

  return (
    <p
      role="status"
      className="mt-4 rounded-[12px] bg-soft px-3.5 py-3 text-[13px] text-muted shadow-[inset_0_0_0_1px_var(--line)]"
    >
      {t.admin.nav.recoveryNotice.text(left)}{" "}
      <Link
        to="/admin/account"
        className="rounded-[4px] font-medium text-ink underline underline-offset-[3px] transition-opacity duration-200 hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {t.admin.nav.recoveryNotice.makeNew}
      </Link>
    </p>
  );
}
