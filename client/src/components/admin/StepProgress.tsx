import { useI18n } from "../../i18n/useAdminI18n";

const TOTAL = 3;

/**
 * "Step 2 of 3", with the bars from the design.
 *
 * The bars are `aria-hidden` and the words carry the meaning, so a screen
 * reader hears the position once rather than meeting three unexplained
 * decorations next to a sentence that already says it.
 */
export function StepProgress({ step }: { step: number }) {
  const { t, locale } = useI18n();
  const numbers = new Intl.NumberFormat(locale);

  return (
    <div className="mb-5 flex items-center gap-3 text-[13px] font-medium text-muted">
      <div aria-hidden="true" className="flex gap-1.5">
        {Array.from({ length: TOTAL }, (_, index) => (
          <i
            key={index}
            className={`h-1 w-7 rounded-[4px] ${index < step ? "bg-ink" : "bg-line"}`}
          />
        ))}
      </div>
      <span>{t.admin.door.setup.step(numbers.format(step), numbers.format(TOTAL))}</span>
    </div>
  );
}
