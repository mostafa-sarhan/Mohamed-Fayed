import { useRef, useState, type FormEvent } from "react";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { TextField } from "../../components/auth/TextField";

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
            Cancel
          </DialogSecondary>
          <DialogPrimary
            form="module-name"
            pending={pending}
            pendingLabel="Saving…"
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
          label="Module title"
          maxLength={TITLE_MAX}
          placeholder="Foundations"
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
              The sentence under it on the course page{" "}
              <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id="module-description"
              rows={3}
              maxLength={DESCRIPTION_MAX}
              placeholder="What this module covers, in a line."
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
      title="Add lesson"
      onClose={onClose}
      dismissable={!pending}
      initialFocus={field}
      footer={
        <>
          <DialogSecondary onClick={onClose} disabled={pending}>
            Cancel
          </DialogSecondary>
          <DialogPrimary
            form="lesson-name"
            pending={pending}
            pendingLabel="Adding…"
            disabled={title.trim().length === 0}
          >
            Add lesson
          </DialogPrimary>
        </>
      }
    >
      <form id="lesson-name" onSubmit={submit} noValidate>
        <TextField
          id="lesson-title"
          ref={field}
          label="Lesson title"
          maxLength={TITLE_MAX}
          placeholder="Your first prompt"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          hint={`It goes at the end of ${moduleTitle}, hidden from students until you publish it.`}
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
  const blocked = lessonCount > 0;

  return (
    <Dialog
      title={blocked ? "Move its lessons first" : "Delete this module?"}
      onClose={onClose}
      dismissable={!pending}
      footer={
        blocked ? (
          <DialogPrimary onClick={onClose}>Close</DialogPrimary>
        ) : (
          <>
            <DialogSecondary onClick={onClose} disabled={pending}>
              Cancel
            </DialogSecondary>
            <DialogPrimary tone="danger" pending={pending} pendingLabel="Deleting…" onClick={onConfirm}>
              Delete module
            </DialogPrimary>
          </>
        )
      }
    >
      {blocked ? (
        <p className="m-0 text-[14px] leading-relaxed text-muted">
          <span className="font-semibold text-ink">{title}</span> still has{" "}
          {lessonCount === 1 ? "1 lesson" : `${String(lessonCount)} lessons`} in it. Move them to
          another module or delete them, then delete this one.
        </p>
      ) : (
        <p className="m-0 text-[14px] leading-relaxed text-muted">
          <span className="font-semibold text-ink">{title}</span> is empty, so nothing of the
          course goes with it. This cannot be undone.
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
  return (
    <Dialog
      title="Delete this lesson?"
      onClose={onClose}
      dismissable={!pending}
      footer={
        <>
          <DialogSecondary onClick={onClose} disabled={pending}>
            Cancel
          </DialogSecondary>
          <DialogPrimary tone="danger" pending={pending} pendingLabel="Deleting…" onClick={onConfirm}>
            Delete lesson
          </DialogPrimary>
        </>
      }
    >
      <p className="m-0 text-[14px] leading-relaxed text-muted">
        <span className="font-semibold text-ink">{title}</span> goes, and so does its video
        {fileCount > 0
          ? fileCount === 1
            ? " and its 1 file"
            : ` and its ${String(fileCount)} files`
          : ""}
        . This cannot be undone.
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
          <span>
            {studentsWithProgress === 1
              ? "1 student has watched part of this lesson. Their progress in it goes too."
              : `${String(studentsWithProgress)} students have watched part of this lesson. Their progress in it goes too.`}
          </span>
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
  return (
    <Dialog
      title="Take the course off the site?"
      onClose={onClose}
      dismissable={!pending}
      footer={
        <>
          <DialogSecondary onClick={onClose} disabled={pending}>
            Cancel
          </DialogSecondary>
          <DialogPrimary pending={pending} pendingLabel="Saving…" onClick={onConfirm}>
            Unpublish
          </DialogPrimary>
        </>
      }
    >
      {/* The rule, in the words it is actually implemented in: this closes
          the shop, it does not take anything back from anyone. */}
      <p className="m-0 text-[14px] leading-relaxed text-muted">
        New visitors won&rsquo;t see the course and nobody new can buy it.
      </p>
      <p className="mt-3 text-[14px] leading-relaxed text-muted">
        Students who already have access keep everything they have &mdash; every lesson they could
        watch before, they can still watch. Publishing it again puts it back on the site.
      </p>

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
  return (
    <Dialog
      title="Remove this video?"
      onClose={onCancel}
      footer={
        <>
          <DialogSecondary onClick={onCancel} disabled={pending}>
            Cancel
          </DialogSecondary>
          <DialogPrimary pending={pending} pendingLabel="Removing…" onClick={onConfirm} tone="danger">
            Remove video
          </DialogPrimary>
        </>
      }
    >
      <p className="m-0 text-[14px] leading-relaxed text-muted">
        Students will no longer see this lesson: a lesson needs a video that is ready to watch
        before anybody can see it, published or not.
      </p>
      <p className="mt-3 text-[14px] leading-relaxed text-muted">
        The prepared video is deleted from the server and cannot be brought back. Uploading it
        again means preparing it again.
      </p>

      {failure === null ? null : (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {failure}
        </p>
      )}
    </Dialog>
  );
}
