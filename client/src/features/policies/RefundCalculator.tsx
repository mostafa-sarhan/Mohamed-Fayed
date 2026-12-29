import { useId, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import { REFUND_DAYS, REFUND_WATCHED_PERCENT, verdictOf } from "./refund-rule";

/**
 * "Would I get my money back?" — worked out on the page, beside the rule.
 *
 * It explains and nothing else. There is no request behind it, it knows
 * nothing about anybody's payment, and pressing a chip changes no state that
 * outlives the page: somebody reading a policy wants to know what the policy
 * says about a case, and the honest way to show that is to let them set the
 * case. The real decision is made by a person reading an email.
 *
 * Both halves come from refund-rule.ts, so the chips, the verdict and the
 * sentences above all move together if the policy changes.
 *
 * Reachable and announced:
 *
 * - The days are real buttons in a fieldset with a legend, so they are
 *   tabbable and each one is read with the question it answers.
 *   `aria-pressed` says which is chosen; lighting the ones before it is a
 *   picture of "how far in you are" and is left to CSS.
 * - The slider is a range input and nothing more, with its value in the
 *   label so it is read on every step rather than only looked at.
 * - The verdict is an `output` with `aria-live="polite"`, which is what makes
 *   a change announced instead of silent. Polite and not assertive: it
 *   changes on every step of the slider and should wait its turn.
 */
export function RefundCalculator() {
  const { t, locale } = useI18n();
  const [days, setDays] = useState(3);
  const [watched, setWatched] = useState(8);
  const sliderId = useId();

  const words = t.policies.refund.calculator;
  const verdict = verdictOf(days, watched);

  const said =
    verdict === "inTime"
      ? words.verdicts.inTime(REFUND_WATCHED_PERCENT)
      : verdict === "tooLate"
        ? words.verdicts.tooLate(REFUND_DAYS)
        : words.verdicts.watchedTooMuch(REFUND_WATCHED_PERCENT);

  /*
   * One chip per day, and a last one for "longer than that".
   *
   * The last chip is the only one that is not a number of days: it stands for
   * anything past the deadline, so it carries REFUND_DAYS + 1 and is labelled
   * in words. Its "+7" is a picture; `aria-label` is what is read.
   */
  const chips = [
    ...Array.from({ length: REFUND_DAYS }, (_, index) => ({
      value: index + 1,
      shown: formatNumber(index + 1, locale),
      label: formatNumber(index + 1, locale),
      over: false,
    })),
    {
      value: REFUND_DAYS + 1,
      shown: `+${formatNumber(REFUND_DAYS, locale)}`,
      label: words.more,
      over: true,
    },
  ];

  return (
    <div className="pl-calc">
      <fieldset>
        <legend>{words.days}</legend>
        <div className="pl-days">
          {chips.map((chip) => (
            <button
              key={chip.value}
              type="button"
              aria-label={chip.label}
              aria-pressed={chip.value === days}
              data-lit={chip.value <= days}
              data-over={chip.over}
              onClick={() => setDays(chip.value)}
            >
              {chip.shown}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="pl-watched">
        <label htmlFor={sliderId}>
          {words.watched}
          {/* Isolated: a percentage is read left to right inside an Arabic
              line, and without this the sign lands on the wrong side. */}
          <b>
            <bdi>{formatNumber(watched, locale)}%</bdi>
          </b>
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={100}
          value={watched}
          style={{ ["--watched" as string]: `${String(watched)}%` }}
          onChange={(event) => setWatched(Number(event.target.value))}
        />
      </div>

      <output className="pl-verdict" aria-live="polite">
        {said.title}
        <small>{said.note}</small>
      </output>
    </div>
  );
}
