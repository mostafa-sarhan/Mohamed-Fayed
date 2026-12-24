import { useState } from "react";
import { isRateLimited, postResendVerification } from "../../features/auth/email.api";
import { useAuth } from "../../features/auth/useAuth";
import { useResendLock } from "../../features/auth/use-resend-lock";
import { useI18n } from "../../i18n/useI18n";
import { ChangeEmail } from "./ChangeEmail";
import { Email } from "./Email";

const ACTION =
  "min-h-11 cursor-pointer border-0 bg-transparent p-0 font-semibold text-ink underline underline-offset-4 disabled:cursor-default disabled:text-muted disabled:no-underline";

/**
 * "Confirm your email", asked after paying and never in the way of it.
 *
 * Nothing at all for somebody whose address is confirmed, which is everybody
 * who came through Google.
 */
export function ConfirmNote() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { locked, start } = useResendLock();
  const [failed, setFailed] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const words = t.join.confirm;

  if (user === null || user.emailVerified) return null;

  if (correcting) {
    return <ChangeEmail email={user.email} onClose={() => setCorrecting(false)} />;
  }

  const resend = (): void => {
    setFailed(false);
    start();
    void postResendVerification().catch((error: unknown) => {
      // Rate limited means several are already on their way.
      if (!isRateLimited(error)) setFailed(true);
    });
  };

  return (
    <div className="text-[15px] leading-[1.7] text-muted">
      <p>
        {words.lead} <Email>{user.email}</Email>
      </p>
      <div className="flex flex-wrap items-center justify-center gap-x-6">
        <button type="button" className={ACTION} disabled={locked} onClick={resend}>
          {locked && !failed ? words.sent : words.resend}
        </button>
        <button type="button" className={ACTION} onClick={() => setCorrecting(true)}>
          {words.wrong}
        </button>
      </div>
      <p role="status">{failed ? words.failed : null}</p>
    </div>
  );
}
