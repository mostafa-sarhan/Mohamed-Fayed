import { useState } from "react";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { TextField } from "../../components/auth/TextField";
import { amountOf, parseEgp } from "../../features/admin/money";
import { postGrantAccess, type StudentDetail } from "../../features/admin/students.api";
import { useI18n } from "../../i18n/useAdminI18n";
import { useStudentAction } from "./useStudentAction";

type Method = "INSTAPAY" | "FREE";

/**
 * How this student got access.
 *
 * Two answers, and they are genuinely different events rather than one event
 * with an optional amount: a transfer creates a payment record with a
 * reference that must never be entered twice, and a free grant creates none
 * at all. Keeping them apart here is what keeps them apart in the database.
 */
export function GrantAccessDialog({
  student,
  onClose,
  onDone,
  onClash,
}: {
  student: StudentDetail;
  onClose: () => void;
  onDone: (updated: StudentDetail, said: string) => void;
  onClash: (said: string) => void;
}) {
  const { t } = useI18n();
  const words = t.admin.students.grant;

  const [method, setMethod] = useState<Method>("INSTAPAY");

  /*
   * The amount starts at the course price, which is what it nearly always
   * is. It is a starting point and not a default the owner has to notice:
   * the field is ordinary and typing over it costs nothing. A price of zero
   * means "not set yet", so that one starts empty.
   */
  const [amount, setAmount] = useState(() =>
    student.course === null || student.course.priceCents <= 0
      ? ""
      : amountOf(student.course.priceCents),
  );
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [moneyProblem, setMoneyProblem] = useState<string | undefined>(undefined);

  const action = useStudentAction({ studentName: student.name, onDone, onClash });

  function submit(event: React.FormEvent): void {
    event.preventDefault();

    if (method === "FREE") {
      void action.run(
        () =>
          postGrantAccess(student.id, {
            method: "FREE",
            ...(note.trim() === "" ? {} : { note: note.trim() }),
          }),
        words.done(student.name),
      );
      return;
    }

    // Parsed here and sent as whole piastres, so the only number crossing the
    // wire is an integer. See `money.ts` for why this is not `* 100`.
    const money = parseEgp(amount);
    if ("problem" in money) {
      setMoneyProblem(words.money[money.problem]);
      return;
    }

    setMoneyProblem(undefined);
    void action.run(
      () =>
        postGrantAccess(student.id, {
          method: "INSTAPAY",
          amountCents: money.piastres,
          reference: reference.trim(),
          ...(note.trim() === "" ? {} : { note: note.trim() }),
        }),
      words.done(student.name),
    );
  }

  const ready =
    method === "FREE" || (amount.trim().length > 0 && reference.trim().length >= 4);

  return (
    <Dialog
      title={words.title(student.name)}
      onClose={onClose}
      footer={
        <>
          <DialogSecondary onClick={onClose}>{t.admin.common.cancel}</DialogSecondary>
          <DialogPrimary
            form="grant-access"
            pending={action.pending}
            pendingLabel={words.pending}
            disabled={!ready}
          >
            {words.submit}
          </DialogPrimary>
        </>
      }
    >
      <form id="grant-access" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-2 p-0 text-[13.5px] font-medium text-ink">
            {words.how}
          </legend>

          <div className="flex flex-col gap-2">
            <MethodChoice
              name="grant-method"
              value="INSTAPAY"
              chosen={method === "INSTAPAY"}
              onChoose={setMethod}
              label={words.instapay}
              hint={words.instapayHint}
            />
            <MethodChoice
              name="grant-method"
              value="FREE"
              chosen={method === "FREE"}
              onChoose={setMethod}
              label={words.free}
              hint={words.freeHint}
            />
          </div>
        </fieldset>

        {method === "INSTAPAY" ? (
          <>
            <TextField
              id="grant-amount"
              label={words.amount}
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              placeholder={words.amountPlaceholder}
              error={moneyProblem}
              onChange={(event) => {
                setAmount(event.target.value);
                setMoneyProblem(undefined);
              }}
            />

            <TextField
              id="grant-reference"
              label={words.reference}
              autoComplete="off"
              value={reference}
              placeholder={words.referencePlaceholder}
              onChange={(event) => {
                setReference(event.target.value);
              }}
            />
          </>
        ) : (
          <TextField
            id="grant-note"
            label={words.note}
            autoComplete="off"
            value={note}
            placeholder={words.notePlaceholder}
            maxLength={500}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
        )}

        {action.problem !== null && (
          <p role="alert" className="m-0 text-[13px] text-danger">
            {action.problem}
          </p>
        )}
      </form>
    </Dialog>
  );
}

/** One of the two answers, drawn as a card rather than a bare radio. */
function MethodChoice({
  name,
  value,
  chosen,
  onChoose,
  label,
  hint,
}: {
  name: string;
  value: Method;
  chosen: boolean;
  onChoose: (next: Method) => void;
  label: string;
  hint: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-[14px] px-3.5 py-3 transition-colors duration-200 ${
        chosen ? "bg-soft shadow-[inset_0_0_0_1.5px_var(--ink)]" : "shadow-[inset_0_0_0_1px_var(--line)]"
      }`}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={chosen}
        onChange={() => {
          onChoose(value);
        }}
        className="mt-0.5 h-4 w-4 flex-none accent-[var(--ink)]"
      />
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold text-ink">{label}</span>
        <span className="mt-0.5 block text-[13px] text-muted">{hint}</span>
      </span>
    </label>
  );
}
