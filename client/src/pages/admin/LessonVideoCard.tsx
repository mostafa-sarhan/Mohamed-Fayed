import type { LessonDetail } from "../../features/admin/course.api";
import { describeVideo, duration } from "../../features/admin/video-status";

/**
 * The Video card, which in this stage only reports.
 *
 * The design has a drop zone here. It is left out on purpose: uploading,
 * processing and playing a video are the next stage, and a drop zone that
 * accepts a file and then does nothing with it is worse than no drop zone —
 * the owner would film something, drag it in, and believe it was on the site.
 *
 * So the card says what is true: the real status, "No video" when there is
 * none, and one line saying where video is up to. One line, not a paragraph:
 * it is a note about the product, and it will be deleted in a fortnight.
 */
export function LessonVideoCard({ lesson }: { lesson: LessonDetail }) {
  const { tone, label } = describeVideo(lesson.videoStatus);
  const colours = {
    ok: "bg-ok-bg text-ok",
    warn: "bg-warn-bg text-warn",
    danger: "bg-danger-bg text-danger",
    muted: "bg-chip text-muted",
  }[tone];

  return (
    <section
      aria-labelledby="video-heading"
      className="rounded-[18px] border border-line bg-surface p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="video-heading" className="m-0 text-[15px] font-semibold text-ink">
          Video
        </h2>
        <span
          className={`inline-flex h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold ${colours}`}
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 flex-none rounded-full bg-current" />
          {label}
        </span>
      </div>

      {lesson.durationSec === null ? null : (
        <p className="m-0 mt-3 text-[14px] text-muted">
          <span className="tabular-nums text-ink">{duration(lesson.durationSec)}</span> long.
        </p>
      )}

      <p className="m-0 mt-3 text-[13px] leading-[1.5] text-muted">
        Uploading video is the next thing being built.
      </p>
    </section>
  );
}
