import { forwardRef, type ChangeEvent } from "react";

const LENGTH = 6;

export type CodeInputProps = {
  id: string;
  /** What the person has typed so far: digits only, never longer than six. */
  value: string;
  onChange: (value: string) => void;
  /**
   * Fired once, the moment the sixth digit lands — by typing, by pasting, or
   * by the keyboard filling it in from a text message.
   */
  onComplete: (value: string) => void;
  label: string;
  invalid?: boolean;
  /** The id of the message under the field, when there is one. */
  describedBy?: string | undefined;
  autoFocus?: boolean;
  /**
   * How big to draw it.
   *
   * `page` fills the column, as the setup and sign-in screens have it, where
   * the code is the only thing being asked for. `dialog` is the design's
   * smaller box, left-aligned: inside a dialog the code is the third of
   * three fields, and six boxes stretched across the width would look like
   * the most important one.
   */
  size?: "page" | "dialog";
};

/**
 * Six boxes, one input.
 *
 * The boxes are decoration — `aria-hidden` spans — laid out in a grid with a
 * single real `<input>` stretched invisibly across them. Six separate inputs
 * is the usual way to draw this and it is wrong in every direction that
 * matters: a screen reader meets six unlabelled fields instead of one code,
 * pasting a code fills the first box with the whole thing or nothing, the
 * keyboard's "from Messages" suggestion has no single field to fill,
 * backspace needs hand-written cursor juggling, and selecting what you typed
 * is impossible. One input gets all of that from the browser for free.
 *
 * The real input is 16px even though nothing shows it, because iOS Safari
 * zooms the page when a focused field is under 16px and the zoom is the same
 * whether or not the text can be seen.
 */
export const CodeInput = forwardRef<HTMLInputElement, CodeInputProps>(function CodeInput(
  {
    id,
    value,
    onChange,
    onComplete,
    label,
    invalid = false,
    describedBy,
    autoFocus = false,
    size = "page",
  },
  ref,
) {
  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    // Anything that is not a digit is dropped rather than refused: a code
    // pasted out of an app often arrives with a space in the middle.
    const next = event.target.value.replaceAll(/\D/g, "").slice(0, LENGTH);
    if (next === value) return;

    onChange(next);

    // Exactly on the crossing, so one arrival at six digits is one submit.
    // Correcting a digit goes 6 → 5 → 6 and is a new attempt, which is right.
    if (next.length === LENGTH && value.length < LENGTH) onComplete(next);
  }

  // Where the caret is, and so which box wears the focus ring. Past the last
  // digit it stays on the sixth rather than disappearing.
  const active = Math.min(value.length, LENGTH - 1);

  const wide = size === "page";

  return (
    <div
      className={
        wide
          ? "group relative grid grid-cols-6 gap-2 nav:gap-2.5"
          : "group relative flex w-fit gap-2"
      }
    >
      {Array.from({ length: LENGTH }, (_, index) => {
        // The ring follows the caret, and only while the field has focus —
        // `group-focus-within`, because the thing with focus is the invisible
        // input stretched over all six boxes.
        const border = invalid
          ? "border-danger"
          : index === active
            ? "border-field group-focus-within:border-ink group-focus-within:shadow-[0_0_0_4px_var(--ring)]"
            : "border-field";

        return (
          <span
            key={index}
            aria-hidden="true"
            className={`grid place-items-center rounded-[14px] border bg-surface font-medium text-ink transition-[border-color,box-shadow] duration-200 ${
              wide ? "h-[58px] text-[24px] nav:h-16" : "h-[52px] w-11 text-[20px]"
            } ${border}`}
          >
            {value[index] ?? ""}
          </span>
        );
      })}

      <input
        id={id}
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        // Not `pattern`, which would only matter on a native form submit; the
        // digits-only filter above is what actually holds.
        maxLength={LENGTH}
        value={value}
        onChange={handleChange}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        autoFocus={autoFocus}
        className="absolute inset-0 h-full w-full cursor-text border-0 bg-transparent p-0 text-[16px] opacity-0 focus:outline-none"
      />
    </div>
  );
});
