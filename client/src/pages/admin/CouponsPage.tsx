import { useState } from "react";
import { formatEgp } from "../../features/admin/money";
import { couponState, type Coupon, type CouponState } from "../../features/admin/pricing.api";
import { useCoupons } from "../../features/admin/useCoupons";
import { Tag } from "../../components/admin/StatusTag";
import { NewCouponDialog } from "./NewCouponDialog";

const STATE_LABEL: Record<CouponState, string> = {
  active: "Active",
  paused: "Paused",
  "used-up": "Used up",
  ended: "Ended",
};

/**
 * The discount codes.
 *
 * A coupon is never deleted here, and there is no button that would: the
 * switch at the end of each row turns one off. A code is part of the record
 * of what a student was charged and why, so removing it would turn every
 * payment behind it into an amount nobody can explain.
 */
export function CouponsPage() {
  const { coupons, currentPriceCents, problem, busyId, add, setActive } = useCoupons();
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div className="pt-4 nav:pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1
            tabIndex={-1}
            className="m-0 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none"
          >
            Coupons
          </h1>

          {/*
            Holds its height while the first answer is on its way, so the
            table below does not jump down the page when the price lands.
          */}
          <p className="mt-2 min-h-5 max-w-[62ch] text-[14px] text-muted">
            {currentPriceCents === null
              ? "\u00A0"
              : `Taken off the current price, ${formatEgp(currentPriceCents)}. Change the price in Settings.`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setDialogOpen(true)}
          disabled={currentPriceCents === null}
          className="inline-flex h-11 flex-none items-center rounded-full bg-ink px-5 text-[13px] font-semibold text-bg transition-opacity duration-200 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50 nav:h-[38px]"
        >
          New coupon
        </button>
      </div>

      {problem === null ? null : (
        <p role="alert" className="mt-4 text-[14px] text-danger">
          {problem}
        </p>
      )}

      <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-surface nav:mt-6">
        {coupons === null ? (
          <p className="px-5 py-8 text-[14px] text-muted">Loading…</p>
        ) : coupons.length === 0 ? (
          <p className="px-5 py-8 text-[14px] text-muted">
            No coupons yet. A coupon comes off whatever the course costs at the time.
          </p>
        ) : (
          <>
            {/* The table, from the breakpoint where seven columns fit. */}
            <table className="hidden w-full border-collapse text-left text-[14px] nav:table">
              <thead>
                <tr className="border-b border-line text-[13px] text-muted">
                  <th scope="col" className="px-5 py-3 font-normal">Code</th>
                  <th scope="col" className="px-5 py-3 font-normal">Discount</th>
                  <th scope="col" className="px-5 py-3 font-normal">Student pays</th>
                  <th scope="col" className="px-5 py-3 font-normal">Used</th>
                  <th scope="col" className="px-5 py-3 font-normal">Ends</th>
                  <th scope="col" className="px-5 py-3 font-normal">Status</th>
                  <th scope="col" className="px-5 py-3 font-normal">
                    <span className="sr-only">On or off</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {coupons.map((coupon) => (
                  <tr key={coupon.id} className="border-b border-line last:border-b-0">
                    <td className="px-5 py-4">
                      <code className="rounded-md bg-chip px-2 py-1 text-[13px] font-semibold tracking-wide text-ink">
                        {coupon.code}
                      </code>
                    </td>
                    <td className="px-5 py-4 text-ink">{discountOf(coupon)}</td>
                    <td className="px-5 py-4 font-semibold text-ink">
                      {formatEgp(coupon.payCents)}
                    </td>
                    <td className="px-5 py-4 text-ink">
                      <Used coupon={coupon} />
                    </td>
                    <td className="px-5 py-4 text-ink">{endsOf(coupon)}</td>
                    <td className="px-5 py-4">
                      <StateChip state={couponState(coupon)} />
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Switch coupon={coupon} busy={busyId === coupon.id} onChange={setActive} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Below it, one card per coupon — the same facts, stacked. */}
            <ul className="m-0 list-none p-0 nav:hidden">
              {coupons.map((coupon) => (
                <li key={coupon.id} className="border-b border-line p-5 last:border-b-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <code className="rounded-md bg-chip px-2 py-1 text-[13px] font-semibold tracking-wide text-ink">
                        {coupon.code}
                      </code>
                      <p className="mt-2 text-[14px] font-semibold text-ink">
                        {formatEgp(coupon.payCents)}{" "}
                        <span className="font-normal text-muted">({discountOf(coupon)})</span>
                      </p>
                    </div>
                    <Switch coupon={coupon} busy={busyId === coupon.id} onChange={setActive} />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
                    <StateChip state={couponState(coupon)} />
                    <span>
                      <Used coupon={coupon} /> used
                    </span>
                    <span>{endsOf(coupon)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {dialogOpen && currentPriceCents !== null ? (
        <NewCouponDialog
          currentPriceCents={currentPriceCents}
          currency="EGP"
          onClose={() => setDialogOpen(false)}
          onDone={add}
        />
      ) : null}
    </div>
  );
}

function discountOf(coupon: Coupon): string {
  if (coupon.percentOff !== null) return `${String(coupon.percentOff)}%`;
  if (coupon.amountCents !== null) return formatEgp(coupon.amountCents);
  return "—";
}

function endsOf(coupon: Coupon): string {
  if (coupon.endsAt === null) return "No end date";
  return new Date(coupon.endsAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** "12 of 50" with a bar, or just the count when there is no limit. */
function Used({ coupon }: { coupon: Coupon }) {
  if (coupon.maxUses === null) return <>{coupon.uses}</>;

  const share = Math.min(1, coupon.uses / coupon.maxUses);
  return (
    <span className="inline-flex items-center gap-2">
      <span>
        {coupon.uses} of {coupon.maxUses}
      </span>
      {/*
        Decoration: the numbers beside it already say this, so the bar is
        hidden from screen readers rather than read out as a second, vaguer
        version of the same fact.
      */}
      <span aria-hidden="true" className="h-1 w-14 overflow-hidden rounded-full bg-line">
        <span
          className="block h-full rounded-full bg-ink"
          style={{ width: `${String(share * 100)}%` }}
        />
      </span>
    </span>
  );
}

/**
 * A dot and a word, never colour alone — the dashboard's own tag, so a
 * coupon's state looks like a student's and reads the same way.
 */
function StateChip({ state }: { state: CouponState }) {
  return <Tag tone={state === "active" ? "ok" : "muted"}>{STATE_LABEL[state]}</Tag>;
}

/**
 * On or off.
 *
 * A real `role="switch"`, so it announces its state and answers the space
 * bar. The label names the coupon rather than saying "switch", because a
 * screen reader reading seven identical switches tells you nothing.
 *
 * Nothing at all for a coupon that has ended or been used up, as the design
 * has it: a switch that cannot change what happens is a control that lies.
 * Turning one of those back on would still leave it refusing every student,
 * because the date and the limit are checked on their own.
 */
function Switch({
  coupon,
  busy,
  onChange,
}: {
  coupon: Coupon;
  busy: boolean;
  onChange: (id: string, isActive: boolean) => Promise<void>;
}) {
  const state = couponState(coupon);
  if (state === "ended" || state === "used-up") return null;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={coupon.isActive}
      aria-label={`${coupon.code} is on`}
      disabled={busy}
      onClick={() => void onChange(coupon.id, !coupon.isActive)}
      className={`relative inline-flex h-6 w-11 flex-none items-center rounded-full transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50 ${
        coupon.isActive ? "bg-ink" : "bg-line"
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute h-[18px] w-[18px] rounded-full bg-surface transition-[inset-inline-start] duration-200 ${
          coupon.isActive ? "start-[23px]" : "start-[3px]"
        }`}
      />
    </button>
  );
}
