import { useRef, useState, type FormEvent } from "react";
import { CodeField } from "../../components/admin/CodeField";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { PasswordRules } from "../../components/admin/PasswordRules";
import { InfoNote } from "../../components/auth/InfoNote";
import { PasswordField } from "../../components/auth/PasswordField";
import { postChangePassword } from "../../features/admin/admin.api";
import {
  isImpersonal,
  isLongEnough,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "../../features/admin/password-rules";
import { useAccountAction } from "../../features/admin/useAccountAction";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * Changing the dashboard password.
 *
 * Three things, and the order on screen is the order of effort: the password
 * they know, the one they are choosing, then the code they have to go and
 * fetch. Putting the code first would mean it is thirty seconds stale by the
 * time the rest is typed.
 *
 * It signs every other device out, which the note says before the button is
 * pressed rather than afterwards — it is the main consequence of the action
 * and the reason someone would be doing it in a hurry.
 */
export function ChangePasswordDialog({
  email,
  onClose,
  onChanged,
}: {
  email: string;
  onClose: () => void;
  /** The number of other devices that were signed out. */
  onChanged: (revokedSessions: number) => void;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.account.changePassword;

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [code, setCode] = useState("");
  const [usingRecovery, setUsingRecovery] = useState(false);

  const currentField = useRef<HTMLInputElement>(null);
  const codeField = useRef<HTMLInputElement>(null);

  const action = useAccountAction(() => {
    setCode("");
    codeField.current?.focus();
  });

  const longEnough = isLongEnough(next);
  const impersonal = isImpersonal(next, email);
  const codeReady = usingRecovery ? code.trim().length >= 9 : code.length === 6;
  const ready = current.length > 0 && longEnough && impersonal && codeReady;

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!ready) return;

    void action.run(async () => {
      const { revokedSessions } = await postChangePassword({
        currentPassword: current,
        newPassword: next,
        code: code.trim(),
      });
      onChanged(revokedSessions);
    });
  }

  /*
   * The server's answer first, where there is one: it knows two rules this
   * page cannot check — the password already in use, and the name the account
   * is really under.
   *
   * Only the server's sentence is shown as a field error now. The two local
   * rules are the checklist below instead, which says "Met" or "Not met" in
   * words and announces each change: a red border and a sentence that only
   * appears once the field is left behind told a screen reader nothing while
   * the password was being typed, which is the moment the rules are for.
   */
  const newPasswordError = action.failure?.fieldMessages.newPassword;

  return (
    <Dialog
      title={words.title}
      onClose={onClose}
      initialFocus={currentField}
      footer={
        <>
          <DialogSecondary onClick={onClose}>{t.admin.common.cancel}</DialogSecondary>
          <DialogPrimary
            form="change-password"
            pending={action.pending}
            pendingLabel={words.pending}
            disabled={!ready}
          >
            {words.title}
          </DialogPrimary>
        </>
      }
    >
      <form id="change-password" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <PasswordField
          id="current-password"
          ref={currentField}
          label={words.current}
          autoComplete="current-password"
          maxLength={MAX_PASSWORD_LENGTH}
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          // An empty string marks the field without repeating the sentence
          // the banner under the code is already saying.
          error={action.failure?.badPassword ? "" : undefined}
        />

        <PasswordField
          id="new-password"
          label={words.next}
          autoComplete="new-password"
          maxLength={MAX_PASSWORD_LENGTH}
          placeholder={t.admin.door.setup.password.placeholder(
            new Intl.NumberFormat(locale).format(MIN_PASSWORD_LENGTH),
          )}
          value={next}
          onChange={(event) => setNext(event.target.value)}
          error={newPasswordError}
          describes="new-password-rules"
        />

        <PasswordRules
          id="new-password-rules"
          longEnough={longEnough}
          impersonal={impersonal}
          minLength={MIN_PASSWORD_LENGTH}
        />

        <CodeField
          id="change-password-code"
          ref={codeField}
          label={words.code}
          value={code}
          onChange={setCode}
          // `|| null`, not `?? null`: a refusal that put its sentence under
          // another field leaves this one empty, and an empty string here
          // would paint six boxes red over a code that was perfectly good.
          error={action.failure?.message || null}
          recovery={{
            using: usingRecovery,
            onToggle: () => {
              setUsingRecovery((on) => !on);
              setCode("");
              action.clearFailure();
            },
          }}
        />

        <InfoNote flush>{words.note}</InfoNote>
      </form>
    </Dialog>
  );
}
