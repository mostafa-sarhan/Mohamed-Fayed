import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { STUDENT_FILTERS, studentExportUrl, type StudentFilter } from "../../features/admin/students.api";
import { useStudentList } from "../../features/admin/useStudentList";
import { StudentRows } from "./StudentRows";

const TAB_LABELS: Record<StudentFilter, string> = {
  all: "All",
  enrolled: "Enrolled",
  unpaid: "Unpaid",
  suspended: "Suspended",
  flagged: "Flagged",
};

/**
 * Everyone who has signed up.
 *
 * The whole page is a function of the address: the filter, the search and the
 * page number are read from it and written back to it, so Back works, reload
 * works, and the link the owner sends themselves on their phone opens what
 * they were looking at. See `useStudentList` for the two problems that come
 * with that — waiting, and races — and how they are handled.
 */
export function StudentsPage() {
  const list = useStudentList();
  const location = useLocation();
  const searchBox = useRef<HTMLInputElement>(null);

  // Arriving from "Find a student" or ⌘K: the search is the reason they came.
  const arrival: unknown = location.state;
  useEffect(() => {
    const asked =
      typeof arrival === "object" &&
      arrival !== null &&
      (arrival as { focus?: unknown }).focus === "search";

    if (asked) {
      searchBox.current?.focus();
      searchBox.current?.select();
    }
  }, [arrival]);

  const counts = list.result?.counts;
  const total = counts?.all;
  const enrolled = counts?.enrolled;

  return (
    <div className="pt-4 nav:pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1
            tabIndex={-1}
            className="m-0 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none"
          >
            Students
          </h1>

          {/*
            The subtitle holds its height while the first answer is on its
            way, so the filters and the table below do not jump down the page
            the moment it lands.
          */}
          <p className="mt-2 min-h-5 text-[14px] text-muted">
            {total === undefined
              ? "\u00A0"
              : `${total} ${total === 1 ? "account" : "accounts"} · ${String(enrolled ?? 0)} enrolled`}
          </p>
        </div>

        {/*
          A plain link, not a fetch. The browser downloads it with the session
          cookie attached, shows its own progress, and saves it under the name
          the server gives — none of which is worth reimplementing, and a blob
          held in memory would undo the streaming on the other end.
        */}
        {/*
          Desktop only, as the design has it. A spreadsheet downloaded onto a
          phone has nowhere useful to go, and the owner who wants one is at
          the machine they will open it on.
        */}
        <a
          href={studentExportUrl(list.query)}
          className="hidden h-11 flex-none items-center rounded-full bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink nav:inline-flex nav:h-[38px]"
        >
          Export CSV
        </a>
      </div>

      {/* -- the search, and the tabs ------------------------------------- */}
      <div className="mt-5 flex flex-col-reverse gap-3 nav:mt-6 nav:flex-row nav:items-center nav:justify-between">
        <div
          role="tablist"
          aria-label="Filter students"
          className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 nav:mx-0 nav:gap-1 nav:rounded-full nav:bg-chip nav:p-1 nav:px-1"
        >
          {STUDENT_FILTERS.map((name) => {
            const chosen = list.filter === name;
            return (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={chosen}
                onClick={() => {
                  list.setFilter(name);
                }}
                className={[
                  "inline-flex h-11 flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13.5px] font-semibold",
                  "transition-colors duration-200 nav:h-[34px] nav:px-3.5",
                  chosen
                    ? "bg-ink text-surface shadow-none nav:bg-surface nav:text-ink nav:shadow-[0_1px_2px_var(--ring)]"
                    : "bg-surface text-muted shadow-[inset_0_0_0_1px_var(--line)] hover:text-ink nav:bg-transparent nav:shadow-none",
                ].join(" ")}
              >
                {TAB_LABELS[name]}
                <span className={chosen ? "opacity-70" : "opacity-60"}>
                  {counts === undefined ? "" : counts[name]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative flex-none nav:w-[300px]">
          <svg
            width="15"
            height="15"
            viewBox="0 0 20 20"
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
          >
            <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="m13.2 13.2 3.3 3.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>

          <input
            ref={searchBox}
            type="search"
            value={list.typed}
            onChange={(event) => {
              list.setTyped(event.target.value);
            }}
            aria-label="Search name or email"
            placeholder="Search name or email"
            // 16px on a phone: anything smaller and Safari zooms the page in
            // when the field is focused, which cannot be zoomed back out.
            className="h-12 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-[16px] text-ink outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted focus:border-ink focus:shadow-[0_0_0_3px_var(--ring)] nav:h-[42px] nav:text-[14px]"
          />
        </div>
      </div>

      <StudentRows list={list} />
    </div>
  );
}
