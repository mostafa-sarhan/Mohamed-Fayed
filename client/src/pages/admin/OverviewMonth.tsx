import { useEffect, useRef, useState } from "react";
import { dayOfMonth, formatDayAndMonth, monthName } from "../../features/admin/format-date";
import { formatEgp } from "../../features/admin/money";
import type { OverviewDay } from "../../features/admin/overview.api";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * The month, a day at a time.
 *
 * One block per student who joined that day, stacked upwards, with the day
 * number under it. A computer gets the whole month; a phone gets the last
 * fortnight, because thirty-one columns on a 320px screen is thirty-one
 * columns nobody can hit.
 *
 * Nothing scrolls sideways. When a day has more students than the track is
 * tall, the blocks shrink to fit — `min()` in the height does it in CSS, so
 * the day with eleven in it stays inside its row with no measuring here and
 * no layout that depends on having measured.
 */

/** How many days a phone shows. The design's fortnight. */
const PHONE_DAYS = 14;

/*
 * Where the whole month replaces the fortnight: `min-[600px]:`, below.
 *
 * The design's own line, and not the dashboard's usual 900px — the sidebar
 * is already gone by 900, so a tablet at 768 has the whole width of the
 * page and room for all thirty-one days. It is written out at each use
 * rather than held in a constant, because Tailwind reads these files as
 * text: a class name built by joining two strings is a class name it never
 * sees, and never builds.
 */

/** The tallest a block gets, and the gap between two of them. */
const BLOCK = 22;
const GAP = 3;

export function MonthStrip({
  days,
  today,
  currency,
}: {
  days: OverviewDay[];
  today: string;
  currency: string;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.overview.month;

  const [open, setOpen] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);

  /*
   * A press anywhere else puts the label away.
   *
   * Pointer rather than click, so a drag that starts outside closes it on
   * the way down rather than on a click that may never come.
   */
  useEffect(() => {
    if (open === null) return;

    function away(event: PointerEvent): void {
      const target = event.target;
      if (target instanceof Node && strip.current?.contains(target) === true) return;
      setOpen(null);
    }

    window.addEventListener("pointerdown", away);
    return () => {
      window.removeEventListener("pointerdown", away);
    };
  }, [open]);

  const tallest = Math.max(1, ...days.map((day) => day.joined));

  // The fortnight *ending today*, not the last fourteen boxes of the month:
  // on the 3rd those would be days nobody has lived through yet.
  const upToToday = days.filter((day) => day.day <= today);
  const phone = (upToToday.length === 0 ? days : upToToday).slice(-PHONE_DAYS);

  const first = days[0];

  return (
    <section ref={strip}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="m-0 text-[17px] font-medium tracking-[-0.02em] text-ink rtl:tracking-normal">
          {/* The month on a computer, the fortnight on a phone. */}
          <span className="hidden min-[600px]:inline">
            {words.title(first === undefined ? "" : monthName(first.day, locale))}
          </span>
          <span className="min-[600px]:hidden">{words.fortnight}</span>
        </h2>
        <p className="m-0 text-[13px] text-muted">{words.key}</p>
      </div>

      <div className="mt-5 min-[600px]:hidden">
        <Days days={phone} today={today} tallest={tallest} currency={currency} open={open} onOpen={setOpen} />
      </div>
      <div className="mt-5 hidden min-[600px]:block">
        <Days days={days} today={today} tallest={tallest} currency={currency} open={open} onOpen={setOpen} />
      </div>
    </section>
  );
}

function Days({
  days,
  today,
  tallest,
  currency,
  open,
  onOpen,
}: {
  days: OverviewDay[];
  today: string;
  tallest: number;
  currency: string;
  open: string | null;
  onOpen: (day: string | null) => void;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.overview.month;

  /*
   * The track is as tall as the busiest day wants, between a floor and a
   * ceiling — the design's own four blocks and six.
   *
   * Above the ceiling the blocks shrink instead of the row growing: a month
   * with one spectacular day should not push the rest of the page down by
   * the height of that day. The floor keeps a quiet month from becoming a
   * line of 22px squares, each of which is something to press. A day cannot
   * be 44px wide — fourteen of those do not fit on a phone — but it can be
   * tall enough for a thumb, and the same day is a row on the Payments page
   * for anyone who misses it.
   */
  const rows = Math.min(6, Math.max(4, tallest));
  const track = rows * BLOCK + (rows - 1) * GAP;

  return (
    <div className="grid" style={{ gridTemplateColumns: `repeat(${String(days.length)}, minmax(0, 1fr))` }}>
      {days.map((day, at) => (
        <Day
          key={day.day}
          day={day}
          isToday={day.day === today}
          isFuture={day.day > today}
          track={track}
          currency={currency}
          isOpen={open === day.day}
          onOpen={onOpen}
          /* Which way the label opens, so it never leaves the page. */
          lean={at < 4 ? "start" : at > days.length - 5 ? "end" : "middle"}
        />
      ))}

      {days.map((day) => (
        <p
          key={`${day.day}-number`}
          dir="ltr"
          className={`m-0 mt-2 border-t pt-1.5 text-center text-[11px] tabular-nums ${
            day.day === today
              ? "border-rule-strong font-semibold text-ink"
              : day.day > today
                ? "border-line text-field opacity-60"
                : "border-line text-muted"
          }`}
        >
          {dayOfMonth(day.day, locale)}
          {day.day === today ? <span className="sr-only"> {words.today}</span> : null}
        </p>
      ))}
    </div>
  );
}

function Day({
  day,
  isToday,
  isFuture,
  track,
  currency,
  isOpen,
  onOpen,
  lean,
}: {
  day: OverviewDay;
  isToday: boolean;
  isFuture: boolean;
  track: number;
  currency: string;
  isOpen: boolean;
  onOpen: (day: string | null) => void;
  lean: "start" | "middle" | "end";
}) {
  const { t, locale } = useI18n();
  const words = t.admin.overview;

  const when = formatDayAndMonth(day.day, locale);
  const label =
    day.joined === 0
      ? words.month.nobody(when)
      : words.month.dayLabel(
          when,
          words.students(day.joined),
          formatEgp(day.amountCents, t.admin.common, currency),
        );

  const blocks = Array.from({ length: day.joined }, (_, at) => at);

  return (
    <div className="relative flex min-w-0 flex-col justify-end" style={{ height: `${String(track)}px` }}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={day.joined === 0 ? undefined : isOpen}
        /*
          Opening, never toggling.

          A tap is a pointerenter and then a click, so a day that toggled
          would open under the finger and shut again before it was read. It
          closes the way it opened: the pointer leaves, or a press lands
          somewhere else on the page.
        */
        onClick={() => {
          if (day.joined > 0) onOpen(day.day);
        }}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse" && day.joined > 0) onOpen(day.day);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse" && isOpen) onOpen(null);
        }}
        onFocus={() => {
          if (day.joined > 0) onOpen(day.day);
        }}
        onBlur={() => {
          if (isOpen) onOpen(null);
        }}
        className="flex h-full w-full cursor-default flex-col-reverse items-center justify-start gap-[3px] rounded-[4px] px-[2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {blocks.map((at) => (
          <span
            key={at}
            aria-hidden="true"
            className={`w-full max-w-[22px] flex-none rounded-[4px] ${
              isFuture ? "bg-chip opacity-50" : "bg-ink"
            }`}
            // The ceiling and the share of the track, whichever is smaller:
            // eleven in a day shrink to fit rather than running over the row.
            style={{
              height: `min(${String(BLOCK)}px, calc((${String(track)}px - ${String(
                (day.joined - 1) * GAP,
              )}px) / ${String(day.joined)}))`,
            }}
          />
        ))}
      </button>

      {isOpen && day.joined > 0 ? (
        <div
          role="status"
          /*
            Over a day in the middle it is centred; over the first days and
            the last it opens inwards instead. A label is 230px wide and a
            phone is 320px, so a centred one on the 1st would hang off the
            edge of the page and take the whole page sideways with it.
          */
          className={[
            "absolute bottom-full z-10 mb-2 w-max max-w-[230px] rounded-[10px] bg-ink px-3 py-2 text-[12px] leading-[1.5] text-bg shadow-[0_10px_30px_-12px_var(--shadow)]",
            lean === "start"
              ? "start-0"
              : lean === "end"
                ? "end-0"
                : "start-1/2 -translate-x-1/2 rtl:translate-x-1/2",
          ].join(" ")}
        >
          <p className="m-0 font-semibold">{label}</p>
          <ul className="m-0 mt-1 list-none p-0">
            {day.emails.slice(0, 6).map((email) => (
              <li key={email} dir="ltr" className="truncate text-start opacity-80">
                {email}
              </li>
            ))}
          </ul>
          {day.emails.length > 6 ? (
            <p className="m-0 mt-1 opacity-80">{words.month.more(day.emails.length - 6)}</p>
          ) : null}
        </div>
      ) : null}

      {isToday ? <span className="sr-only">{words.month.today}</span> : null}
    </div>
  );
}
