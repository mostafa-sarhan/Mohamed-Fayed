import { useState } from "react";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { TextField } from "../../components/auth/TextField";
import { ApiError } from "../../lib/http";
import { formatEgp, parseEgp } from "../../features/admin/money";
import { previewOf } from "../../features/admin/coupon-preview";
import type { NewCoupon } from "../../features/admin/pricing.api";

import type { CouponKind } from "../../features/admin/coupon-preview";

type Kind = CouponKind;

/**
 * A new discount code.
 *
 * Everything in here is checked twice: once as the owner types, so a mistake
 * is caught before the dialog closes, and once on the server, which is the
 * check that counts. The field messages are the point of the first — "A code
 * is letters and digits" said next to the box is worth more than the same
 * sentence in a toast after the dialog has gone.
 */
export function NewCouponDialog({
  currentPriceCents,
  currency,
  onClose,
  onDone,
}: {
  /** What a student pays today, for the live preview underneath. */
  currentPriceCents: number;
  currency: string;
  onClose: () => void;
  onDone: (coupon: NewCoupon) => Promise<void>;
}) {
  const [kind, setKind] = useState<Kind>("percent");
  const [code, setCode] = useState("");
  const [percent, setPercent] = useState("10");
  const [amount, setAmount] = useState("");
  const [limit, setLimit] = useState("");
  const [endsOn, setEndsOn] = useState("");

  const [problem, setProblem] = useState<string | null>(null);
  const [codeProblem, setCodeProblem] = useState<string | undefined>(undefined);
  const [valueProblem, setValueProblem] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);

  /*
   * What a student would pay, worked out as the owner types.
   *
   * The same two rules as the server — off the current price, rounded up to
   * a whole pound — because a preview that disagreed with the real quote by
   * a pound would be worse than no preview at all. The server is still the
   * one that decides; this only has to tell the truth about what it will say.
   */
  const preview = previewOf(kind, percent, amount, currentPriceCents);

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setProblem(null);
    setCodeProblem(undefined);
    setValueProblem(undefined);

    const cleanCode = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/u.test(cleanCode)) {
      setCodeProblem("A code is 3 to 20 letters and digits, with no spaces.");
      return;
    }

    let percentOff: number | null = null;
    let amountPounds: number | null = null;

    if (kind === "percent") {
      const asNumber = Number(percent.trim());
      if (!Number.isInteger(asNumber) || asNumber < 1 || asNumber > 99) {
        setValueProblem("A percentage between 1 and 99.");
        return;
      }
      percentOff = asNumber;
    } else {
      const parsed = parseEgp(amount);
      if (!("piastres" in parsed)) {
        setValueProblem("Enter an amount, like 500.");
        return;
      }
      if (parsed.piastres % 100 !== 0) {
        setValueProblem("A whole number of pounds.");
        return;
      }
      amountPounds = parsed.piastres / 100;
    }

    let maxUses: number | null = null;
    if (limit.trim() !== "") {
      const asNumber = Number(limit.trim());
      if (!Number.isInteger(asNumber) || asNumber < 1) {
        setProblem("A limit is a whole number of uses, or leave it empty.");
        return;
      }
      maxUses = asNumber;
    }

    setPending(true);
    try {
      await onDone({
        code: cleanCode,
        percentOff,
        amountPounds,
        maxUses,
        endsOn: endsOn.trim() === "" ? null : endsOn.trim(),
      });
      onClose();
    } catch (thrown) {
      setPending(false);
      if (thrown instanceof ApiError && thrown.code === "COUPON_EXISTS") {
        setCodeProblem("There is already a coupon with that code.");
        return;
      }
      setProblem("That didn’t save. Try again.");
    }
  }

  return (
    <Dialog
      title="New coupon"
      onClose={onClose}
      dismissable={!pending}
      footer={
        <>
          <DialogPrimary form="new-coupon" pending={pending} pendingLabel="Saving…">
            Make the coupon
          </DialogPrimary>
          <DialogSecondary onClick={onClose} disabled={pending}>
            Cancel
          </DialogSecondary>
        </>
      }
    >
      <form id="new-coupon" onSubmit={(event) => void submit(event)} className="grid gap-4">
        <TextField
          id="coupon-code"
          label="Code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={codeProblem}
          autoComplete="off"
          spellCheck={false}
          hint="Letters and digits. Students may type it in any case."
        />

        {/* -- percentage or amount ---------------------------------------- */}
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-2 text-[13px] font-semibold text-ink">Discount</legend>

          <div className="flex gap-2" role="radiogroup" aria-label="Discount">
            {(["percent", "amount"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={kind === option}
                onClick={() => {
                  setKind(option);
                  setValueProblem(undefined);
                }}
                className={`h-10 flex-1 rounded-full px-4 text-[13px] font-semibold transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                  kind === option ? "bg-ink text-paper" : "bg-chip text-ink hover:bg-line"
                }`}
              >
                {option === "percent" ? "A percentage" : "An amount"}
              </button>
            ))}
          </div>

          <div className="mt-3">
            {kind === "percent" ? (
              <TextField
                id="coupon-percent"
                label="Percent off"
                value={percent}
                onChange={(event) => setPercent(event.target.value)}
                error={valueProblem}
                inputMode="numeric"
                autoComplete="off"
              />
            ) : (
              <TextField
                id="coupon-amount"
                label={`Amount off (${currency})`}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                error={valueProblem}
                inputMode="numeric"
                autoComplete="off"
              />
            )}
          </div>

          {/*
            Holds its height whether or not there is a figure, so the fields
            below do not jump while the owner is typing in the one above.
          */}
          <p className="mt-2 min-h-5 text-[13px] text-muted">
            {preview === null
              ? "\u00A0"
              : `A student pays ${formatEgp(preview, currency)} instead of ${formatEgp(
                  currentPriceCents,
                  currency,
                )}.`}
          </p>
        </fieldset>

        <TextField
          id="coupon-limit"
          label="Limit (optional)"
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          hint="How many times it may be used. Empty means no limit."
        />

        <label className="grid gap-1.5">
          <span className="text-[13px] font-semibold text-ink">Last day (optional)</span>
          <input
            type="date"
            value={endsOn}
            onChange={(event) => setEndsOn(event.target.value)}
            className="h-11 rounded-xl border border-line bg-paper px-3 text-[14px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />
          <span className="text-[13px] text-muted">It works all through that day, Cairo time.</span>
        </label>

        {problem === null ? null : (
          <p role="alert" className="m-0 text-[13px] text-danger">
            {problem}
          </p>
        )}
      </form>
    </Dialog>
  );
}
