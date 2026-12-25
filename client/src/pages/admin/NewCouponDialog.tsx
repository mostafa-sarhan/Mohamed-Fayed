import { useState } from "react";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { TextField } from "../../components/auth/TextField";
import { ApiError } from "../../lib/http";
import { formatEgp, parseEgp } from "../../features/admin/money";
import { previewOf } from "../../features/admin/coupon-preview";
import type { NewCoupon } from "../../features/admin/pricing.api";
import { useI18n } from "../../i18n/useAdminI18n";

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
  const { t } = useI18n();
  const words = t.admin.coupons.make;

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
      setCodeProblem(words.badCode);
      return;
    }

    let percentOff: number | null = null;
    let amountPounds: number | null = null;

    if (kind === "percent") {
      const asNumber = Number(percent.trim());
      if (!Number.isInteger(asNumber) || asNumber < 1 || asNumber > 99) {
        setValueProblem(words.badPercent);
        return;
      }
      percentOff = asNumber;
    } else {
      const parsed = parseEgp(amount);
      if (!("piastres" in parsed)) {
        setValueProblem(words.badAmount);
        return;
      }
      if (parsed.piastres % 100 !== 0) {
        setValueProblem(words.wholePounds);
        return;
      }
      amountPounds = parsed.piastres / 100;
    }

    let maxUses: number | null = null;
    if (limit.trim() !== "") {
      const asNumber = Number(limit.trim());
      if (!Number.isInteger(asNumber) || asNumber < 1) {
        setProblem(words.badLimit);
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
        setCodeProblem(words.exists);
        return;
      }
      setProblem(words.failed);
    }
  }

  return (
    <Dialog
      title={words.title}
      onClose={onClose}
      dismissable={!pending}
      footer={
        <>
          <DialogPrimary form="new-coupon" pending={pending} pendingLabel={words.pending}>
            {words.submit}
          </DialogPrimary>
          <DialogSecondary onClick={onClose} disabled={pending}>
            {t.admin.common.cancel}
          </DialogSecondary>
        </>
      }
    >
      <form id="new-coupon" onSubmit={(event) => void submit(event)} className="grid gap-4">
        <TextField
          id="coupon-code"
          label={words.code}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={codeProblem}
          autoComplete="off"
          spellCheck={false}
          hint={words.codeHint}
        />

        {/* -- percentage or amount ---------------------------------------- */}
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-2 text-[13px] font-semibold text-ink">{words.discount}</legend>

          <div className="flex gap-2" role="radiogroup" aria-label={words.discount}>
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
                {option === "percent" ? words.percentChoice : words.amountChoice}
              </button>
            ))}
          </div>

          <div className="mt-3">
            {kind === "percent" ? (
              <TextField
                id="coupon-percent"
                label={words.percent}
                value={percent}
                onChange={(event) => setPercent(event.target.value)}
                error={valueProblem}
                inputMode="numeric"
                autoComplete="off"
              />
            ) : (
              <TextField
                id="coupon-amount"
                label={words.amount(currency)}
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
              : words.preview(
                  formatEgp(preview, t.admin.common, currency),
                  formatEgp(currentPriceCents, t.admin.common, currency),
                )}
          </p>
        </fieldset>

        <TextField
          id="coupon-limit"
          label={words.limit}
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          hint={words.limitHint}
        />

        <label className="grid gap-1.5">
          <span className="text-[13px] font-semibold text-ink">{words.lastDay}</span>
          {/* A date input draws its own calendar, and it follows the
              document's language rather than needing one of ours. */}
          <input
            type="date"
            value={endsOn}
            onChange={(event) => setEndsOn(event.target.value)}
            className="h-11 rounded-xl border border-line bg-paper px-3 text-[14px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />
          <span className="text-[13px] text-muted">{words.lastDayHint}</span>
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
