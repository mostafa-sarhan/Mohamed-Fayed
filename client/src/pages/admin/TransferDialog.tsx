import { useState } from "react";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { describeAccountError } from "../../features/admin/account-errors";
import { formatEgp } from "../../features/admin/money";
import { approveTransfer, refuseTransfer, type PaymentRow } from "../../features/admin/overview.api";
import { useI18n } from "../../i18n/useAdminI18n";
import { ApiError } from "../../lib/http";

export type Decision = "open" | "refuse";

/**
 * The owner's answer about one transfer, asked once more before it counts.
 *
 * Both answers send the student an email and neither can be taken back from
 * here, so the amount and the order number are in front of him when he gives
 * it: they are what he has just compared with his bank and his WhatsApp.
 */
export function TransferDialog({
  payment,
  decision,
  onClose,
  onDone,
}: {
  payment: PaymentRow;
  decision: Decision;
  onClose: () => void;
  /** With what to say about it on the page underneath. */
  onDone: (said: string) => void;
}) {
  const { t } = useI18n();
  const words = t.admin.payments.review;
  const opening = decision === "open";

  const [reason, setReason] = useState<string>(words.reasonDefault);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(): Promise<void> {
    setPending(true);
    setProblem(null);
    try {
      if (opening) await approveTransfer(payment.id);
      else await refuseTransfer(payment.id, reason.trim());
      onDone(opening ? words.opened(payment.email) : words.refused(payment.email));
    } catch (thrown) {
      // Answered in another tab. The list is what needs to change.
      if (thrown instanceof ApiError && thrown.code === "ALREADY_REVIEWED") {
        onDone(words.alreadyDone);
        return;
      }
      setProblem(describeAccountError(thrown, t.admin.errors).message);
      setPending(false);
    }
  }

  const money = formatEgp(payment.amountCents, t.admin.common, payment.currency);

  return (
    <Dialog
      title={opening ? words.openTitle(money) : words.refuseTitle}
      onClose={onClose}
      footer={
        <>
          <DialogSecondary onClick={onClose}>{t.admin.common.cancel}</DialogSecondary>
          <DialogPrimary
            form="review-transfer"
            tone={opening ? "accent" : "danger"}
            pending={pending}
            pendingLabel={words.working}
            disabled={!opening && reason.trim().length < 3}
          >
            {opening ? words.openYes : words.refuseYes}
          </DialogPrimary>
        </>
      }
    >
      <form
        id="review-transfer"
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className="m-0 rounded-xl bg-soft px-4 py-3 text-[14px] text-ink">
          <bdi dir="ltr" className="block truncate text-start font-semibold">
            {payment.email}
          </bdi>
          <span className="mt-0.5 block text-muted">
            {words.order} <bdi>{String(payment.orderNumber)}</bdi>
            {" \u00b7 "}
            {money}
          </span>
        </p>
        <p className="m-0 text-[14px] leading-relaxed text-muted">
          {opening ? words.openBody : words.refuseBody}
        </p>

        {opening ? null : (
          <label className="grid gap-1.5 text-[13.5px] font-medium text-ink">
            {words.reason}
            <textarea
              value={reason}
              rows={3}
              maxLength={300}
              onChange={(event) => setReason(event.target.value)}
              className="w-full resize-none rounded-[14px] border border-field bg-surface px-3.5 py-3 text-[16px] font-normal leading-[1.5] text-ink outline-none focus:border-ink focus:shadow-[0_0_0_3px_var(--ring)] nav:text-[14px]"
            />
          </label>
        )}

        {problem === null ? null : (
          <p role="alert" className="m-0 text-[13px] text-danger">
            {problem}
          </p>
        )}
      </form>
    </Dialog>
  );
}
