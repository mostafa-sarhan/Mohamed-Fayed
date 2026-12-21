import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { borderClass, ERROR_TEXT, HINT, INPUT_CLASSES, LABEL_ROW } from "./field-styles";

export type PasswordFieldProps = {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  labelAction?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className" | "type">;

/**
 * A password input with a Show/Hide button.
 *
 * The button is `aria-pressed` rather than a checkbox, and `aria-controls`
 * ties it to the field, so a screen reader announces what it toggles and
 * whether it is on. It stays a `button` with `tabIndex` in the normal flow:
 * someone typing a long password on a phone keyboard needs to reach it.
 */
export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(function PasswordField(
  { id, label, error, hint, labelAction, ...input },
  ref,
) {
  const [visible, setVisible] = useState(false);

  const invalid = error !== undefined;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  // The error replaces the hint rather than stacking under it: once the rule
  // has been broken, repeating it above the complaint says the same thing
  // twice and doubles what a screen reader reads out.
  const showHint = hint !== undefined && !error;
  const describedBy = [showHint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");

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
          className={`${INPUT_CLASSES} ${borderClass(invalid)} pr-[72px]`}
        />

        <button
          type="button"
          onClick={() => setVisible((shown) => !shown)}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute right-1.5 top-1.5 h-10 rounded-[10px] border-0 bg-transparent px-3 text-[13px] font-semibold text-muted transition-[background-color,color] duration-200 hover:bg-chip hover:text-ink"
        >
          {visible ? "Hide" : "Show"}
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
