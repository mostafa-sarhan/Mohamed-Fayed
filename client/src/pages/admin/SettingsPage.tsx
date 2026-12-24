import { PriceCard } from "./PriceCard";

/**
 * How the site behaves.
 *
 * The price card is here because the price is a setting and not a page of its
 * own: everything else on this screen — WhatsApp, InstaPay, the social links,
 * whether sign-ups are open — comes in the next stage and sits beside it.
 */
export function SettingsPage() {
  return (
    <div className="pt-4 nav:pt-5">
      <h1
        tabIndex={-1}
        className="m-0 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none"
      >
        Settings
      </h1>
      <p className="mt-2 max-w-[62ch] text-[14px] text-muted">
        Price, launch offer, contact details and payment.
      </p>

      <div className="mt-5 grid max-w-[720px] gap-4 nav:mt-6">
        <PriceCard />
      </div>
    </div>
  );
}
