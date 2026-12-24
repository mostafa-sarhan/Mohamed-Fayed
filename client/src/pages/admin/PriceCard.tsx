import { useEffect, useState } from "react";
import { formatEgp } from "../../features/admin/money";
import { getPricing, putPricing, type Offer } from "../../features/admin/pricing.api";
import { describeAccountError } from "../../features/admin/account-errors";

/**
 * The price, and the launch offer.
 *
 * One place for it. The site, the coupons page and — when it exists — the
 * payment page all read what is set here, so there is no second number
 * anywhere that could disagree with this one.
 */
export function PriceCard() {
  const [offer, setOffer] = useState<Offer | null>(null);
  const [price, setPrice] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const [seats, setSeats] = useState("");
  const [offerIsOn, setOfferIsOn] = useState(false);

  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;

    void (async () => {
      try {
        const answer = await getPricing();
        if (!alive) return;
        setOffer(answer);
        setPrice(poundsOf(answer.fullPriceCents));
        setOfferIsOn(answer.offerIsRunning || answer.seatsTotal !== null);
        setOfferPrice(answer.offerIsRunning ? poundsOf(answer.priceCents) : "");
        setSeats(answer.seatsTotal === null ? "" : String(answer.seatsTotal));
      } catch (thrown) {
        if (alive) setProblem(describeAccountError(thrown).message ?? "Something went wrong.");
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  async function save(): Promise<void> {
    setProblem(null);
    setSaved(false);

    const pricePounds = Number(price.trim());
    if (!Number.isInteger(pricePounds) || pricePounds < 1) {
      setProblem("The full price is a whole number of pounds.");
      return;
    }

    let offerPricePounds: number | null = null;
    let offerSeats: number | null = null;

    if (offerIsOn) {
      offerPricePounds = Number(offerPrice.trim());
      offerSeats = Number(seats.trim());

      if (!Number.isInteger(offerPricePounds) || offerPricePounds < 1) {
        setProblem("The offer price is a whole number of pounds.");
        return;
      }
      if (offerPricePounds >= pricePounds) {
        setProblem("The offer price has to be lower than the full price.");
        return;
      }
      if (!Number.isInteger(offerSeats) || offerSeats < 1) {
        setProblem("An offer covers at least one place.");
        return;
      }
    }

    setSaving(true);
    try {
      const answer = await putPricing({ pricePounds, offerPricePounds, offerSeats, offerIsOn });
      setOffer(answer);
      setSaved(true);
    } catch (thrown) {
      setProblem(describeAccountError(thrown).message ?? "That didn’t save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="m-0 text-[17px] font-semibold text-ink">Price and launch offer</h2>
      <p className="mt-1.5 max-w-[62ch] text-[14px] text-muted">
        One place for the price. The site, the payment page and the coupons all read it from here.
      </p>

      <div className="mt-5 grid gap-4">
        <Field
          id="full-price"
          label="Full price"
          suffix="EGP"
          value={price}
          onChange={setPrice}
          disabled={offer === null}
        />

        <div className="flex items-start justify-between gap-4 rounded-xl bg-chip p-4">
          <div>
            <p className="m-0 text-[14px] font-semibold text-ink">Launch offer</p>
            <p className="mt-0.5 text-[13px] text-muted">
              Shows the green strip and the lower price.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={offerIsOn}
            aria-label="Launch offer"
            disabled={offer === null}
            onClick={() => setOfferIsOn((on) => !on)}
            className={`relative inline-flex h-6 w-11 flex-none items-center rounded-full transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50 ${
              offerIsOn ? "bg-ink" : "bg-line"
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute h-[18px] w-[18px] rounded-full bg-surface transition-[inset-inline-start] duration-200 ${
                offerIsOn ? "start-[23px]" : "start-[3px]"
              }`}
            />
          </button>
        </div>

        {offerIsOn ? (
          <div className="grid gap-4 nav:grid-cols-2">
            <Field
              id="offer-price"
              label="Offer price"
              suffix="EGP"
              value={offerPrice}
              onChange={setOfferPrice}
            />
            <Field
              id="offer-seats"
              label="For the first"
              suffix="students"
              value={seats}
              onChange={setSeats}
            />
          </div>
        ) : null}

        {/*
          What is actually being charged, which is not always what is typed
          above: when the launch places run out the full price comes back by
          itself, and the owner should be able to see that here rather than
          discover it from a student.
        */}
        <p className="min-h-5 text-[13px] text-muted">
          {offer === null
            ? "\u00A0"
            : offer.offerIsRunning
              ? `Students pay ${formatEgp(offer.priceCents, offer.currency)} — ${String(
                  offer.seatsLeft ?? 0,
                )} of ${String(offer.seatsTotal ?? 0)} places left.`
              : offer.seatsTotal === null
                ? `Students pay ${formatEgp(offer.priceCents, offer.currency)}.`
                : `The places are gone, so students pay ${formatEgp(
                    offer.priceCents,
                    offer.currency,
                  )} again.`}
        </p>

        {problem === null ? null : (
          <p role="alert" className="m-0 text-[13px] text-danger">
            {problem}
          </p>
        )}

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={offer === null || saving}
            onClick={() => void save()}
            className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-[13px] font-semibold text-bg transition-opacity duration-200 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50 nav:h-[38px]"
          >
            {saving ? "Saving…" : "Save"}
          </button>

          {/* Announced, not just coloured: the owner may not be looking here. */}
          <p role="status" className="m-0 min-h-5 text-[13px] text-ok">
            {saved && !saving ? "Saved." : "\u00A0"}
          </p>
        </div>
      </div>
    </section>
  );
}

/** Pounds, as a plain string for an input. Never a division of the piastres. */
function poundsOf(cents: number): string {
  return String(Math.round(cents / 100));
}

function Field({
  id,
  label,
  suffix,
  value,
  onChange,
  disabled = false,
}: {
  id: string;
  label: string;
  suffix: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  return (
    <label htmlFor={id} className="grid gap-1.5">
      <span className="flex items-baseline gap-2 text-[13px] font-semibold text-ink">
        {label} <em className="not-italic font-normal text-muted">{suffix}</em>
      </span>
      <input
        id={id}
        type="number"
        min={1}
        step={1}
        inputMode="numeric"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 rounded-xl border border-line bg-bg px-3 text-[14px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
      />
    </label>
  );
}
