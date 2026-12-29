import { forwardRef } from "react";
import { useI18n } from "../../i18n/useAdminI18n";
import { ERROR_TEXT, LABEL_ROW } from "../auth/field-styles";
import { TextField } from "../auth/TextField";
import { CodeInput } from "./CodeInput";

/**
 * The code a credential change asks for, either way it can be given.
 *
 * Six digits from the app, or a recovery code when the phone is somewhere
 * else — the server decides which by shape, so one field covers both and the
 * page only has to swap the input. Every dialog on the Account page needs
 * exactly this, except the last step of moving to a new phone: that one is
 * asking the new app to prove it has the secret, and a recovery code proves
 * nothing about a phone.
 */
export type RecoverySwitch = { using: boolean; onToggle: () => void };

export const CodeField = forwardRef<
  HTMLInputElement,
  {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    onComplete?: ((value: string) => void) | undefined;
    error?: string | null;
    /** Null hides the switch, for the step where only the app will do. */
    recovery: RecoverySwitch | null;
    disabled?: boolean;
  }
>(function CodeField({ id, label, value, onChange, onComplete, error, recovery, disabled }, ref) {
  const { t } = useI18n();
  const words = t.admin.account.codeField;

  const messageId = `${id}-message`;
  const usingRecovery = recovery?.using ?? false;

  const toggle = recovery && (
    <button
      type="button"
      onClick={recovery.onToggle}
      className="text-[13px] font-normal text-muted transition-colors duration-200 hover:text-ink"
    >
      {usingRecovery ? words.useApp : words.useRecovery}
    </button>
  );

  if (usingRecovery) {
    return (
      <TextField
        id={id}
        ref={ref}
        label={words.recoveryLabel}
        labelAction={toggle}
        autoComplete="off"
        spellCheck={false}
        placeholder={words.recoveryPlaceholder}
        maxLength={9}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        error={error ?? undefined}
      />
    );
  }

  return (
    <div>
      <div className={LABEL_ROW}>
        <label htmlFor={id}>{label}</label>
        {toggle}
      </div>

      <CodeInput
        id={id}
        ref={ref}
        size="dialog"
        label={label}
        value={value}
        onChange={onChange}
        onComplete={onComplete ?? (() => undefined)}
        invalid={error != null}
        describedBy={messageId}
      />

      {/* Always present, so a refusal does not shove the button down the
          dialog under the thumb already reaching for it. */}
      <p id={messageId} role="alert" className={`${ERROR_TEXT} min-h-5`}>
        {error}
      </p>
    </div>
  );
});
