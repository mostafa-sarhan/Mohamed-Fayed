import { Link, useParams } from "react-router-dom";
import { useI18n } from "../i18n/useI18n";
import { formatNumber } from "../lib/relative-time";
import { usePageMeta } from "../lib/use-page-meta";
import { useLinks } from "../routes/use-links";
import { orderNumber } from "../features/course/order-number";
import { usePaymentState } from "../features/course/use-payment-state";
import "../features/course/course.css";
import "../features/course/payment.css";

/**
 * Where XPay sends a student back to, at `/ar/payment/<session>` and
 * `/en/payment/<session>`.
 *
 * **It asks our server and nothing else.** XPay's own documentation says the
 * redirect back is not proof of payment — it carries no parameters and
 * happens whether or not the money was taken. So nothing here is read from
 * the address bar except the session id, which is only used to ask a question
 * with; the answer always comes from our server, which has either verified a
 * signature or asked XPay directly.
 *
 * **A student sees only his own.** The server scopes the lookup by owner, so
 * somebody else's session id answers exactly as a session id that never
 * existed does — there is no state in this page that can tell them apart,
 * because there is no answer that can.
 *
 * Five states, each saying what happened *and* what to do next: waiting,
 * waiting-a-while, opened, failed, expired. The page a person is on when they
 * may have just been charged is the worst place on the site to be unhelpful.
 */
export function PaymentPage() {
  const { t, lang, locale } = useI18n();
  const { to } = useLinks();
  const params = useParams();
  const sessionId = params["sessionId"];

  const { payment, loading, missing, slow } = usePaymentState(sessionId);

  /*
   * No `page` key, so no canonical and no hreflang.
   *
   * This address is about one person's payment. It must not be indexed, it
   * is not a page anybody should arrive at from a search, and there is no
   * sensible other-language twin of it to point at.
   */
  usePageMeta({ title: t.payment.meta.title, description: t.payment.meta.description });

  const money = (cents: number) =>
    t.nav.money(formatNumber(Math.round(cents / 100), locale));

  const body = () => {
    if (loading) {
      return (
        <Block
          heading={t.payment.waiting.heading}
          detail={t.payment.waiting.detail}
          busy
        />
      );
    }

    if (missing || payment === null) {
      return (
        <Block
          heading={t.payment.missing.heading}
          detail={t.payment.missing.detail}
          action={{ to: to("course"), label: t.payment.missing.action }}
        />
      );
    }

    if (payment.state === "opened") {
      return (
        <Block
          heading={t.payment.opened.heading}
          detail={t.payment.opened.detail}
          tone="good"
          action={{ to: to("learn"), label: t.payment.opened.action }}
          order={payment.orderNumber}
          amount={money(payment.amountCents)}
        />
      );
    }

    if (payment.state === "expired") {
      return (
        <Block
          heading={t.payment.expired.heading}
          detail={t.payment.expired.detail}
          action={{ to: to("course"), label: t.payment.expired.action }}
          order={payment.orderNumber}
        />
      );
    }

    if (payment.state === "failed") {
      return (
        <Block
          heading={t.payment.failed.heading}
          detail={t.payment.failed.detail}
          action={{ to: `${to("course")}#pay`, label: t.payment.failed.action }}
          order={payment.orderNumber}
        />
      );
    }

    // Still waiting. After a minute it says so, because a spinner that has
    // not moved for sixty seconds reads as a broken page.
    return slow ? (
      <Block
        heading={t.payment.waiting.slow.heading}
        detail={t.payment.waiting.slow.detail}
        busy
        order={payment.orderNumber}
        amount={money(payment.amountCents)}
      />
    ) : (
      <Block
        heading={t.payment.waiting.heading}
        detail={t.payment.waiting.detail}
        busy
        order={payment.orderNumber}
        amount={money(payment.amountCents)}
      />
    );
  };

  return (
    <main className="pm" dir={lang === "ar" ? "rtl" : "ltr"}>
      <div className="pm-wide">{body()}</div>
    </main>
  );
}

type BlockProps = {
  heading: string;
  detail: string;
  tone?: "good";
  busy?: boolean;
  order?: number;
  amount?: string;
  action?: { to: string; label: string };
};

function Block({ heading, detail, tone, busy, order, amount, action }: BlockProps) {
  const { t } = useI18n();

  return (
    <section className={`pm-card${tone === "good" ? " is-good" : ""}`}>
      {/*
       * `aria-live="polite"` on the wrapper, not on each state.
       *
       * The heading and the detail are replaced in place as the answer
       * changes, and a screen reader should hear the new one — a student
       * waiting on a payment is exactly the person who needs to be told it
       * went through without having to go looking.
       */}
      <div aria-live="polite" aria-busy={busy === true}>
        {busy === true ? <span className="pm-spin" aria-hidden="true" /> : null}
        {tone === "good" ? <TickGlyph /> : null}
        <h1>{heading}</h1>
        <p>{detail}</p>
      </div>

      {order === undefined ? null : (
        <dl className="pm-facts">
          <div>
            <dt>{t.payment.order(orderNumber(order))}</dt>
            {amount === undefined ? null : <dd>{amount}</dd>}
          </div>
        </dl>
      )}

      {action === undefined ? null : (
        <Link className="cp-join" to={action.to}>
          <span>{action.label}</span>
        </Link>
      )}
    </section>
  );
}

function TickGlyph() {
  return (
    <svg
      className="pm-tick"
      width="44"
      height="44"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="10" cy="10" r="8.5" opacity="0.25" />
      <path d="m5.5 10.5 3 3 6-7" />
    </svg>
  );
}
