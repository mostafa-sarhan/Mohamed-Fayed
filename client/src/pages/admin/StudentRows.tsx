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
const COLUMNS = [
  { heading: "Student", late: false },
  { heading: "Access", late: false },
  { heading: "Devices", late: false },
  { heading: "Joined", late: true },
  { heading: "Last active", late: true },
] as const;

export function StudentRows({ list }: { list: List }) {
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
            Try again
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
          Loading students…
        </p>
      </Card>
    );
  }

  if (result.students.length === 0) {
    return (
      <Card>
        <p className="px-5 py-10 text-center text-[14px] text-muted">
          {list.q === "" && list.filter === "all"
            ? "No students yet. They appear here as soon as somebody signs up."
            : "Nothing matches that. Try a different search or filter."}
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
                  {COLUMNS.map(({ heading, late }) => (
                    <th
                      key={heading}
                      scope="col"
                      className={`px-3.5 py-3 text-left text-[13px] font-medium text-muted wide:px-5 ${
                        late ? "hidden wide:table-cell" : ""
                      }`}
                    >
                      {heading}
                    </th>
                  ))}
                  <th scope="col" className="w-10">
                    <span className="sr-only">Open</span>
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
                          <p className="truncate text-[13px] text-muted">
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
                        {student.activeDevices} of {student.deviceLimit}
                        {student.flagged && <FlaggedTag />}
                      </span>
                    </td>

                    <td className="hidden whitespace-nowrap px-5 py-3 text-[14px] text-ink wide:table-cell">
                      {formatShortDay(student.joinedAt) ?? "—"}
                    </td>

                    <td className="hidden whitespace-nowrap px-5 py-3 text-[14px] text-muted wide:table-cell">
                      {student.lastActiveAt === null
                        ? "never"
                        : formatLastSeen(student.lastActiveAt).replace(
                            /^active /,
                            "",
                          )}
                    </td>

                    <td
                      className="pr-4 text-right text-muted"
                      aria-hidden="true"
                    >
                      ›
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
                  <p className="truncate text-[13px] text-muted">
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

      <Pager list={list} />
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
      className="truncate text-[14px] font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      {children}
    </Link>
  );
}

function Pager({ list }: { list: List }) {
  const { result } = list;
  if (!result) return null;

  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  if (pages <= 1) return null;

  return (
    <nav
      aria-label="Pages"
      className="mt-4 flex items-center justify-between gap-3 text-[14px] text-muted"
    >
      <PageButton
        disabled={result.page <= 1}
        onClick={() => {
          list.setPage(result.page - 1);
        }}
      >
        Previous
      </PageButton>

      <span aria-live="polite">
        Page {result.page} of {pages}
      </span>

      <PageButton
        disabled={result.page >= pages}
        onClick={() => {
          list.setPage(result.page + 1);
        }}
      >
        Next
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
