import { useRef, useState, type FormEvent } from "react";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { TextField } from "../../components/auth/TextField";
import { isolate } from "../../i18n/isolate";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * The questions the course page asks before it changes something.
 *
 * All four use the same Dialog as the Account page, for the same reason: the
 * focus trap, the Escape key and the scroll lock are solved problems and
 * there is nothing on this page that wants to solve them differently.
 */

const TITLE_MAX = 120;
const DESCRIPTION_MAX = 2000;

/* -- naming a module ------------------------------------------------------ */

/**
 * A module's name, and the sentence shown under it on the course page.
 *
 * The sentence is here, with the name, because the two are one thought —
 * "AI Tools", "The platforms, the subscriptions, and which to reach for" —
 * and because this dialog is the only place a module is edited at all. It is
 * optional, and empty means no sentence is drawn rather than an empty line
 * where one should be.
 *
 * It is not offered when adding a module: a new module has no lessons yet
 * and the owner is naming eight of them in a row. He comes back to describe
 * them, which is one press on the name he has just typed.
 */
export function ModuleNameDialog({
  heading,
  initial = "",
  initialDescription = null,
  describable = false,
  action,
  pending,
  failure,
  onClose,
  onSave,
}: {
  heading: string;
  initial?: string;
  initialDescription?: string | null;
  /** Whether to offer the sentence. Renaming does; adding does not. */
  describable?: boolean;
  /** The button's text: "Add module" or "Save". */
  action: string;
  pending: boolean;
  failure: string | null;
  onClose: () => void;
  onSave: (title: string, description: string | null) => void;
}) {
  const { t } = useI18n();
  const words = t.admin.course.dialogs;

  const [title, setTitle] = useState(initial);
  const [description, setDescription] = useState(initialDescription ?? "");
  const field = useRef<HTMLInputElement>(null);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length === 0 || pending) return;
    /* Null, not "", when it has been cleared: a module whose description is
       present and blank reads differently everywhere it is shown. */
    const said = description.trim();
    onSave(trimmed, describable ? (said.length === 0 ? null : said) : null);
  };

  return (
    <Dialog
      title={heading}
      onClose={onClose}
      dismissable={!pending}
      initialFocus={field}
      footer={
        <>
          <DialogSecondary onClick={onClose} disabled={pending}>
            {t.admin.common.cancel}
          </DialogSecondary>
          <DialogPrimary
            form="module-name"
            pending={pending}
            pendingLabel={t.admin.common.saving}
            disabled={title.trim().length === 0}
          >
            {action}
          </DialogPrimary>
        </>
      }
    >
      <form id="module-name" onSubmit={submit} noValidate>
        <TextField
          id="module-title"
          ref={field}
          label={words.moduleTitle}
          maxLength={TITLE_MAX}
          placeholder={words.moduleTitlePlaceholder}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={failure ?? undefined}
        />

        {describable ? (
          <div className="mt-4">
            <label
              htmlFor="module-description"
              className="mb-2 block text-[13.5px] font-medium text-ink"
            >
              {words.moduleDescription}{" "}
              <span className="font-normal text-muted">{words.optional}</span>
            </label>
            <textarea
              id="module-description"
              rows={3}
              maxLength={DESCRIPTION_MAX}
              placeholder={words.moduleDescriptionPlaceholder}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="w-full resize-y rounded-[12px] border border-field bg-surface px-3.5 py-3 text-[14px] leading-[1.5] text-ink outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted focus:border-ink focus:shadow-[0_0_0_4px_var(--ring)]"
            />
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}

/* -- naming a lesson ------------------------------------------------------ */

export function LessonNameDialog({
  moduleTitle,
  pending,
  failure,
  onClose,
  onSave,
}: {
  moduleTitle: string;
  pending: boolean;
  failure: string | null;
  onClose: () => void;
  onSave: (title: string) => void;
}) {
  const { t } = useI18n();
  const words = t.admin.course.dialogs;

  const [title, setTitle] = useState("");
  const field = useRef<HTMLInputElement>(null);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length === 0 || pending) return;
    onSave(trimmed);
  };

  return (
    <Dialog
      title={words.addLesson}
      onClose={onClose}
      dismissable={!pending}
      initialFocus={field}
      footer={
        <>
          <DialogSecondary onClick={onClose} disabled={pending}>
            {t.admin.common.cancel}
          </DialogSecondary>
          <DialogPrimary
            form="lesson-name"
            pending={pending}
            pendingLabel={words.adding}
            disabled={title.trim().length === 0}
          >
            {words.addLesson}
          </DialogPrimary>
        </>
      }
    >
      <form id="lesson-name" onSubmit={submit} noValidate>
        <TextField
          id="lesson-title"
          ref={field}
          label={words.lessonTitle}
          maxLength={TITLE_MAX}
          placeholder={words.lessonTitlePlaceholder}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          hint={words.lessonHint(isolate(moduleTitle))}
          error={failure ?? undefined}
        />
      </form>
    </Dialog>
  );
}

/* -- deleting a module ---------------------------------------------------- */

export function DeleteModuleDialog({
  title,
  lessonCount,
  pending,
  failure,
  onClose,
  onConfirm,
}: {
  title: string;
  lessonCount: number;
  pending: boolean;
  failure: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  /*
   * A module with lessons in it cannot be deleted, and the dialog says so
   * instead of offering a button that will come back with a refusal. The
   * server enforces the same rule inside the transaction — this is the
   * courtesy, not the guard.
   */
  const { t } = useI18n();
  const words = t.admin.course.dialogs;

  const blocked = lessonCount > 0;

  return (
    <Dialog
      title={blocked ? words.moveLessonsFirst : words.deleteModuleTitle}
      onClose={onClose}
      dismissable={!pending}
      footer={
        blocked ? (
          <DialogPrimary onClick={onClose}>{t.admin.common.close}</DialogPrimary>
        ) : (
          <>
            <DialogSecondary onClick={onClose} disabled={pending}>
              {t.admin.common.cancel}
            </DialogSecondary>
            <DialogPrimary
              tone="danger"
              pending={pending}
              pendingLabel={words.deleting}
              onClick={onConfirm}
            >
              {t.admin.course.module.delete}
            </DialogPrimary>
          </>
        )
      }
    >
      {blocked ? (
        <p className="m-0 text-[14px] leading-relaxed text-muted">
          <span dir="auto" className="font-semibold text-ink">
            {title}
          </span>{" "}
          {words.stillHas(t.admin.course.lessons(lessonCount))}
        </p>
      ) : (
        <p className="m-0 text-[14px] leading-relaxed text-muted">
          <span dir="auto" className="font-semibold text-ink">
            {title}
          </span>{" "}
          {words.moduleEmpty}
        </p>
      )}

      {failure === null ? null : (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {failure}
        </p>
      )}
    </Dialog>
  );
}

/* -- deleting a lesson ---------------------------------------------------- */

export function DeleteLessonDialog({
  title,
  fileCount,
  studentsWithProgress,
  pending,
  failure,
  onClose,
  onConfirm,
}: {
  title: string;
  fileCount: number;
  studentsWithProgress: number;
  pending: boolean;
  failure: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useI18n();
  const words = t.admin.course.dialogs;

  return (
    <Dialog
      title={words.deleteLessonTitle}
      onClose={onClose}
      dismissable={!pending}
      footer={
        <>
          <DialogSecondary onClick={onClose} disabled={pending}>
            {t.admin.common.cancel}
          </DialogSecondary>
          <DialogPrimary
            tone="danger"
            pending={pending}
            pendingLabel={words.deleting}
            onClick={onConfirm}
          >
            {words.deleteLesson}
          </DialogPrimary>
        </>
      }
    >
      <p className="m-0 text-[14px] leading-relaxed text-muted">
        <span dir="auto" className="font-semibold text-ink">
          {title}
        </span>{" "}
        {words.lessonGoes}
        {fileCount > 0 ? words.andItsFiles(words.files(fileCount)) : ""}
        {words.cannotBeUndone}
      </p>

      {/* The number the owner needs before they press the button, not after.
          Deleting a lesson students have watched throws their progress away
          with it, and nothing puts that back. */}
      {studentsWithProgress > 0 ? (
        <p className="mt-4 flex items-start gap-2.5 rounded-[12px] bg-warn-bg px-3.5 py-3 text-[13px] font-medium leading-[1.45] text-warn">
          <svg
            width="18"
            height="18"
            viewBox="0 0 20 20"
            aria-hidden="true"
            className="mt-px flex-none"
          >
            <path
              d="M10 2.8 18 17H2z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path d="M10 8v3.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="10" cy="14.3" r="1" fill="currentColor" />
          </svg>
          <span>{words.watchedWarning(words.studentsWatched(studentsWithProgress))}</span>
        </p>
      ) : null}

      {failure === null ? null : (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {failure}
        </p>
      )}
    </Dialog>
  );
}

/* -- taking the course off sale ------------------------------------------- */

export function UnpublishCourseDialog({
  pending,
  failure,
  onClose,
  onConfirm,
}: {
  pending: boolean;
  failure: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useI18n();
  const words = t.admin.course.dialogs;

  return (
    <Dialog
      title={words.unpublishTitle}
      onClose={onClose}
      dismissable={!pending}
      footer={
        <>
          <DialogSecondary onClick={onClose} disabled={pending}>
            {t.admin.common.cancel}
          </DialogSecondary>
          <DialogPrimary pending={pending} pendingLabel={t.admin.common.saving} onClick={onConfirm}>
            {words.unpublish}
          </DialogPrimary>
        </>
      }
    >
      {/* The rule, in the words it is actually implemented in: this closes
          the shop, it does not take anything back from anyone. */}
      <p className="m-0 text-[14px] leading-relaxed text-muted">{words.unpublishBody}</p>
      <p className="mt-3 text-[14px] leading-relaxed text-muted">{words.unpublishBody2}</p>

      {failure === null ? null : (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {failure}
        </p>
      )}
    </Dialog>
  );
}

/**
 * Taking a lesson's video away.
 *
 * The warning is the one sentence that matters, and it is a consequence
 * rather than a restatement: a published lesson with no video is a lesson
 * students stop seeing. That follows from the single rule in
 * `visibility.ts` — published *and* a ready video — and is not decided here;
 * this dialog only says it out loud before the owner finds out from a
 * student.
 */
export function RemoveVideoDialog({
  pending,
  onCancel,
  onConfirm,
  failure = null,
}: {
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  failure?: string | null;
}) {
  const { t } = useI18n();
  const words = t.admin.course.dialogs;

  return (
    <Dialog
      title={words.removeVideoTitle}
      onClose={onCancel}
      footer={
        <>
          <DialogSecondary onClick={onCancel} disabled={pending}>
            {t.admin.common.cancel}
          </DialogSecondary>
          <DialogPrimary
            pending={pending}
            pendingLabel={words.removing}
            onClick={onConfirm}
            tone="danger"
          >
            {words.removeVideo}
          </DialogPrimary>
        </>
      }
    >
      <p className="m-0 text-[14px] leading-relaxed text-muted">{words.removeVideoBody}</p>
      <p className="mt-3 text-[14px] leading-relaxed text-muted">{words.removeVideoBody2}</p>

      {failure === null ? null : (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {failure}
        </p>
      )}
    </Dialog>
  );
}
