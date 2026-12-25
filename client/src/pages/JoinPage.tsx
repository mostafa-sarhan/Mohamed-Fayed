import { useCallback, useId, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { TermsLine } from "../components/auth/TermsLine";
import { isLearner } from "../features/auth/destinations";
import type { User } from "../features/auth/auth.types";
import { useAuth } from "../features/auth/useAuth";
import { recallCheckout, rememberCheckout, type PayMethod } from "../features/course/checkout-memory";
import { ArrowGlyph, CardGlyph, PhoneGlyph } from "../features/course/glyphs";
import { orderNumber } from "../features/course/order-number";
import { Reach } from "../features/course/Reach";
import { useCoupon } from "../features/course/use-coupon";
import { useSelling, type Selling } from "../features/course/use-selling";
import { useWaitingTransfer } from "../features/course/use-waiting-transfer";
import { Account, type AccountHandle } from "../features/join/Account";
import { Card } from "../features/join/Card";
import { TransferSteps } from "../features/join/TransferSteps";
import { useCheckout, type Transfer } from "../features/join/use-checkout";
import { openWhatsApp } from "../features/join/whatsapp";
import { useOffer } from "../features/offer/useOffer";
import { useI18n } from "../i18n/useI18n";
import { formatNumber } from "../lib/relative-time";
import { usePageMeta } from "../lib/use-page-meta";
import { useLinks } from "../routes/use-links";
import "../features/course/course.css";
import "../features/join/join.css";

/**
 * The one page of ours between the home page and an open course: the account
 * and the payment together, at `/ar/join` and `/en/join`.
 *
 * With an email and a password, one press makes the account and goes on to
 * pay. Confirming the address does not stand in the way: it is on the screen
 * before the payment, and it is asked for after it.
 *
 * A student who has the course never sees this page. He is sent to it.
 */
export function JoinPage() {
  const { t, lang, locale } = useI18n();
  const { status, user, refresh } = useAuth();
  const { to } = useLinks();
  const formId = useId();
  const account = useRef<AccountHandle>(null);

  usePageMeta({
    title: t.join.meta.title,
    description: t.join.meta.description,
    page: "join",
  });

  /* Remembered for the trip to the sign-in page and back. */
  const [query] = useSearchParams();
  const [chosen, setChosen] = useState<PayMethod | null>(() =>
    // The home page's InstaPay button arrives with the choice already made.
    query.get("pay") === "instapay" ? "instapay" : recallCheckout().method,
  );
  const coupon = useCoupon(chosen);
  const offer = useOffer();
  const selling = useSelling(coupon.state === "trouble" && coupon.quote === null);
  const { settings, ways: onOffer } = selling;

  /*
   * A card cannot be charged under EGP 50, and a coupon can easily take the
   * price under it. XPay refuses such a charge outright, and all a buyer used
   * to see was "it did not go through" — with no way to tell that the amount,
   * not the card, was the problem.
   *
   * The verdict is the server's, sent with every quote, so the limit lives in
   * one named place and the page holds no second copy of it. InstaPay has no
   * floor, so it stays: there is still a way to pay, which is why the card
   * can be withdrawn rather than left to fail.
   */
  const belowCardMinimum = coupon.quote !== null && !coupon.quote.cardPayable;
  const otherWays = onOffer.filter((way) => way !== "card");
  /*
   * The card only goes if something is left to pay with. Where it is the
   * only way the owner has switched on, taking it away would leave the page
   * with nothing to offer and no room to explain itself — the buyer would be
   * told enrolment was being set up, which is not what happened. In that one
   * case the card stays and the sentence below still says what the limit is,
   * so the reason is on the page either way.
   */
  const cardTooSmall = belowCardMinimum && otherWays.length > 0;
  const ways = cardTooSmall ? otherWays : onOffer;

  // With one way to pay there is nothing to choose, so it is simply the way.
  const method = chosen !== null && ways.includes(chosen) ? chosen : (ways[0] ?? null);
  const choose = (next: PayMethod): void => {
    setChosen(next);
    rememberCheckout({ code: recallCheckout().code, method: next });
  };

  const money = useCallback(
    (cents: number): string => t.nav.money(formatNumber(Math.round(cents / 100), locale)),
    [t, locale],
  );

  /** A transfer made on this visit, which is newer than one from before it. */
  const [asked, setAsked] = useState<Transfer | null>(null);
  const before = useWaitingTransfer(user !== null && settings.instapay);
  /** He asked to transfer, and has changed his mind about how to pay. */
  const [otherWay, setOtherWay] = useState(false);
  const waiting: Transfer | null = otherWay
    ? null
    : asked ?? (before.transfer === null ? null : { ...before.transfer, couponCode: null });

  const writeToOwner = useCallback(
    (transfer: Transfer, buyer: User): void => {
      if (settings.whatsappHref === null) return;
      openWhatsApp(
        settings.whatsappHref,
        t.join.pay.whatsapp(
          money(transfer.amountCents),
          buyer.email,
          transfer.couponCode,
          orderNumber(transfer.orderNumber),
        ),
      );
    },
    [money, settings.whatsappHref, t],
  );

  const payCents = coupon.quote?.payCents ?? offer?.priceCents ?? null;
  const { busy, problem, press } = useCheckout({
    user,
    lang,
    method,
    coupon,
    payCents,
    refresh,
    onTransfer: (transfer, buyer) => {
      setAsked(transfer);
      setOtherWay(false);
      // With an address on the page the money comes first. Without one, he
      // has to ask for it.
      if (settings.instapayHandle === null) writeToOwner(transfer, buyer);
    },
  });

  /* What is typed is checked before anything is asked of the server. */
  const pay = async (): Promise<void> => {
    if (user === null && (await account.current?.check()) !== true) return;
    await press(async () => (await account.current?.make()) ?? null);
  };

  if (isLearner(user)) return <Navigate to={to("learn")} replace />;

  const body = () => {
    if (status === "loading" || selling.state === "loading") {
      return <div className="jn-wait" role="status" aria-label={t.join.loading} />;
    }

    if (selling.state !== "open" || method === null) return <NotNow selling={selling} />;

    if (waiting !== null && user !== null) {
      /* The ways to pay are replaced, not drawn beside this: leaving them up
         would invite a second transfer for a course already paid for. */
      return (
        <TransferSteps
          transfer={waiting}
          amount={money(waiting.amountCents)}
          settings={settings}
          fresh={asked !== null}
          onWrite={() => writeToOwner(waiting, user)}
          onOtherWay={ways.length > 1 ? () => setOtherWay(true) : null}
        />
      );
    }

    const label =
      method === "instapay" || payCents === null
        ? t.join.pay.payInstapay
        : t.join.pay.payCard(money(payCents));

    return (
      <>
        <section aria-labelledby={`${formId}-account`}>
          <h2 id={`${formId}-account`}>{t.join.account.heading}</h2>
          <Account formId={formId} handle={account} />
        </section>

        <form
          id={formId}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void pay();
          }}
        >
          <h2>{t.join.pay.heading}</h2>
          <fieldset className="jn-ways" aria-label={t.join.pay.heading}>
            {ways.map((way) => (
              <label key={way}>
                <input
                  type="radio"
                  name="pay-method"
                  value={way}
                  checked={method === way}
                  onChange={() => choose(way)}
                />
                {way === "card" ? <CardGlyph /> : <PhoneGlyph />}
                <b>{t.join.pay[way].name}</b>
                <span>{t.join.pay[way].detail}</span>
              </label>
            ))}
          </fieldset>

          <button type="submit" className="cp-join jn-pay" aria-busy={busy} aria-disabled={busy}>
            <span>{label}</span>
            <i aria-hidden="true">
              <ArrowGlyph />
            </i>
          </button>

          <p role="alert" className="jn-problem">
            {problem === null
              ? null
              : problem === "changed"
                ? t.join.pay.priceChanged
                : problem === "waiting"
                  ? t.join.pay.waitingPayment
                  : t.join.pay.trouble}
          </p>
          {belowCardMinimum && onOffer.includes("card") ? (
            <p className="jn-small">
              {(cardTooSmall ? t.join.pay.cardTooSmall : t.join.pay.cardTooSmallNoOtherWay)(
                money(coupon.quote?.cardMinimumCents ?? 0),
              )}
            </p>
          ) : null}
          <p className="jn-small">
            {method === "card" ? t.join.pay.cardHint : t.join.pay.instapayHint}
          </p>
          {user === null ? <TermsLine className="jn-small" /> : null}
        </form>
      </>
    );
  };

  return (
    <div className="jn">
      <h1>{t.join.heading}</h1>
      <div className="jn-body">{body()}</div>
      <Card coupon={coupon} selling={selling.state === "open" && waiting === null} />
    </div>
  );
}

/** Nobody can buy today: why, and what to do about it. */
function NotNow({ selling }: { selling: Selling }) {
  const { t } = useI18n();
  const { to } = useLinks();
  const words = t.join.notNow;

  const [heading, detail] =
    selling.state === "unknown"
      ? [words.unknown, words.unknownDetail]
      : selling.state === "noPrice"
        ? [words.noPrice, words.noPriceDetail]
        : selling.state === "closed"
          ? [words.closed, words.closedDetail]
          : [words.settingUp, words.settingUpDetail];

  const reachable = selling.settings.whatsappHref !== null || selling.settings.emailHref !== null;

  return (
    <section className="jn-sent">
      <h2>{heading}</h2>
      {selling.state === "unknown" ? (
        <>
          <p>{detail}</p>
          <button type="button" className="cp-join" onClick={() => window.location.reload()}>
            <span>{words.tryAgain}</span>
            <i aria-hidden="true">
              <ArrowGlyph />
            </i>
          </button>
        </>
      ) : (
        <>
          {/* "Send us a message" only when there is somewhere to send it. */}
          {reachable ? <p>{detail}</p> : null}
          <Reach settings={selling.settings} />
        </>
      )}
      <Link to={to("content")} className="jn-more">
        {words.seeContent}
      </Link>
    </section>
  );
}
