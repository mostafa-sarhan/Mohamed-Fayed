import { Link } from "react-router-dom";
import {
  AccessTag,
  Avatar,
  FlaggedTag,
} from "../../components/admin/StatusTag";
import { Spinner } from "../../components/auth/Spinner";
import {
  formatLastSeen,
  formatShortDay,
} from "../../features/admin/format-date";
import {
  studentSearchParams,
  type StudentRow,
} from "../../features/admin/students.api";
import type { useStudentList } from "../../features/admin/useStudentList";
import { useI18n } from "../../i18n/useAdminI18n";
import type { AdminDictionary } from "../../i18n/types";

type List = ReturnType<typeof useStudentList>;

/**
 * The rows, as a table on a desktop and as a list of cards on a phone.
 *
 * Two shapes of the same data, and the phone one is not a squeezed table:
 * six columns at 390px would be unreadable whatever the CSS did. Both are
 * built from the same array in the same order, and each row — in either
 * shape — is one link wrapping the whole row, so the target is the size of
 * the row rather than the size of the name.
 */
/** The table's columns, and which two wait for a wider window. */
const COLUMNS = ["student", "access", "devices", "joined", "lastActive"] as const;

/** The last two wait for 1120px; see the note on the table below. */
const LATE: ReadonlySet<string> = new Set(["joined", "lastActive"]);

export function StudentRows({ list }: { list: List }) {
  const { t, locale } = useI18n();
  const words = t.admin.students;
  const clock = t.admin.time;
  const numbers = new Intl.NumberFormat(locale);

  const { result, loading, problem } = list;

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
  // changing a filter does not empty the page and shift everything below it.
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

  if (result.students.length === 0) {
    return (
      <Card>
        <p className="px-5 py-10 text-center text-[14px] text-muted">
          {list.q === "" && list.filter === "all" ? words.emptyAll : words.emptySearch}
        </p>
      </Card>
    );
  }

  return (
    <>
      <div
        // `aria-busy` rather than replacing the rows: a screen reader is told
        // the list is updating, and everyone else keeps something to read.
        aria-busy={loading}
        className={`transition-opacity duration-200 ${loading ? "opacity-55" : "opacity-100"}`}
      >
        <Card>
          {/*
            -- the table, from 900px up -------------------------------

            "Joined" and "Last active" wait for 1120px. Between 900px and
            there — a small laptop, a tablet turned sideways — the sidebar
            leaves about 600px, and six columns of dates and counts do not
            fit in it without the page sliding sideways under the heading.
            The two that go are the two that are also on the student's own
            page, a click away.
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
                  <th scope="col" className="w-10">
                    <span className="sr-only">{words.table.open}</span>
                  </th>
                </tr>
              </thead>

              <tbody>
                {result.students.map((student) => (
                  /*
                    `relative` on the row, not only on the cell: without it the
                    stretched overlay below resolves against whatever ancestor
                    happens to be positioned, and ends up an invisible sheet
                    over the whole page that swallows the filters' clicks.
                  */
                  <tr
                    key={student.id}
                    className="relative border-b border-line last:border-b-0"
                  >
                    <td className="px-3.5 py-3 wide:px-5">
                      <div className="flex items-center gap-3">
                        <Avatar name={student.name} />
                        <div className="min-w-0">
                          {/*
                            The link is on the name and stretched over the row
                            with an inset overlay, so the whole row is clickable
                            without nesting a table row inside an anchor, which
                            is not valid HTML and which screen readers announce
                            as one enormous link.
                          */}
                          <RowLink student={student} list={list}>
                            {student.name}
                          </RowLink>
                          {/* An address is Latin on an Arabic page too. */}
                          <p dir="ltr" className="truncate text-start text-[13px] text-muted">
                            {student.email}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-3.5 py-3 wide:px-5">
                      <AccessTag access={student.access} />
                    </td>

                    <td className="px-3.5 py-3 text-[14px] text-ink wide:px-5">
                      <span className="inline-flex items-center gap-2 whitespace-nowrap">
                        {words.table.ofLimit(
                          numbers.format(student.activeDevices),
                          numbers.format(student.deviceLimit),
                        )}
                        {student.flagged && <FlaggedTag />}
                      </span>
                    </td>

                    <td className="hidden whitespace-nowrap px-5 py-3 text-[14px] text-ink wide:table-cell">
                      {formatShortDay(student.joinedAt, locale) ?? "—"}
                    </td>

                    <td className="hidden whitespace-nowrap px-5 py-3 text-[14px] text-muted wide:table-cell">
                      {student.lastActiveAt === null
                        ? clock.never
                        : formatLastSeen(student.lastActiveAt, locale, clock)}
                    </td>

                    {/* The chevron points the way the row opens, which is
                        the way the page is read. */}
                    <td className="pe-4 text-end text-muted" aria-hidden="true">
                      <span className="flip-rtl inline-block">›</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* -- the list, below 900px ---------------------------------- */}
          <ul className="m-0 list-none p-0 nav:hidden">
            {result.students.map((student) => (
              <li
                key={student.id}
                className="relative flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-b-0"
              >
                <Avatar name={student.name} size={40} />

                <div className="min-w-0 flex-1">
                  <RowLink student={student} list={list}>
                    {student.name}
                  </RowLink>
                  <p dir="ltr" className="truncate text-start text-[13px] text-muted">
                    {student.email}
                  </p>
                </div>

                <div className="flex flex-none flex-col items-end gap-1.5">
                  <AccessTag access={student.access} />
                  {student.flagged && <FlaggedTag />}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Pager list={list} t={t} locale={locale} />
    </>
  );
}

/** The whole row, as one link. */
function RowLink({
  student,
  list,
  children,
}: {
  student: StudentRow;
  list: List;
  children: React.ReactNode;
}) {
  const params = studentSearchParams(list.query);
  const back = params.size === 0 ? "" : `?${params.toString()}`;

  return (
    <Link
      // The view travels with the link, so coming back from this student
      // restores the filter, the search and the page they were found on.
      to={{ pathname: `/admin/students/${student.id}`, search: back }}
      // `block`, because `truncate` is overflow and text-overflow, neither
      // of which an inline box obeys — a long name ran off the start edge of
      // a narrow phone instead of ending in an ellipsis. The direction is on
      // the `<bdi>` inside and not here: a name is whatever the student wrote
      // and keeps its own order, but it must still sit on the row's own side,
      // and `dir="auto"` on this block sent a Latin name to the other end of
      // an Arabic row. See CourseModuleCard.
      className="block truncate text-start text-[14px] font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <bdi dir="auto">{children}</bdi>
    </Link>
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
      className="h-11 cursor-pointer rounded-full border-0 bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line disabled:cursor-not-allowed disabled:opacity-40 nav:h-[34px]"
    >
      {children}
    </button>
  );
}

/** The bordered box the rows sit in, matching the Account page's cards. */
function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 overflow-hidden rounded-[16px] bg-surface shadow-[inset_0_0_0_1px_var(--line)]">
      {children}
    </div>
  );
}
