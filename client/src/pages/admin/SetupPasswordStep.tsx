import { useState, type FormEvent, type RefObject } from "react";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { ErrorBanner } from "../../components/auth/ErrorBanner";
import { InfoNote } from "../../components/auth/InfoNote";
import { PasswordField } from "../../components/auth/PasswordField";
import { SubmitButton } from "../../components/auth/SubmitButton";
import { TextField } from "../../components/auth/TextField";
import { PasswordRules } from "../../components/admin/PasswordRules";
import { StepProgress } from "../../components/admin/StepProgress";
import { describeAdminError } from "../../features/admin/admin-errors";
import { useI18n } from "../../i18n/useAdminI18n";
import {
  isImpersonal,
  isLongEnough,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "../../features/admin/password-rules";

export function SetupPasswordStep({
  email,
  heading,
  onDone,
  onExpired,
  save,
}: {
  email: string;
  heading: RefObject<HTMLHeadingElement>;
  onDone: () => void;
  onExpired: () => void;
  save: (password: string) => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.door.setup.password;

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const longEnough = isLongEnough(password);
  const impersonal = isImpersonal(password, email);
  const matches = confirm.length > 0 && confirm === password;
  const ready = longEnough && impersonal && matches;

  // Said as soon as what has been typed can no longer become the password,
  // rather than the moment the two differ — which is every keystroke until
  // the last one, and so means nothing.
  const diverged = confirm.length > 0 && !password.startsWith(confirm);

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (pending || !ready) return;

    setPending(true);
    setBanner(null);

    try {
      await save(password);
      onDone();
    } catch (error) {
      // The link is the only credential this page has. Losing it is the one
      // failure the form cannot recover from, so it goes up to the page.
      if (error instanceof Error && error.name === "SetupLinkInvalid") {
        onExpired();
        return;
      }
      setBanner(describeAdminError(error, "password", t.admin.errors));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <StepProgress step={1} />

      <h1 ref={heading} tabIndex={-1} className={`${AUTH_HEADING} focus:outline-none`}>
        {words.title}
      </h1>
      <p className={AUTH_SUBHEADING}>{words.subtitle}</p>

      <form onSubmit={(event) => void onSubmit(event)} noValidate className="mt-[30px]">
        <ErrorBanner message={banner} />

        <PasswordField
          id="setup-password"
          label={words.label}
          autoComplete="new-password"
          maxLength={MAX_PASSWORD_LENGTH}
          placeholder={words.placeholder(new Intl.NumberFormat(locale).format(MIN_PASSWORD_LENGTH))}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          // So the rules are read when the field is reached, not only once
          // one of them changes.
          describes="setup-password-rules"
        />

        <PasswordRules
          id="setup-password-rules"
          longEnough={longEnough}
          impersonal={impersonal}
          minLength={MIN_PASSWORD_LENGTH}
        />

        {/* A plain field, with no way to reveal it, as the design has it.
            Revealing the one above is enough to check what was typed, and
            this one exists to be typed from memory. */}
        <div className="mt-[18px]">
          <TextField
            id="setup-password-confirm"
            type="password"
            label={words.confirmLabel}
            autoComplete="new-password"
            maxLength={MAX_PASSWORD_LENGTH}
            placeholder={words.confirmPlaceholder}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            error={diverged ? words.mustMatch : undefined}
          />
        </div>

        <div className="mt-6">
          <SubmitButton pending={pending} pendingLabel={words.saving} disabled={!ready}>
            {words.continue}
          </SubmitButton>
        </div>
      </form>

      <InfoNote>{words.note}</InfoNote>
    </>
  );
}
