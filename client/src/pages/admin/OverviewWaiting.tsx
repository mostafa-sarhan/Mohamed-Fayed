import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { OverviewWaiting } from "../../features/admin/overview.api";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * "Waiting for you".
 *
 * Only what is actually wrong, each line saying what it costs and opening
 * the page that mends it. When there is nothing, it says so — an empty
 * heading with nothing under it reads as a page that failed to load.
 *
 * Transfers come first: somebody has paid and is waiting on the owner.
 */
export function WaitingList({ waiting }: { waiting: OverviewWaiting }) {
  const { t } = useI18n();
  const words = t.admin.overview.waiting;

  const rows: ReactNode[] = [];

  if (waiting.transfers > 0) {
    rows.push(
      <Row
        key="transfers"
        title={words.transfers.title(waiting.transfers)}
        body={words.transfers.body}
        action={words.transfers.action}
        to={{ pathname: "/admin/payments", search: "?tab=pending" }}
      />,
    );
  }

  if (waiting.lessonsWithoutVideo > 0) {
    rows.push(
      <Row
        key="lessons"
        title={words.lessonsWithoutVideo.title(words.lessons(waiting.lessonsWithoutVideo))}
        body={words.lessonsWithoutVideo.body}
        action={words.lessonsWithoutVideo.action}
        to="/admin/course"
      />,
    );
  }

  if (waiting.modulesWithoutTitle > 0) {
    rows.push(
      <Row
        key="modules"
        title={words.modulesWithoutTitle.title(words.modules(waiting.modulesWithoutTitle))}
        body={words.modulesWithoutTitle.body}
        action={words.modulesWithoutTitle.action}
        to="/admin/course"
      />,
    );
  }

  if (waiting.courseUnpublished) {
    rows.push(
      <Row
        key="course"
        title={words.courseUnpublished.title}
        body={words.courseUnpublished.body}
        action={words.courseUnpublished.action}
        to="/admin/course"
      />,
    );
  }

  if (waiting.noPrice) {
    rows.push(
      <Row
        key="price"
        title={words.noPrice.title}
        body={words.noPrice.body}
        action={words.noPrice.action}
        to="/admin/settings"
      />,
    );
  }

  if (waiting.noWhatsappNumber) {
    rows.push(
      <Row
        key="whatsapp"
        title={words.noWhatsappNumber.title}
        body={words.noWhatsappNumber.body}
        action={words.noWhatsappNumber.action}
        to="/admin/settings"
      />,
    );
  }

  if (waiting.flaggedStudents > 0) {
    rows.push(
      <Row
        key="flagged"
        title={words.flaggedStudents.title(
          t.admin.overview.students(waiting.flaggedStudents),
        )}
        body={words.flaggedStudents.body}
        action={words.flaggedStudents.action}
        to={{ pathname: "/admin/students", search: "?filter=flagged" }}
      />,
    );
  }

  return (
    <section>
      <h2 className="m-0 flex flex-wrap items-baseline gap-x-2 text-[17px] font-medium tracking-[-0.02em] text-ink rtl:tracking-normal">
        {words.title}
        {rows.length > 0 ? (
          <span className="text-[15px] font-normal tabular-nums text-muted">{rows.length}</span>
        ) : null}
      </h2>

      {rows.length === 0 ? (
        <p className="m-0 mt-3 text-[14px] text-muted">{words.nothing}</p>
      ) : (
        <ul className="m-0 mt-1 list-none border-t border-line p-0">{rows}</ul>
      )}
    </section>
  );
}

function Row({
  title,
  body,
  action,
  to,
}: {
  title: string;
  body: string;
  action: string;
  to: string | { pathname: string; search: string };
}) {
  return (
    <li className="flex flex-col items-start gap-3 border-b border-line py-4 nav:flex-row nav:items-center nav:justify-between nav:gap-6">
      <div className="min-w-0">
        <p className="m-0 text-start text-[15px] font-semibold text-ink">{title}</p>
        <p className="m-0 mt-0.5 text-start text-[13px] leading-[1.5] text-muted">{body}</p>
      </div>

      {/*
        Full width and 44px on a phone, where it is a thumb target under the
        line it belongs to; the design's pill from 900px up.
      */}
      <Link
        to={to}
        className="inline-flex h-11 flex-none items-center justify-center rounded-full bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink nav:h-[38px]"
      >
        {action}
      </Link>
    </li>
  );
}
