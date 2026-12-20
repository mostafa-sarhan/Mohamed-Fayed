import { useId, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className"> & {
  label: string;
  /** Helper text under the field. Replaced by `error` when there is one. */
  help?: string;
  error?: string;
};

/** Label, input and one line of help or error — the only form control we need. */
export function Field({ label, help, error, ...input }: Props) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? help;
  const invalid = error !== undefined;

  return (
    <div className={`fy-field${invalid ? " is-invalid" : ""}`}>
      <label className="fy-field__label" htmlFor={id}>
        {label}
      </label>
      <input
        {...input}
        id={id}
        className="fy-field__input"
        aria-invalid={invalid || undefined}
        aria-describedby={message === undefined ? undefined : messageId}
      />
      {message !== undefined && (
        <p className="fy-field__help" id={messageId} {...(invalid ? { role: "alert" } : {})}>
          {message}
        </p>
      )}
    </div>
  );
}
