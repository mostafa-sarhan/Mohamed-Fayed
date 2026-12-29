import { useRef, useState } from "react";
import { Spinner } from "../../components/auth/Spinner";
import { fileHref, type LessonDetail, type LessonFile } from "../../features/admin/course.api";
import {
  ACCEPT_ATTRIBUTE,
  fileSize,
  MAX_FILES_PER_LESSON,
} from "../../features/admin/upload";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * The files that come with a lesson.
 *
 * Downloads go through the guarded endpoint as ordinary links: the bytes are
 * not reachable any other way, so there is nothing to hand to the browser but
 * a URL, and a link is what a person expects a file name to be.
 */
export function LessonFilesCard({
  lesson,
  uploading,
  progress,
  failure,
  busy,
  onAdd,
  onCancel,
  onRemove,
  onDismiss,
}: {
  lesson: LessonDetail;
  /** The name of the file going up, or null. */
  uploading: string | null;
  /** 0 to 1. */
  progress: number;
  failure: string | null;
  busy: boolean;
  onAdd: (file: File) => void;
  onCancel: () => void;
  onRemove: (file: LessonFile) => void;
  onDismiss: () => void;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.lesson.files;
  const numbers = new Intl.NumberFormat(locale);

  const picker = useRef<HTMLInputElement>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const full = lesson.files.length >= MAX_FILES_PER_LESSON;

  return (
    <section
      aria-labelledby="files-heading"
      className="rounded-[18px] border border-line bg-surface p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="files-heading" className="m-0 text-[15px] font-semibold text-ink">
          {words.title}
        </h2>

        <button
          type="button"
          disabled={busy || uploading !== null || full}
          onClick={() => picker.current?.click()}
          className="h-[34px] flex-none cursor-pointer rounded-full border-0 bg-chip px-3.5 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
        >
          {words.add}
        </button>
      </div>

      {/*
        A real file input, hidden, rather than a styled label: the input is
        what a screen reader and the keyboard both understand, and "Add file"
        above is a button that clicks it. `value` is cleared on every pick so
        choosing the same file twice in a row still fires a change.
      */}
      <input
        ref={picker}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        className="sr-only"
        aria-label={words.choose}
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          if (chosen) onAdd(chosen);
        }}
      />

      {full ? (
        <p className="m-0 mt-3 text-[13px] text-muted">
          {words.full(numbers.format(MAX_FILES_PER_LESSON))}
        </p>
      ) : null}

      {uploading === null ? null : (
        <div className="mt-4">
          <div className="flex items-center justify-between gap-3 text-[13px]">
            <span className="min-w-0 flex-1 truncate text-start font-medium text-ink">
              <bdi dir="auto">{uploading}</bdi>
            </span>
            <span dir="ltr" className="flex-none tabular-nums text-muted">
              {numbers.format(Math.round(progress * 100))}%
            </span>
            <button
              type="button"
              onClick={onCancel}
              className="flex-none cursor-pointer border-0 bg-transparent p-0 text-[13px] text-muted underline underline-offset-2 transition-colors duration-200 hover:text-ink"
            >
              {t.admin.common.cancel}
            </button>
          </div>

          <div
            role="progressbar"
            aria-label={words.uploadingLabel(uploading)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="mt-2 h-2 overflow-hidden rounded-lg bg-chip"
          >
            <span
              style={{ width: `${String(progress * 100)}%` }}
              className="block h-full bg-ink transition-[width] duration-200"
            />
          </div>
        </div>
      )}

      {failure === null ? null : (
        <p
          role="alert"
          className="mt-4 flex items-start justify-between gap-3 rounded-[12px] bg-danger-bg px-3.5 py-3 text-[13px] font-medium leading-[1.45] text-danger"
        >
          <span>{failure}</span>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t.admin.course.dismiss}
            className="-m-1 flex-none cursor-pointer rounded-[8px] border-0 bg-transparent p-1 text-current transition-opacity duration-200 hover:opacity-70"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 20 20"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            >
              <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
            </svg>
          </button>
        </p>
      )}

      {lesson.files.length === 0 && uploading === null ? (
        <p className="m-0 mt-4 text-[13.5px] leading-relaxed text-muted">{words.empty}</p>
      ) : (
        <ul className="m-0 mt-2 flex list-none flex-col p-0">
          {lesson.files.map((file) => (
            <li
              key={file.id}
              className="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 20 20"
                aria-hidden="true"
                className="flex-none text-muted"
              >
                <path
                  d="M5 2.5h6.5L15 6v11.5H5z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <path d="M11.5 2.5V6H15" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>

              <span className="min-w-0 flex-1">
                <a
                  href={fileHref(lesson.id, file.id)}
                  // The server sends it as an attachment with nosniff, so this
                  // downloads rather than opening. The attribute is a hint for
                  // the name the browser suggests, not the thing that makes it
                  // a download.
                  download={file.originalName}
                  className="block truncate rounded-[4px] text-start text-[14px] font-medium text-ink underline decoration-transparent underline-offset-[3px] transition-[text-decoration-color] duration-200 hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <bdi dir="auto">{file.title}</bdi>
                </a>
                {/* KB, MB: the same units in both languages. */}
                <span dir="ltr" className="block text-start text-[13px] text-muted">
                  {fileSize(file.sizeBytes)}
                </span>
              </span>

              <button
                type="button"
                // The whole name in one attribute: a visible "Remove" plus a
                // screen-reader-only file name reads as "RemovePrompt
                // template.pdf", because the name computation collapses the
                // whitespace between the two elements.
                aria-label={words.removeFile(file.title)}
                disabled={busy || removing === file.id}
                onClick={() => {
                  setRemoving(file.id);
                  onRemove(file);
                }}
                className="flex flex-none cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-[13px] text-muted transition-colors duration-200 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                {removing === file.id ? <Spinner className="h-3.5 w-3.5" /> : null}
                <span aria-hidden="true">{words.remove}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
