import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import { useLinks } from "../../routes/use-links";
import { useAuth } from "../auth/useAuth";
import { payHref } from "../auth/destinations";
import { useOffer } from "../offer/useOffer";
import { startCardPayment } from "./card-payment";
import { askToTransfer } from "./instapay";
import { orderNumber } from "./order-number";
import { useWaitingTransfer } from "./use-waiting-transfer";
import type { PayMethod } from "./checkout-memory";
import type { Coupon } from "./use-coupon";
import type { PaySettings } from "./use-pay-settings";
import { useRolling } from "./use-rolling";

/**
 * The green section: the total across the page, the bill, the coupon box,
 * what is included, the ways to pay, and the one button that asks for an
 * account.
 *
 * **Every figure here came from the server.** The big number is the quote's
 * `payCents`; the bill's lines are the offer's own figures and the quote's
 * discount. Nothing is multiplied, subtracted or remembered in the browser,
 * which is why the number on the page cannot disagree with the number at the
 * till — the page is not doing the sum.
 *
 * The page asks for nothing until this button. Somebody can read all of it,
 * watch the free lessons and try a coupon with no account at all.
 */

const POUNDS = 100;

type Props = {
  coupon: Coupon;
  settings: PaySettings;
  method: PayMethod | null;
  setMethod: (method: PayMethod) => void;
};

export function Pay({ coupon, settings, method, setMethod }: Props) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { to, lang } = useLinks();
  const navigate = useNavigate();
  const offer = useOffer();
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState(false);
  /** The last press found a different price, and is waiting for another. */
  const [changed, setChanged] = useState(false);
  /**
   * The order number of a transfer this student has said they sent.
   *
   * Held here rather than fetched, because it is about this visit: the page
   * said "open WhatsApp", they did, and until they reload the honest thing
   * to show is that the owner has it. On a reload the course page learns it
   * from the server instead.
   */
  const [waiting, setWaiting] = useState<number | null>(null);

  /*
   * A transfer already waiting, from a visit before this one.
   *
   * Asked only when somebody is signed in. Once it answers, it is what the
   * section shows — unless this visit has just made one, which `waiting`
   * holds and takes precedence over, because it is newer.
   */
  const already = useWaitingTransfer(user !== null && settings.instapay);
  const waitingOrder = waiting ?? already.transfer?.orderNumber ?? null;

  /*
   * Which ways are on, and which one is chosen.
   *
   * Only the ways that are on are drawn, and with one there is nothing to
   * choose — it is simply the way. So the chosen method follows what is
   * available rather than being asked for.
   */
  const ways: PayMethod[] = [
    ...(settings.card ? (["card"] as const) : []),
    ...(settings.instapay ? (["instapay"] as const) : []),
  ];

  useEffect(() => {
    if (ways.length === 0) return;
    if (method === null || !ways.includes(method)) setMethod(ways[0]!);
    // `ways` is rebuilt every render; its contents are what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.card, settings.instapay, method]);

  /* -- the figures --------------------------------------------------------- */

  const listCents = coupon.quote?.listPriceCents ?? offer?.priceCents ?? null;
  const payCents = coupon.quote?.payCents ?? offer?.priceCents ?? null;
  const fullCents = offer?.fullPriceCents ?? null;

  const rolling = useRolling(payCents === null ? 0 : Math.round(payCents / POUNDS));
  const money = (cents: number): string => t.nav.money(formatNumber(Math.round(cents / POUNDS), locale));

  /** No price set yet: no figures and no form, but the rest of the page stands. */
  const priced = payCents !== null && payCents > 0 && fullCents !== null && fullCents > 0;
  const launchOff =
    offer !== null && offer.offerIsRunning && fullCents !== null && listCents !== null
      ? fullCents - listCents
      : 0;

  /*
   * Three different "no", kept apart.
   *
   * They look identical from the browser — no button either way — and they
   * are opposite answers to the only question a reader is asking. The page
   * used to collapse them into "the course is closed for new students",
   * which was true of one of the three and a lie about the other two.
   *
   * - **No price.** Nothing to show and nothing to take.
   * - **Enrolment shut.** The owner decided; the answer is no.
   * - **No way to pay.** The owner decided yes and the till is not built
   *   yet. The answer is still yes, just not through this page today — so
   *   the page says so and gives him a way to be reached.
   */
  const open = offer?.isEnrollmentOpen === true;
  const settingUp = priced && open && ways.length === 0;
  const canPay = priced && open && ways.length > 0;

  /* -- the button ---------------------------------------------------------- */

  const label = (): string => {
    if (user === null) return t.course.pay.createAccount;
    if (!user.emailVerified) return t.course.pay.confirmFirst;
    if (method === "instapay") return t.course.pay.payInstapay;
    return payCents === null ? t.course.pay.createAccount : t.course.pay.payCard(money(payCents));
  };

  const press = (): void => {
    setTrouble(false);
    setChanged(false);

    /*
     * The one moment this page asks for anything.
     *
     * The coupon, the method and the scroll position are already remembered,
     * so signing up and coming back lands them on `#pay` with the code they
     * typed still in the box — see `checkout-memory`.
     */
    if (user === null) {
      void navigate(to("register", { next: payHref(lang) }));
      return;
    }
    if (!user.emailVerified) {
      void navigate(to("confirmEmail"));
      return;
    }

    setBusy(true);
    void (async () => {
      try {
        /*
         * Ask the server one more time, immediately before paying.
         *
         * A code applied five minutes ago may have been used up or switched
         * off since. Charging the old figure would be charging a price the
         * server no longer agrees with; showing nothing and charging the new
         * one would be worse. So it is checked, and if it has changed the
         * coupon box says so and nothing is charged — the person presses
         * again, having seen the price they are now agreeing to.
         */
        const fresh = await coupon.recheck();
        if (fresh === null) return;

        /*
         * The answer decides, not this render's idea of it.
         *
         * `coupon.state` and `payCents` in here are from the render this
         * press began in — they are what was on the page when the button was
         * pressed, which is exactly what the new answer has to be compared
         * against, and exactly what they must not be mistaken for. Reading
         * `coupon.state` *after* the recheck was the fault: `recheck` had
         * already set it to "stopped", but this closure still held
         * "applied", so the guard never fired and a coupon that had been
         * used up went through at the price it used to make.
         *
         * Two things make an answer different: a coupon the server will no
         * longer take, and any figure that is not the figure on the page —
         * the second catches a price the owner changed as well. Either way
         * nothing is charged. The new quote is already in the coupon hook,
         * so the page redraws with the real price and the real bill, says
         * what happened, and waits to be pressed again by somebody who has
         * now seen what they are agreeing to.
         */
        const wasApplied = coupon.state === "applied";
        if ((wasApplied && !fresh.couponApplied) || fresh.payCents !== payCents) {
          setChanged(true);
          return;
        }

        if (method === "instapay") {
          /*
           * The waiting payment is created *before* WhatsApp opens.
           *
           * That order matters. The order number is the only thing the owner
           * can match a bank statement against, so it has to exist and be in
           * the message — opening WhatsApp first would mean a student sends
           * "I have paid" quoting a number the server has never heard of.
           *
           * The figures in the message are the ones the server just answered
           * with, not the ones the page was showing.
           */
          const asked = await askToTransfer(fresh.couponCode, lang);

          openWhatsApp(settings.whatsappHref, {
            amount: money(asked.amountCents),
            email: user.email,
            code: fresh.couponCode,
            order: String(asked.orderNumber),
            compose: t.course.pay.whatsapp,
          });

          // The page now says a transfer is waiting, with the button to open
          // WhatsApp again.
          setWaiting(asked.orderNumber);
          return;
        }

        /*
         * The card. This leaves the site, so nothing after it runs.
         *
         * `setBusy(false)` in the `finally` does still run before the
         * navigation commits, which is harmless: the spinner stops a
         * fraction before the page goes. What must not happen is the spinner
         * stopping and the page *staying*, which is why a refused or
         * unrecognised address throws rather than returning quietly.
         */
        await startCardPayment({ couponCode: fresh.couponCode, lang });
      } catch {
        setTrouble(true);
      } finally {
        setBusy(false);
      }
    })();
  };

  /* -- drawing ------------------------------------------------------------- */

  return (
    <section id="pay" className="cp-pay">
      <div className="cp-wide">
        <h2>{t.course.pay.heading}</h2>

        {priced && payCents !== null ? (
          <div
            className="cp-total"
            role="img"
            aria-label={t.course.pay.totalLabel(money(payCents))}
          >
            <span aria-hidden="true">{formatNumber(rolling, locale)}</span>
            <small aria-hidden="true">{t.nav.money("").trim()}</small>
          </div>
        ) : null}

        <div className="cp-pay-split">
          <div>
            {priced && fullCents !== null ? (
              <dl className="cp-bill">
                <div>
                  <dt>{t.course.pay.full}</dt>
                  <dd>{money(fullCents)}</dd>
                </div>

                {launchOff > 0 && offer?.seatsTotal != null ? (
                  <div>
                    <dt>{t.course.pay.launch(formatNumber(offer.seatsTotal, locale))}</dt>
                    <dd>{`\u2212${money(launchOff)}`}</dd>
                  </div>
                ) : null}

                {coupon.state === "applied" && coupon.appliedCode !== null && coupon.quote ? (
                  <div>
                    <dt>{t.course.pay.couponLine(coupon.appliedCode)}</dt>
                    <dd>{`\u2212${money(coupon.quote.discountCents)}`}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}

            {priced ? <CouponBox coupon={coupon} /> : null}

            <ul className="cp-includes">
              {t.course.pay.includes.map((line) => (
                <li key={line}>
                  <TickGlyph />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            {!settings.known || offer === null ? null : !priced ? (
              <p className="cp-note">{t.course.pay.noPrice}</p>
            ) : settingUp ? (
              <SettingUp settings={settings} />
            ) : !canPay ? (
              <>
                <p className="cp-note" style={{ fontSize: 19, opacity: 1 }}>
                  {t.course.pay.closed}
                </p>
                <p className="cp-note">{t.course.pay.closedDetail}</p>
              </>
            ) : waitingOrder !== null ? (
              /*
               * A transfer is with the owner.
               *
               * The ways to pay and the buy button are *replaced*, not drawn
               * alongside this. Leaving them up would invite a second
               * transfer for a course somebody has already paid for, and the
               * owner would be the one refunding it.
               */
              <div className="cp-waiting">
                <p className="cp-waiting-head">{t.course.pay.waiting.heading}</p>
                <p className="cp-note">
                  {t.course.pay.waiting.detail(orderNumber(waitingOrder))}
                </p>
                {settings.whatsappHref === null ? null : (
                  <button
                    type="button"
                    className="cp-join cp-buy"
                    onClick={() => {
                      openWhatsApp(settings.whatsappHref, {
                        amount: money(already.transfer?.amountCents ?? payCents ?? 0),
                        email: user?.email ?? "",
                        code: coupon.appliedCode,
                        order: String(waitingOrder),
                        compose: t.course.pay.whatsapp,
                      });
                    }}
                  >
                    <span>{t.course.pay.waiting.again}</span>
                    <i aria-hidden="true">
                      <ArrowGlyph />
                    </i>
                  </button>
                )}
              </div>
            ) : (
              <>
                {ways.length > 1 ? (
                  <fieldset className="cp-methods" aria-label={t.course.pay.howLabel}>
                    {ways.map((way) => (
                      <Method
                        key={way}
                        way={way}
                        checked={method === way}
                        onChoose={() => setMethod(way)}
                      />
                    ))}
                  </fieldset>
                ) : (
                  <div className="cp-methods is-one" aria-hidden="true">
                    <Method way={ways[0]!} checked onChoose={() => undefined} only />
                  </div>
                )}

                <button
                  type="button"
                  className="cp-join cp-buy"
                  aria-busy={busy}
                  onClick={press}
                >
                  <span>{label()}</span>
                  <i aria-hidden="true">
                    <ArrowGlyph />
                  </i>
                </button>

                <p className="cp-note" role={trouble || changed ? "alert" : undefined}>
                  {trouble ? (
                    t.course.pay.trouble
                  ) : changed ? (
                    t.course.pay.priceChanged
                  ) : user === null ? (
                    t.course.pay.hint
                  ) : (
                    <>
                      {t.course.pay.opensOn}{" "}
                      <bdi dir="ltr" style={{ fontWeight: 600 }}>
                        {user.email}
                      </bdi>
                    </>
                  )}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* -- open for business, with no till ---------------------------------------- */

/**
 * Enrolment is open and no way to pay is ready.
 *
 * Said plainly, and then followed by something to do about it. A reader who
 * has read the whole page and decided to buy is the most valuable person on
 * it, and "the course is closed" — which is what this used to say — sends
 * them away over a gap in the setting-up rather than a decision.
 *
 * The ways of reaching him are the ones in the dashboard Settings and
 * nothing else: no address is written into this file, and an address that is
 * not filled in is not drawn. With neither filled in there is no row at all
 * and the sentence stands on its own, because a heading over nothing is
 * worse than one less line.
 */
function SettingUp({ settings }: { settings: PaySettings }) {
  const { t } = useI18n();
  const ways = [
    ...(settings.whatsappHref === null
      ? []
      : [{ key: "whatsapp", href: settings.whatsappHref, label: t.course.pay.onWhatsApp }]),
    ...(settings.emailHref === null
      ? []
      : [{ key: "email", href: settings.emailHref, label: t.course.pay.byEmail }]),
  ];

  return (
    <>
      <p className="cp-note" style={{ fontSize: 19, opacity: 1 }}>
        {t.course.pay.settingUp}
      </p>
      <p className="cp-note">
        {ways.length === 0 ? t.course.pay.settingUpNoContact : t.course.pay.settingUpDetail}
      </p>

      {ways.length === 0 ? null : (
        <div className="cp-reach">
          <small>{t.course.pay.reachUs}</small>
          <div>
            {ways.map((way) => (
              <a
                key={way.key}
                href={way.href}
                {...(way.key === "whatsapp"
                  ? { target: "_blank", rel: "noreferrer noopener" }
                  : {})}
              >
                {way.key === "whatsapp" ? <WhatsAppGlyph /> : <MailGlyph />}
                <span>{way.label}</span>
              </a>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function WhatsAppGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <path d="M10 2.75a7.25 7.25 0 0 0-6.25 10.9L2.75 17.25l3.7-.97A7.25 7.25 0 1 0 10 2.75z" />
    </svg>
  );
}

function MailGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <rect x="2.5" y="4.5" width="15" height="11" rx="2" />
      <path d="m3 6 7 5 7-5" />
    </svg>
  );
}

/* -- the coupon box -------------------------------------------------------- */

function CouponBox({ coupon }: { coupon: Coupon }) {
  const { t } = useI18n();

  const message =
    coupon.state === "applied"
      ? t.course.pay.applied
      : coupon.state === "rejected"
        ? t.course.pay.rejected
        : coupon.state === "stopped"
          ? t.course.pay.stopped
          : coupon.state === "trouble"
            ? t.course.pay.trouble
            : null;

  return (
    <form
      className="cp-coupon"
      onSubmit={(event) => {
        event.preventDefault();
        coupon.apply();
      }}
    >
      <input
        dir="auto"
        autoComplete="off"
        maxLength={20}
        aria-label={t.course.pay.couponLabel}
        placeholder={t.course.pay.couponLabel}
        value={coupon.typed}
        onChange={(event) => coupon.setTyped(event.target.value)}
      />
      <button type="submit" disabled={coupon.busy || coupon.typed.trim() === ""}>
        {coupon.busy ? t.course.pay.applying : t.course.pay.apply}
      </button>

      {/* `role="status"`, so the answer is announced without stealing focus
          from the box somebody has just typed into. */}
      <p role="status">
        {message}
        {coupon.state === "applied" ? (
          <>
            {" "}
            <button type="button" onClick={coupon.remove}>
              {t.course.pay.remove}
            </button>
          </>
        ) : null}
      </p>
    </form>
  );
}

/* -- one way to pay -------------------------------------------------------- */

function Method({
  way,
  checked,
  onChoose,
  only = false,
}: {
  way: PayMethod;
  checked: boolean;
  onChoose: () => void;
  only?: boolean;
}) {
  const { t } = useI18n();
  const words = way === "card" ? t.course.pay.card : t.course.pay.instapay;

  return (
    <label className={only ? "is-chosen" : ""}>
      {/* With one way on offer there is nothing to choose, so there is no
          control — only the card saying which way it is. It is still drawn
          as the chosen one, because it is: an outlined card beside nothing
          reads as an option somebody has not picked yet. */}
      {only ? null : (
        <input type="radio" name="pay-method" value={way} checked={checked} onChange={onChoose} />
      )}
      {way === "card" ? <CardGlyph /> : <InstapayGlyph />}
      <b>{words.name}</b>
      <span>{words.detail}</span>
    </label>
  );
}

/* -- WhatsApp -------------------------------------------------------------- */

function openWhatsApp(
  href: string | null,
  message: {
    amount: string;
    email: string;
    code: string | null;
    /** The number the owner searches for. The point of the message. */
    order: string;
    compose: (
      amount: string,
      email: string,
      code: string | null,
      order: string,
    ) => string;
  },
): void {
  if (href === null) return;

  const text = encodeURIComponent(
    message.compose(message.amount, message.email, message.code, message.order),
  );
  const full = `${href}?text=${text}`;

  /*
   * A new tab, falling back to this one.
   *
   * The press that started this was a real click, but a `window.open` after
   * an `await` is far enough from it that some browsers count it as
   * unprompted and refuse. Rather than leave somebody looking at a button
   * that did nothing, a refusal navigates this tab instead.
   */
  const opened = window.open(full, "_blank", "noopener,noreferrer");
  if (opened === null) window.location.href = full;
}

/* -- marks ----------------------------------------------------------------- */

function TickGlyph() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m4 10.5 4 4L16 6" />
    </svg>
  );
}

function CardGlyph() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2" y="4.5" width="16" height="11" rx="2" />
      <path d="M2 8.3h16M5 12.5h3" />
    </svg>
  );
}

function InstapayGlyph() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="5" y="2" width="10" height="16" rx="2.2" />
      <path d="M8 9l2-2 2 2M10 7v6" />
    </svg>
  );
}

function ArrowGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
    </svg>
  );
}
