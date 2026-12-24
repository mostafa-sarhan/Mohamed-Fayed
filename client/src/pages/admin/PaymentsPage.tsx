import { useRef } from "react";
import { monthName } from "../../features/admin/format-date";
import { formatEgp } from "../../features/admin/money";
import { PAYMENT_TABS } from "../../features/admin/overview.api";
import { usePaymentList } from "../../features/admin/usePaymentList";
import { useI18n } from "../../i18n/useI18n";
import { PaymentRows } from "./PaymentRows";

/**
 * Every payment, as a list.
 *
 * The same information the Overview strip draws, with the names on it. It is
 * a record and not a queue: there is nothing here that approves or refuses a
 * transfer, and no button that looks as though it might. That arrives with
 * the payment stage; the last column is left for it.
 */
export function PaymentsPage() {
  const { t, locale } = useI18n();
  const words = t.admin.payments;
  const numbers = new Intl.NumberFormat(locale);

  const list = usePaymentList();
  const searchBox = useRef<HTMLInputElement>(null);

  const month = list.result?.month;
  const counts = list.result?.counts;

  return (
    <div className="pt-4 nav:pt-5">
      <div>
        <h1
          tabIndex={-1}
          className="m-0 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none rtl:tracking-normal"
        >
          {words.title}
        </h1>

        {/* Holds its height while the first answer is on its way. */}
        <p className="mt-2 min-h-5 text-[14px] text-muted">
          {month === undefined
            ? "\u00A0"
            : words.subtitle(
                formatEgp(month.takenCents, t.admin.common, month.currency),
                monthName(todayInBrowser(), locale),
                words.payments(month.count),
              )}
        </p>
      </div>

      {/* -- the search, and the tabs ------------------------------------- */}
      <div className="mt-5 flex flex-col-reverse gap-3 nav:mt-6 nav:flex-row nav:items-center nav:justify-between">
        <div
          role="tablist"
          aria-label={words.title}
          className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 nav:mx-0 nav:gap-1 nav:rounded-full nav:bg-chip nav:p-1 nav:px-1"
        >
          {PAYMENT_TABS.map((name) => {
            const chosen = list.tab === name;
            return (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={chosen}
                onClick={() => {
                  list.setTab(name);
                }}
                className={[
                  "inline-flex h-11 flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13.5px] font-semibold",
                  "transition-colors duration-200 nav:h-[34px] nav:px-3.5",
                  chosen
                    ? "bg-ink text-surface shadow-none nav:bg-surface nav:text-ink nav:shadow-[0_1px_2px_var(--ring)]"
                    : "bg-surface text-muted shadow-[inset_0_0_0_1px_var(--line)] hover:text-ink nav:bg-transparent nav:shadow-none",
                ].join(" ")}
              >
                {words.tabs[name]}
                <span className={chosen ? "opacity-70" : "opacity-60"}>
                  {counts === undefined ? "" : numbers.format(counts[name])}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative flex-none nav:w-[300px]">
          <svg
            width="15"
            height="15"
            viewBox="0 0 20 20"
            aria-hidden="true"
            className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-muted"
          >
            <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="m13.2 13.2 3.3 3.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>

          <input
            ref={searchBox}
            type="search"
            value={list.typed}
            onChange={(event) => {
              list.setTyped(event.target.value);
            }}
            aria-label={words.search}
            placeholder={words.search}
            // 16px on a phone: anything smaller and Safari zooms the page in
            // when the field is focused, which cannot be zoomed back out.
            className="h-12 w-full rounded-full border border-line bg-surface ps-11 pe-4 text-[16px] text-ink outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted focus:border-ink focus:shadow-[0_0_0_3px_var(--ring)] nav:h-[42px] nav:text-[14px]"
          />
        </div>
      </div>

      <PaymentRows list={list} />
    </div>
  );
}

/**
 * Today, as a plain date, for naming the month in the line under the title.
 *
 * The browser's own date rather than the server's: the server sends the
 * month's total but not the month's name, and the two only disagree for the
 * two hours a year when the owner's device is in a different month from
 * Cairo — a window in which the total is the thing that matters and is right.
 */
function todayInBrowser(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
