import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { borderClass, ERROR_TEXT, HINT, INPUT_CLASSES, LABEL_ROW } from "./field-styles";

export type TextFieldProps = {
  id: string;
  label: string;
  /**
   * The message under the field. An empty string marks it invalid without
   * saying anything, which is how a banner can own the explanation while both
   * fields still look wrong.
   */
  error?: string | undefined;
  hint?: string | undefined;
  /** Extra content inside the error line, such as a way out of it. */
  errorAction?: ReactNode;
  /** Sits opposite the label, for a "Forgot password?" style link. */
  labelAction?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className">;

/**
 * A labelled input with its hint and error wired up for screen readers.
 *
 * `aria-describedby` points at whichever of the two exist, so the message is
 * read out with the field rather than being colour-only, and `aria-invalid`
 * says it is wrong without relying on the red border being seen.
 */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { id, label, error, hint, errorAction, labelAction, ...input },
  ref,
) {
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

      <input
        {...input}
        id={id}
        ref={ref}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy || undefined}
        className={`${INPUT_CLASSES} ${borderClass(invalid)}`}
      />

      {showHint ? (
        <p id={hintId} className={HINT}>
          {hint}
        </p>
      ) : null}

      {error ? (
        <p id={errorId} className={ERROR_TEXT}>
          {error} {errorAction}
        </p>
      ) : null}
    </div>
  );
});
