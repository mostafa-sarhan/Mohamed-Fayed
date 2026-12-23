import { useI18n } from "../../i18n/useI18n";

/** The "or" rule between the Google button and the email form. */
export function OrDivider() {
  const { t } = useI18n();

  return (
    <div className="my-6 flex items-center gap-3.5 text-[13px] text-muted before:h-px before:flex-1 before:bg-line before:content-[''] after:h-px after:flex-1 after:bg-line after:content-['']">
      {t.auth.or}
    </div>
  );
}
