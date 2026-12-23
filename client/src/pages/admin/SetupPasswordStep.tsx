import { useState, type FormEvent, type RefObject } from "react";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { ErrorBanner } from "../../components/auth/ErrorBanner";
import { InfoNote } from "../../components/auth/InfoNote";
import { PasswordField } from "../../components/auth/PasswordField";
import { SubmitButton } from "../../components/auth/SubmitButton";
import { TextField } from "../../components/auth/TextField";
import { StepProgress } from "../../components/admin/StepProgress";
import { describeAdminError } from "../../features/admin/admin-errors";
import {
  isImpersonal,
  isLongEnough,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "../../features/admin/password-rules";

/** One rule, with the tick the design shows once it is met. */
function Rule({ met, children }: { met: boolean; children: string }) {
  return (
    <li className={`flex items-center gap-2 ${met ? "text-ink" : "text-muted"}`}>
      <span
        aria-hidden="true"
        className={`grid h-4 w-4 flex-none place-items-center rounded-full border-[1.5px] ${
          met ? "border-ink bg-ink text-bg" : "border-field"
        }`}
      >
        <svg width="10" height="10" viewBox="0 0 12 12">
          <path
            d="m2.5 6.2 2.3 2.3 4.7-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {/* The rules are a live summary of the field above, so a screen reader
          is told when one is met rather than having to go back and re-read
          the list to find out. */}
      <span className="sr-only">{met ? "Met: " : "Not met: "}</span>
      {children}
    </li>
  );
}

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
      setBanner(describeAdminError(error, "password"));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <StepProgress step={1} />

      <h1 ref={heading} tabIndex={-1} className={`${AUTH_HEADING} focus:outline-none`}>
        Choose a password
      </h1>
      <p className={AUTH_SUBHEADING}>
        This account controls everything on the site, so use a long password you don&rsquo;t use
        anywhere else.
      </p>

      <form onSubmit={(event) => void onSubmit(event)} noValidate className="mt-[30px]">
        <ErrorBanner message={banner} />

        <PasswordField
          id="setup-password"
          label="Password"
          autoComplete="new-password"
          maxLength={MAX_PASSWORD_LENGTH}
          placeholder={`At least ${String(MIN_PASSWORD_LENGTH)} characters`}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        <ul className="mt-2.5 flex list-none flex-col gap-1.5 p-0 text-[13px]">
          <Rule met={longEnough}>At least 12 characters</Rule>
          <Rule met={impersonal}>Not your email or name</Rule>
        </ul>

        {/* A plain field, with no way to reveal it, as the design has it.
            Revealing the one above is enough to check what was typed, and
            this one exists to be typed from memory. */}
        <div className="mt-[18px]">
          <TextField
            id="setup-password-confirm"
            type="password"
            label="Confirm password"
            autoComplete="new-password"
            maxLength={MAX_PASSWORD_LENGTH}
            placeholder="Type it again"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            error={diverged ? "Both passwords must match." : undefined}
          />
        </div>

        <div className="mt-6">
          <SubmitButton pending={pending} pendingLabel="Saving…" disabled={!ready}>
            Continue
          </SubmitButton>
        </div>
      </form>

      <InfoNote>This setup link works once, for 30 minutes.</InfoNote>
    </>
  );
}
