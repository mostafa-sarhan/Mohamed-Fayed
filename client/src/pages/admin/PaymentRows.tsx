import { useState } from "react";
import { Link } from "react-router-dom";
import { Spinner } from "../../components/auth/Spinner";
import { formatShortDay, formatMoment } from "../../features/admin/format-date";
import { formatEgp } from "../../features/admin/money";
import type { PaymentRow } from "../../features/admin/overview.api";
import type { usePaymentList } from "../../features/admin/usePaymentList";
import { useI18n } from "../../i18n/useAdminI18n";
import type { AdminDictionary } from "../../i18n/types";
import { TransferDialog, type Decision } from "./TransferDialog";

type List = ReturnType<typeof usePaymentList>;

/**
 * The payments, as a table on a computer and as cards on a phone.
 *
 * Two shapes of the same data, in the same order, from the same array —
 * seven columns at 390px would be unreadable whatever the CSS did. The phone
 * card keeps every column: the method, the coupon, the order number and the
 * date move to a second, quieter line rather than being dropped, because a
 * payment the owner cannot identify is a payment they cannot answer a
 * question about.
 *
 * A transfer nobody has checked carries the owner's two answers where its
 * status would be: the status of a thing waiting for him is a thing to do.
 */
const COLUMNS = ["email", "amount", "method", "order", "date", "status"] as const;

/** Two columns wait for 1120px; see the note on the table below. */
const LATE: ReadonlySet<string> = new Set(["order", "date"]);

export function PaymentRows({ list }: { list: List }) {
  const { t, locale } = useI18n();
  const words = t.admin.payments;

  const { result, loading, problem } = list;
  const [asking, setAsking] = useState<{ payment: PaymentRow; decision: Decision } | null>(null);
  const [said, setSaid] = useState("");

  if (problem !== null) {
    return (
      <Card>
        <div className="flex flex-wrap items-center gap-3 px-5 py-8">
          <p role="alert" className="flex-1 text-[14px] text-danger">
            {problem}
          </p>
          <button
            type="button"
            onClick={list.retry}
            className="h-11 cursor-pointer rounded-full border-0 bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line nav:h-[34px]"
          >
            {t.admin.common.tryAgain}
          </button>
        </div>
      </Card>
    );
  }

  // The first load only. A later one keeps the rows it has and dims them, so
  // changing a tab does not empty the page and shift everything below it.
  if (result === null) {
    return (
      <Card>
        <p className="flex items-center gap-2.5 px-5 py-8 text-[14px] text-muted">
          <Spinner className="h-4 w-4" />
          {words.loading}
        </p>
      </Card>
    );
  }

  if (result.payments.length === 0) {
    return (
      <Card>
        <p className="px-5 py-10 text-center text-[14px] text-muted">
          {list.q === "" && list.tab === "all" ? words.empty : words.emptySearch}
        </p>
      </Card>
    );
  }

  return (
    <>
      <p role="status" className="m-0 mt-3 text-[14px] font-medium text-ok empty:hidden">
        {said}
      </p>
      {asking === null ? null : (
        <TransferDialog
          payment={asking.payment}
          decision={asking.decision}
          onClose={() => setAsking(null)}
          onDone={(what) => {
            setAsking(null);
            setSaid(what);
            list.retry();
          }}
        />
      )}
      <div
        aria-busy={loading}
        className={`mt-4 transition-opacity duration-200 ${loading ? "opacity-55" : "opacity-100"}`}
      >
        <Card>
          {/*
            -- the table, from 900px up -------------------------------

            The order number and the date wait for 1120px. Between 900 and
            there the sidebar leaves about 600px, and six columns of figures
            do not fit in it without the page sliding sideways. The two that
            go are the two the phone card keeps on its second line.
          */}
          <div className="hidden nav:block">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-line">
                  {COLUMNS.map((column) => (
                    <th
                      key={column}
                      scope="col"
                      className={`px-3.5 py-3 text-start text-[13px] font-medium text-muted wide:px-5 ${
                        LATE.has(column) ? "hidden wide:table-cell" : ""
                      }`}
                    >
                      {words.table[column]}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {result.payments.map((payment) => (
                  <tr key={payment.id} className="border-b border-line last:border-b-0">
                    {/* The email is the column the owner reads the row by,
                        so it gets the room and keeps it on one line. */}
                    <td className="whitespace-nowrap px-3.5 py-3 text-start wide:px-5">
                      <StudentLink payment={payment} />
                    </td>

                    <td className="whitespace-nowrap px-3.5 py-3 text-start text-[14px] font-semibold text-ink wide:px-5">
                      {formatEgp(payment.amountCents, t.admin.common, payment.currency)}
                    </td>

                    <td className="px-3.5 py-3 text-start text-[14px] text-muted wide:px-5">
                      <span>{words.method[payment.provider]}</span>
                      {payment.couponCode === null ? null : (
                        <span dir="ltr" className="mt-0.5 block text-start text-[12px] text-field">
                          {payment.couponCode}
                        </span>
                      )}
                    </td>

                    {/* The number the student quotes on WhatsApp. The
                        provider's own reference is under the pointer, for
                        matching against a statement. */}
                    <td
                      dir="ltr"
                      title={payment.reference ?? undefined}
                      className="hidden px-3.5 py-3 text-start text-[14px] tabular-nums text-muted wide:table-cell wide:px-5"
                    >
                      {String(payment.orderNumber)}
                    </td>

                    <td className="hidden whitespace-nowrap px-3.5 py-3 text-start text-[14px] text-muted wide:table-cell wide:px-5">
                      {formatMoment(payment.at, locale, t.admin.time)}
                    </td>

                    <td className="px-3.5 py-3 text-start wide:px-5">
                      {isWaitingTransfer(payment) ? (
                        <Review payment={payment} onAsk={setAsking} />
                      ) : (
                        <Status status={payment.status} t={t} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* -- the cards, below 900px --------------------------------- */}
          <ul className="m-0 list-none p-0 nav:hidden">
            {result.payments.map((payment) => (
              <li
                key={payment.id}
                className="relative border-b border-line px-4 py-3.5 last:border-b-0"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <StudentLink payment={payment} stretch />
                  </div>
                  <span className="flex-none whitespace-nowrap text-[14px] font-semibold text-ink">
                    {formatEgp(payment.amountCents, t.admin.common, payment.currency)}
                  </span>
                </div>

                <div className="mt-1 flex items-end justify-between gap-3">
                  <p className="m-0 min-w-0 flex-1 truncate text-start text-[13px] text-muted">
                    {[
                      String(payment.orderNumber),
                      words.method[payment.provider],
                      payment.couponCode,
                      formatShortDay(payment.at, locale),
                    ]
                      .filter((part): part is string => part !== null && part !== "")
                      .join(" \u00b7 ")}
                  </p>
                  {isWaitingTransfer(payment) ? null : (
                    <span className="flex-none">
                      <Status status={payment.status} t={t} />
                    </span>
                  )}
                </div>
                {isWaitingTransfer(payment) ? (
                  <Review payment={payment} onAsk={setAsking} wide />
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Pager list={list} t={t} locale={locale} />
    </>
  );
}

/**
 * The email, which opens the student it belongs to.
 *
 * On a phone it is given the whole card to be pressed by: a line of text is
 * 17px tall, and a thumb is not. `after` stretches it over the card without
 * wrapping the card in a link, which would put the method, the coupon and
 * the date inside the link’s name.
 */
function StudentLink({ payment, stretch = false }: { payment: PaymentRow; stretch?: boolean }) {
  const { t } = useI18n();

  return (
    <Link
      to={`/admin/students/${payment.studentId}`}
      dir="ltr"
      aria-label={t.admin.payments.openStudent(payment.email)}
      className={`block max-w-full truncate text-start text-[14px] text-ink underline decoration-line underline-offset-[3px] transition-colors duration-200 hover:decoration-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
        stretch ? "after:absolute after:inset-0 after:content-['']" : ""
      }`}
    >
      {payment.email}
    </Link>
  );
}

/** A transfer the student says he made, which only the owner can confirm. */
function isWaitingTransfer(payment: PaymentRow): boolean {
  return payment.provider === "INSTAPAY" && payment.status === "PENDING";
}

function Review({
  payment,
  onAsk,
  wide = false,
}: {
  payment: PaymentRow;
  onAsk: (asked: { payment: PaymentRow; decision: Decision }) => void;
  /** On a phone's card: its own line, above the link that covers the card. */
  wide?: boolean;
}) {
  const words = useI18n().t.admin.payments.review;
  const look =
    "h-11 cursor-pointer whitespace-nowrap rounded-full px-4 text-[13px] font-semibold transition-[background-color,opacity] duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink nav:h-[34px] nav:px-3.5";

  return (
    <span className={wide ? "relative z-10 mt-3 flex gap-2" : "inline-flex gap-1.5"}>
      <button
        type="button"
        aria-label={words.openFor(payment.email)}
        onClick={() => onAsk({ payment, decision: "open" })}
        className={`${look} bg-ink text-bg hover:opacity-90 ${wide ? "flex-1" : ""}`}
      >
        {words.open}
      </button>
      <button
        type="button"
        aria-label={words.refuseFor(payment.email)}
        onClick={() => onAsk({ payment, decision: "refuse" })}
        className={`${look} bg-chip text-ink hover:bg-line`}
      >
        {words.refuse}
      </button>
    </span>
  );
}

/**
 * Where a payment got to.
 *
 * A dot and a word, as the design has it, rather than a filled pill: a list
 * where most rows say the same thing is easier to read when the exceptions
 * are the only coloured things on it.
 */
function Status({ status, t }: { status: PaymentRow["status"]; t: AdminDictionary }) {
  const tone =
    status === "PAID"
      ? "text-ok"
      : status === "PENDING"
        ? "text-muted"
        : "text-danger";

  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold ${tone}`}>
      <span aria-hidden="true" className="h-1.5 w-1.5 flex-none rounded-full bg-current" />
      {t.admin.payments.status[status]}
    </span>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[18px] border border-line bg-surface">
      {children}
    </section>
  );
}

function Pager({ list, t, locale }: { list: List; t: AdminDictionary; locale: string }) {
  const words = t.admin.common.pages;
  const numbers = new Intl.NumberFormat(locale);

  const { result } = list;
  if (!result) return null;

  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  if (pages <= 1) return null;

  return (
    <nav
      aria-label={words.label}
      className="mt-4 flex items-center justify-between gap-3 text-[14px] text-muted"
    >
      <PageButton
        disabled={result.page <= 1}
        onClick={() => {
          list.setPage(result.page - 1);
        }}
      >
        {words.previous}
      </PageButton>

      <span aria-live="polite">
        {words.position(numbers.format(result.page), numbers.format(pages))}
      </span>

      <PageButton
        disabled={result.page >= pages}
        onClick={() => {
          list.setPage(result.page + 1);
        }}
      >
        {words.next}
      </PageButton>
    </nav>
  );
}

function PageButton({
  disabled,
  onClick,
  children,
}: {
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-11 items-center rounded-full bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40 nav:h-[34px]"
    >
      {children}
    </button>
  );
}
