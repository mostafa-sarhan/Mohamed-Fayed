/** Two choices side by side, one of them on: a language, or a screen. */
export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; lang?: string; warning?: string | undefined }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-none rounded-xl bg-chip p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          lang={option.lang}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-[9px] px-3.5 text-[14px] font-medium text-muted transition-colors duration-200 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-[0_1px_3px_var(--shadow)] nav:h-9"
        >
          {option.label}
          {option.warning === undefined ? null : (
            <span className="h-[7px] w-[7px] rounded-full bg-danger" title={option.warning}>
              <span className="sr-only">{option.warning}</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
