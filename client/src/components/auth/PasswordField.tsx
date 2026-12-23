import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { useI18n } from "../../i18n/useI18n";
import { borderClass, ERROR_TEXT, HINT, INPUT_CLASSES, LABEL_ROW } from "./field-styles";

export type PasswordFieldProps = {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  labelAction?: ReactNode;
  /** Id of something else that describes the field, such as a rule list. */
  describes?: string | undefined;
} & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "id" | "className" | "type" | "aria-describedby"
>;

/**
 * A password input with a Show/Hide button.
 *
 * The button is `aria-pressed` rather than a checkbox, and `aria-controls`
 * ties it to the field, so a screen reader announces what it toggles and
 * whether it is on. It stays a `button` with `tabIndex` in the normal flow:
 * someone typing a long password on a phone keyboard needs to reach it.
 */
export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(function PasswordField(
  { id, label, error, hint, labelAction, describes, ...input },
  ref,
) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  const invalid = error !== undefined;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  // The error replaces the hint rather than stacking under it: once the rule
  // has been broken, repeating it above the complaint says the same thing
  // twice and doubles what a screen reader reads out.
  const showHint = hint !== undefined && !error;
  // `describes` is joined in rather than passed through as aria-describedby:
  // the attribute is set below, after the spread, so anything handed in that
  // way would be silently dropped — and with it the error the field writes
  // itself.
  const describedBy = [showHint ? hintId : null, error ? errorId : null, describes ?? null]
    .filter(Boolean)
    .join(" ");

  return (
    <div>
      <div className={LABEL_ROW}>
        <label htmlFor={id}>{label}</label>
        {labelAction}
      </div>

      <div className="relative">
        <input
          {...input}
          id={id}
          ref={ref}
          type={visible ? "text" : "password"}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy || undefined}
          className={`${INPUT_CLASSES} ${borderClass(invalid)} pe-[72px]`}
        />

        <button
          type="button"
          onClick={() => setVisible((shown) => !shown)}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute end-1.5 top-1.5 h-10 rounded-[10px] border-0 bg-transparent px-3 text-[13px] font-semibold text-muted transition-[background-color,color] duration-200 hover:bg-chip hover:text-ink"
        >
          {visible ? t.common.hide : t.common.show}
        </button>
      </div>

      {showHint ? (
        <p id={hintId} className={HINT}>
          {hint}
        </p>
      ) : null}

      {error ? (
        <p id={errorId} className={ERROR_TEXT}>
          {error}
        </p>
      ) : null}
    </div>
  );
});
