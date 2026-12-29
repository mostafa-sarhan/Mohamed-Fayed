import { useI18n } from "../../i18n/useAdminI18n";

const MAX = 500;

/**
 * "Say why", on the actions that take something away.
 *
 * The owner is the only reader, which the label says out loud: without that,
 * a reason written for a student's eyes would be a different and more careful
 * sentence than the one that is actually useful in three months.
 */
export function ReasonField({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.students.reason;

  const left = MAX - value.length;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13.5px] font-medium text-ink">
        {words.label} <span className="font-normal text-muted">{words.onlyYou}</span>
      </label>

      <textarea
        id={id}
        value={value}
        maxLength={MAX}
        rows={3}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        placeholder={placeholder}
        className="w-full resize-none rounded-[14px] border border-field bg-surface px-3.5 py-3 text-[16px] leading-[1.45] text-ink outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted focus:border-ink focus:shadow-[0_0_0_3px_var(--ring)] nav:text-[14px]"
      />

      {/* Only once it is worth knowing: a counter that is always there is
          a counter nobody reads. */}
      {left <= 80 && (
        <p className="text-end text-[12px] text-muted" aria-live="polite">
          {words.left(new Intl.NumberFormat(locale).format(left))}
        </p>
      )}
    </div>
  );
}
