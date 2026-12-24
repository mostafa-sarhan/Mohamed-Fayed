import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import { clock } from "../course/lengths";
import { moduleNumber } from "../course/numbering";
import type { ContentModule, Mark, Row } from "./rows";

/**
 * The course written out: every module, and under it every lesson as a
 * full-width row.
 *
 * The rows are the whole page, so what a row is allowed to say is the whole
 * of its design:
 *
 * - **A name is never cut and never changed.** It is the owner's, it arrives
 *   from the server, and it is printed inside a `<bdi dir="auto">` because he
 *   writes some modules in Arabic and some in English — "AI Tools" next to
 *   "أساسيات الذكاء الاصطناعي" — and the page's own direction is no guide to
 *   which. Left to inherit, an English name on the Arabic page throws its
 *   trailing punctuation to the wrong end.
 * - **The lesson numbers run on through the course.** The fourth lesson is 4
 *   whether it is the first of module 01 or the last of module 00, because
 *   that is how somebody refers to it — "lesson 19" — and how the design
 *   numbers them.
 * - **Nothing here is a secret.** No file name, no storage path, no hidden
 *   lesson: this draws the same public outline the course page draws, and
 *   that outline has none of those in it.
 *
 * The padlock is a picture and nothing more. What keeps a lesson shut is the
 * server, which this page never asks for a film — every locked row is a link
 * to the payment section, not to a lesson.
 */

export function Modules({ modules }: { modules: ContentModule[] }) {
  return (
    <ol className="co-modules co-wide">
      {modules.map((module, index) => (
        <li key={module.key}>
          <h2>
            <small aria-hidden="true">{moduleNumber(index)}</small>
            <bdi dir="auto">{module.title}</bdi>
          </h2>

          {/* A module with no visible lessons keeps its name and its
              sentence, and simply has no rows. That is a real state — a
              module filmed but not published yet — and an empty heading
              with nothing under it says so honestly. */}
          {module.summary === null ? null : <p dir="auto">{module.summary}</p>}

          {module.rows.length === 0 ? null : (
            <ol className="co-rows">
              {module.rows.map((row) => (
                <LessonRow key={row.lesson.id} row={row} />
              ))}
            </ol>
          )}
        </li>
      ))}
    </ol>
  );
}

function LessonRow({ row }: { row: Row }) {
  const { t, locale } = useI18n();
  const { lesson } = row;
  const length = clock(lesson.durationSec, locale);
  const number = formatNumber(row.number, locale);

  /*
   * One label for the whole row, not four things to read in turn.
   *
   * A row holds a number, a name, a mark and a length. Read separately that
   * is four fragments per lesson and over a hundred and fifty on this page.
   * The link says the number, the name and what the mark means — "2. طريقة
   * التعلم, مقفول، بيتفتح مع الكورس" — and everything inside it is hidden
   * from the reading, so it is said once.
   */
  const mark = t.content.marks[row.mark];

  return (
    <li>
      <Link to={row.href} className={`is-${row.mark}`} aria-label={t.content.row(number, lesson.title, mark)}>
        <span className="co-mark" aria-hidden="true">
          <MarkGlyph mark={row.mark} />
        </span>

        <span className="co-name" aria-hidden="true">
          <span>{number}.</span>
          <bdi dir="auto">{lesson.title}</bdi>
        </span>

        <span className="co-end" aria-hidden="true">
          {/* The word beside a free lesson, as the design prints it. A
              student's rows never carry it: everything is open to him. */}
          {row.mark === "free" ? <em>{t.content.freeWord}</em> : null}
          {length === null ? null : <time>{length}</time>}
        </span>
      </Link>
    </li>
  );
}

/**
 * The four marks. Each is hidden from a screen reader, because the row's own
 * label already says what it means — a shape with its own label inside a
 * labelled link is the same thing said twice.
 */
function MarkGlyph({ mark }: { mark: Mark }) {
  if (mark === "locked") {
    return (
      <svg
        width="19"
        height="19"
        viewBox="0 0 20 20"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="4" y="9" width="12" height="8.5" rx="2" />
        <path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" />
      </svg>
    );
  }

  if (mark === "done") {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 20 20"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4.5 10.5 8.5 14.5 15.5 6.5" />
      </svg>
    );
  }

  return (
    <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 3v14l12-7z" fill="currentColor" />
    </svg>
  );
}

/**
 * What the page shows while it is still asking.
 *
 * Rows of exactly the real rows' height, so the lessons arriving moves
 * nothing: the heading stays where it is and nobody loses their place. They
 * are hidden from a screen reader entirely and the list says it is loading
 * once, because eight empty rows read out as eight empty rows is noise.
 */
export function WaitingRows({ count = 6 }: { count?: number }) {
  const { t } = useI18n();

  return (
    <div className="co-modules co-wide">
      <ol className="co-rows" aria-busy="true" aria-label={t.content.loading}>
        {Array.from({ length: count }, (_, index) => (
          <li key={index} aria-hidden="true">
            <div className="co-row">
              <span className="co-mark" />
              <span className="co-name">
                <span className="co-ghost is-name" />
              </span>
              <span className="co-end">
                <span className="co-ghost is-length" />
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
