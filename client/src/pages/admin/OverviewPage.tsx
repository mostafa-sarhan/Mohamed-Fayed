import { useCallback, useEffect, useState } from "react";
import { Spinner } from "../../components/auth/Spinner";
import { describeAccountError } from "../../features/admin/account-errors";
import { formatLongDay, monthName } from "../../features/admin/format-date";
import { formatEgp } from "../../features/admin/money";
import { getOverview, type Overview } from "../../features/admin/overview.api";
import { useI18n } from "../../i18n/useAdminI18n";
import type { AdminDictionary } from "../../i18n/types";
import { MonthStrip } from "./OverviewMonth";
import { SeatsCard } from "./OverviewSeats";
import { WaitingList } from "./OverviewWaiting";

/**
 * The first page: what the month has brought in, when it came, and what is
 * waiting to be done.
 *
 * Everything on it is read from one answer, and none of it is worked out
 * here. The seats in particular are the server's count, the same one the
 * price the student is quoted comes from — two counts of the same thing is
 * how a dashboard ends up contradicting the page it is about.
 *
 * The order changes on a phone: the sentence, then what is waiting, then the
 * last fortnight, then the seats. A month of blocks is something to study;
 * a list of things to do is something to act on, and the second belongs
 * above the fold on the screen that has least of it.
 */
export function OverviewPage() {
  const { t, locale } = useI18n();
  const words = t.admin.overview;

  const [overview, setOverview] = useState<Overview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(
    async (signal: AbortSignal) => {
      try {
        const answer = await getOverview(signal);
        if (signal.aborted) return;
        setOverview(answer);
        setProblem(null);
      } catch (thrown) {
        if (signal.aborted) return;
        setProblem(describeAccountError(thrown, t.admin.errors).message ?? t.admin.errors.generic);
      }
    },
    [t.admin.errors],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => {
      controller.abort();
    };
  }, [load, reloadKey]);

  if (problem !== null) {
    return (
      <div className="pt-4 nav:pt-5">
        <PageName t={t} />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="m-0 text-[14px] text-danger">
            {problem}
          </p>
          <button
            type="button"
            onClick={() => {
              setProblem(null);
              setReloadKey((key) => key + 1);
            }}
            className="h-11 cursor-pointer rounded-full border-0 bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink nav:h-[34px]"
          >
            {t.admin.common.tryAgain}
          </button>
        </div>
      </div>
    );
  }

  if (overview === null) {
    return (
      <div className="pt-4 nav:pt-5">
        <PageName t={t} />
        <p className="mt-4 flex items-center gap-2.5 text-[14px] text-muted">
          <Spinner className="h-4 w-4" />
          {words.loading}
        </p>
      </div>
    );
  }

  const sold = overview.joined > 0;

  return (
    <div className="pt-4 nav:pt-5">
      <PageName t={t} />

      {/*
        One grid, two orders. The columns and rows are named at `nav:` so the
        phone keeps the DOM order — which is the phone order — and the
        computer puts the seats beside the sentence without either of them
        moving in the markup.
      */}
      <div className="grid grid-cols-1 gap-9 nav:grid-cols-[minmax(0,1fr)_auto] nav:gap-x-12 nav:gap-y-10">
        <section className="nav:col-start-1 nav:row-start-1">
          <p className="m-0 text-[13px] text-muted">{formatLongDay(overview.today, locale)}</p>

          {/*
            The sentence is the page's headline to look at, and it is not
            its heading: the heading is the section's name, where every
            other page of the dashboard puts it and where moving between
            pages expects to find it. Two `h1`s would be two answers to
            "what page am I on".
          */}
          <p className="m-0 mt-2 max-w-[22ch] text-[32px] font-medium leading-[1.12] tracking-[-0.045em] text-ink nav:text-[40px] rtl:tracking-normal">
            {sold
              ? words.took(
                  formatEgp(overview.takenCents, t.admin.common, overview.currency),
                  monthName(overview.today, locale),
                  words.students(overview.joined),
                )
              : words.firstDay}
          </p>
        </section>

        <div className="nav:col-span-2 nav:row-start-3">
          <WaitingList waiting={overview.waiting} />
        </div>

        <div className="nav:col-span-2 nav:row-start-2">
          <MonthStrip
            days={overview.month.days}
            today={overview.today}
            currency={overview.currency}
          />
        </div>

        <div className="nav:col-start-2 nav:row-start-1">
          <SeatsCard offer={overview.offer} currency={overview.currency} />
        </div>
      </div>
    </div>
  );
}

/**
 * The page's name, for a screen reader and for the focus that follows a
 * move between pages.
 *
 * Out of sight because the design does not draw it: the frame says which
 * section is open, and the page itself opens with the sentence. It is still
 * here because the name is what a reader arriving on this page needs first,
 * and because the focus that follows a click in the sidebar lands on it.
 */
function PageName({ t }: { t: AdminDictionary }) {
  return (
    <h1 tabIndex={-1} className="sr-only focus:outline-none">
      {t.admin.nav.sectionNames.overview}
    </h1>
  );
}
