import { Link } from "react-router-dom";
import { DragHandle } from "../../components/admin/DragHandle";
import { MoveButtons } from "../../components/admin/MoveButtons";
import { Switch } from "../../components/admin/Switch";
import type { LessonSummary, VideoStatus } from "../../features/admin/course.api";
import { describeVideo, duration } from "../../features/admin/video-status";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * One lesson, in the list.
 *
 * One set of markup for both layouts, rearranged by wrapping rather than
 * written twice. Two blocks with `hidden` on one of them would be easier to
 * read against the design, and it is how this started — but it puts every
 * control in the page twice, which means two buttons called "Move A up" and
 * two switches called "Free preview for A". A browser hides one of them; a
 * test harness and anything else reading the DOM sees both, and that is a
 * warning worth taking seriously rather than working around.
 *
 * So: a wrapping flex row. On a phone the title takes the full width and the
 * facts and controls fall underneath it; past `nav` everything sits on one
 * line in the order the design has it.
 */

/**
 * The video tag, which is about the video and nothing else.
 *
 * It carries a percentage while something is moving, so the owner can watch
 * four uploads from the course list rather than opening four lessons.
 */
export function VideoTag({
  status,
  percent = null,
}: {
  status: VideoStatus | null;
  percent?: number | null;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.course.video;

  const { tone, label } = describeVideo(status, words);
  const moving = percent !== null && (status === "UPLOADING" || status === "PROCESSING");
  const colours = {
    ok: "bg-ok-bg text-ok",
    warn: "bg-warn-bg text-warn",
    danger: "bg-danger-bg text-danger",
    muted: "bg-chip text-muted",
  }[tone];

  return (
    <span
      className={`inline-flex h-6 flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold ${colours}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 flex-none rounded-full bg-current" />
      {moving ? words.withPercent(label, new Intl.NumberFormat(locale).format(percent)) : label}
    </span>
  );
}

export type LessonRowProps = {
  lesson: LessonSummary;
  /** "1.3", the module's number and the lesson's. */
  number: string;
  canUp: boolean;
  canDown: boolean;
  busy: boolean;
  savingPreview: boolean;
  /** True while a drag is passing over this row's top edge. */
  dropBefore: boolean;
  draggable: boolean;
  onPreview: (next: boolean) => void;
  onStep: (direction: "up" | "down") => void;
  onDragStart: (event: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (event: React.DragEvent) => void;
  onDrop: (event: React.DragEvent) => void;
};

export function CourseLessonRow(props: LessonRowProps) {
  const { t } = useI18n();
  const words = t.admin.course.lesson;

  const { lesson, number, busy, savingPreview, dropBefore, draggable } = props;

  return (
    <div
      data-lesson-row={lesson.id}
      data-sortable={lesson.id}
      draggable={draggable}
      onDragStart={props.onDragStart}
      onDragEnd={props.onDragEnd}
      onDragOver={props.onDragOver}
      onDrop={props.onDrop}
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-3 py-3 text-[14px] transition-[background-color,box-shadow] duration-150 hover:bg-canvas nav:flex-nowrap nav:px-4 nav:py-2.5 ${
        dropBefore ? "shadow-[inset_0_2px_0_0_var(--ink)]" : ""
      }`}
    >
      <DragHandle className="hidden nav:grid" />

      {/* "1.3" reads left to right whichever way the row does. */}
      <span dir="ltr" className="w-7 flex-none tabular-nums text-start text-muted nav:w-[30px]">
        {number}
      </span>

      {/* The name in a `<bdi>` rather than `dir="auto"` on the link: the link
          is the flex item that `text-start` aligns, and an English name on
          it turned that item left-to-right and threw the name to the far end
          of the row, away from the "1.3" beside it. See CourseModuleCard. */}
      <Link
        to={`/admin/course/lessons/${lesson.id}`}
        className="-my-2.5 min-w-0 flex-1 basis-[calc(100%-2.75rem)] rounded-[6px] py-2.5 text-start font-medium leading-[1.35] text-ink nav:basis-auto nav:truncate focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <bdi dir="auto">{lesson.title}</bdi>
      </Link>

      {/* The facts. On a phone they sit on their own line under the title,
          indented to line up with it. */}
      <span className="order-1 ms-7 flex flex-wrap items-center gap-2 text-[12.5px] text-muted nav:order-none nav:ms-0 nav:flex-nowrap nav:text-[13px]">
        {lesson.isPublished ? null : <HiddenTag />}
        {lesson.fileCount > 0 ? <FileCount count={lesson.fileCount} /> : null}
        <VideoTag status={lesson.videoStatus} percent={lesson.videoPercent} />
        {lesson.durationSec === null ? null : (
          /* A running time is a clock, so it keeps its own direction. */
          <span dir="ltr" className="tabular-nums nav:w-[52px] nav:text-end">
            {duration(lesson.durationSec)}
          </span>
        )}
      </span>

      <span className="order-2 ms-auto flex flex-none items-center gap-2 whitespace-nowrap text-[13px] text-muted nav:order-none nav:ms-0">
        {words.freePreview}
        <Switch
          checked={lesson.isPreview}
          saving={savingPreview}
          disabled={busy}
          label={words.freePreviewFor(lesson.title)}
          onChange={props.onPreview}
        />
      </span>

      {/* The same two moves everywhere, because the browser's drag and drop
          does not work by touch at all — on a phone the handle above is
          hidden and these are the whole story. */}
      <span className="order-3 flex-none nav:order-none">
        <MoveButtons
          label={lesson.title}
          canUp={props.canUp}
          canDown={props.canDown}
          busy={busy}
          onUp={() => props.onStep("up")}
          onDown={() => props.onStep("down")}
        />
      </span>

      <Link
        to={`/admin/course/lessons/${lesson.id}`}
        aria-label={words.editLesson(lesson.title)}
        className="order-4 hidden h-[34px] flex-none items-center rounded-full bg-chip px-3.5 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line nav:order-none nav:flex focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <span aria-hidden="true">{words.edit}</span>
      </Link>
    </div>
  );
}

/**
 * The neutral tag on a lesson students cannot see.
 *
 * Before the video tag, and grey rather than red: a hidden lesson is the
 * normal state of a lesson being written, not a fault. The video tag beside
 * it answers a different question, and both are needed — "Hidden, Ready"
 * means the owner has only to publish it.
 */
export function HiddenTag() {
  const { t } = useI18n();

  return (
    <span className="inline-flex h-6 flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-chip px-2.5 text-[12px] font-semibold text-muted">
      <span aria-hidden="true" className="h-1.5 w-1.5 flex-none rounded-full bg-current" />
      {t.admin.course.lesson.hidden}
    </span>
  );
}

function FileCount({ count }: { count: number }) {
  const { t, locale } = useI18n();
  const words = t.admin.course.lesson;

  return (
    <span className="inline-flex flex-none items-center gap-1">
      <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" className="flex-none">
        <path
          d="M5 2.5h6.5L15 6v11.5H5z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M11.5 2.5V6H15" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <span>{new Intl.NumberFormat(locale).format(count)}</span>
      <span className="sr-only">{count === 1 ? words.file : words.files}</span>
    </span>
  );
}
