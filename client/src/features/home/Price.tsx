
import { useOfferFigures } from "../offer/useOffer";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import type { HomeContent } from "./content.types";
import { JoinButton } from "./Hero";
import { useSeen } from "./use-scroll";

/**
 * The price, very large, with the first digit falling from 6 to 4.
 *
 * The whole block is one `role="img"` with the final price as its label, so
 * what is announced is "EGP 4,000" and not the three digits the animation
 * happens to pass through on the way. The rolling digits are `aria-hidden`
 * for the same reason: 6 then 5 then 4 is a thing to watch, not a thing to
 * hear.
 *
 * The numbers come from `config/site.ts` today and from the server after the
 * offer stage, which is why nothing here computes anything: it is given a
 * price and it draws it.
 */
export function Price({
  content,
  joinHref,
  instapayHref,
}: {
  content: HomeContent;
  joinHref: string;
  instapayHref: string | null;
}) {
  const { t, locale } = useI18n();
  const { price } = content;
  const { ref, seen } = useSeen<HTMLElement>({ margin: "0px 0px -25% 0px" });

  const figures = useOfferFigures();

  /*
   * Non-breaking spaces while the price is on its way.
   *
   * The sentence keeps its shape and the section keeps its height, so nothing
   * below it jumps when the figure lands. Showing a remembered price here and
   * correcting it a moment later would be the one kind of wrong this page
   * cannot afford.
   */
  const old =
    figures.oldPrice === null ? "\u00A0" : t.nav.money(formatNumber(figures.oldPrice, locale));
  const seatCount = figures.seats === null ? "\u00A0" : formatNumber(figures.seats, locale);

  return (
    <section
      ref={ref}
      id="price"
      className="mx-auto max-w-[1440px] scroll-mt-24 px-4 py-[clamp(56px,8vw,120px)] nav:px-20"
    >
      <h2 className="text-balance text-[clamp(32px,4.6vw,68px)] font-medium leading-[1.25] ltr:leading-[1.04] ltr:tracking-[-0.04em]">
        {price.heading}
      </h2>

      <BigPrice falling={seen} />

      <div className="mt-[clamp(28px,4vw,56px)] grid gap-x-12 gap-y-9 nav:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="text-[clamp(17px,1.4vw,21px)] leading-[1.6]">
            {price.lead(seatCount)}{" "}
            <span className="text-muted">{price.instead(old)}</span>
          </p>
          <p className="mt-3.5 text-[clamp(15px,1.15vw,17px)] leading-[1.6] text-muted">
            {price.how}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <JoinButton to={joinHref}>{price.join}</JoinButton>
            {instapayHref === null ? null : (
              <a
                href={instapayHref}
                className="text-[15px] font-medium underline underline-offset-4 hover:text-ink"
              >
                {price.instapay}
              </a>
            )}
          </div>
        </div>

        <ul className="list-none p-0">
          {price.includes.map((line) => (
            <li
              key={line}
              className="flex items-center gap-3 border-b border-line py-3.5 text-[clamp(15px,1.2vw,18px)] font-medium last:border-b-0"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 20 20"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="flex-none text-green-text"
              >
                <path d="m4 10.5 4 4 8-9" />
              </svg>
              {line}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * The giant figure, with the leading digit rolling down from the old price to
 * the new one.
 *
 * Derived from the two prices rather than written out, so it keeps telling
 * the truth when they change — and they are about to: the offer stage moves
 * both of them to the server. The design's 6 → 5 → 4 is what 6,000 → 4,000
 * happens to produce.
 *
 * `role="img"` with the final price as its label is the whole of what is
 * announced. A screen reader hearing "six, five, four, thousand" would be
 * hearing the animation rather than the price, and there is no reading of
 * that which is useful.
 */
function BigPrice({ falling }: { falling: boolean }) {
  const { t, locale } = useI18n();
  const figures = useOfferFigures();

  /*
   * The space the price will fill, held while it is on its way.
   *
   * `aria-hidden`, because there is nothing to announce yet, and an empty
   * `role="img"` would be announced as an unnamed image. The height is the
   * same as the real thing's, so the sections below do not move when it
   * arrives — which on this page, where everything slides as you scroll,
   * would be the most visible jump on the site.
   */
  if (figures.price === null || figures.oldPrice === null) {
    return (
      <div
        aria-hidden="true"
        className="mt-[clamp(18px,2.4vw,34px)] h-[clamp(96px,17vw,250px)]"
      />
    );
  }

  const now = formatNumber(figures.price, locale);
  const before = formatNumber(figures.oldPrice, locale);

  /*
   * The digits it falls through, from the old leading digit to the new.
   *
   * Only when the two prices are the same length and the old one is larger —
   * otherwise there is no single column that turns one into the other, and
   * the honest thing is to show the price and not animate. A price is not
   * worth being clever with.
   */
  const rollable =
    now.length === before.length && Number(before[0]) > Number(now[0]) && now.length > 1;

  const column = rollable
    ? Array.from(
        { length: Number(before[0]) - Number(now[0]) + 1 },
        (_, step) => String(Number(before[0]) - step),
      )
    : [now[0] ?? ""];

  return (
    <div
      role="img"
      aria-label={t.nav.money(now)}
      className="mt-[clamp(18px,3vw,40px)] flex items-start gap-3 font-medium leading-[0.84]"
    >
      <span aria-hidden="true" className="flex text-[clamp(84px,17vw,250px)] tabular-nums">
        <span className="inline-block h-[1em] overflow-clip align-top">
          <span
            className="block transition-transform duration-[1100ms] ease-[cubic-bezier(.2,.75,.2,1)] motion-reduce:transition-none"
            style={{
              transform: `translateY(${String(falling ? -(column.length - 1) * 100 : 0)}%)`,
            }}
          >
            {column.map((digit) => (
              <span key={digit} className="block h-[1em] leading-[0.84]">
                {digit}
              </span>
            ))}
          </span>
        </span>
        {now.slice(1)}
      </span>

      {/* The currency, small and beside it, as the design sets it. */}
      <small aria-hidden="true" className="mt-[0.5em] text-[clamp(16px,1.6vw,26px)] font-medium text-muted">
        {t.nav.money("").trim()}
      </small>
    </div>
  );
}
