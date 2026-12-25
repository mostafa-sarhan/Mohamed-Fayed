import { useI18n } from "../../i18n/useAdminI18n";
import { ContactCards } from "./ContactCards";
import { PriceCard } from "./PriceCard";

/**
 * How the site behaves.
 *
 * The price card is here because the price is a setting and not a page of its
 * own, and the contact details sit beside it. Two save buttons rather than
 * one: the price and the contact details are different decisions, made at
 * different times, and a single Save would make changing a phone number feel
 * like republishing the price.
 */
export function SettingsPage() {
  const { t } = useI18n();
  const words = t.admin.settings;

  return (
    <div className="pt-4 nav:pt-5">
      <h1
        tabIndex={-1}
        className="m-0 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none rtl:tracking-normal"
      >
        {words.title}
      </h1>
      <p className="mt-2 max-w-[62ch] text-[14px] text-muted">{words.subtitle}</p>

      <div className="mt-5 grid max-w-[720px] gap-4 nav:mt-6">
        <PriceCard />
        <ContactCards />
      </div>
    </div>
  );
}
