import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { Switch } from "../../components/admin/Switch";
import { Spinner } from "../../components/auth/Spinner";
import { TextField } from "../../components/auth/TextField";
import { describeAccountError } from "../../features/admin/account-errors";
import { isApiCode } from "../../features/admin/admin-errors";
import {
  deleteFile,
  deleteLesson,
  getLesson,
  type LessonDetail,
  type LessonFile,
  patchLesson,
} from "../../features/admin/course.api";
import { describeUploadFailure, uploadLessonFile } from "../../features/admin/upload";
import { getVideo, removeVideo, type VideoState } from "../../features/admin/video.api";
import { useUnsavedChanges } from "../../features/admin/useUnsavedChanges";
import { isolate } from "../../i18n/isolate";
import { useI18n } from "../../i18n/useAdminI18n";
import { DeleteLessonDialog, RemoveVideoDialog } from "./CourseDialogs";
import { LessonFilesCard } from "./LessonFilesCard";
import { LessonVideoCard } from "./LessonVideoCard";

const TITLE_MAX = 120;
const DESCRIPTION_MAX = 2000;

/**
 * One lesson.
 *
 * The form is a draft: the title, the description and the module sit in local
 * state and go nowhere until Save changes. "Saved" appears after the server
 * has answered, never before — the whole reason the page keeps a draft at all
 * is so that there is a difference between what the owner has typed and what
 * the site holds, and saying "Saved" at the click would collapse it.
 *
 * The two switches are not part of the draft. A switch is a single fact with
 * a single click behind it, and making the owner press Save to publish a
 * lesson would be a worse question than the one the switch already asks. They
 * save on their own, and show the saved value.
 */
export function LessonPage() {
  const { t, locale } = useI18n();
  const words = t.admin.lesson;
  const numbers = new Intl.NumberFormat(locale);

  const { lessonId = "" } = useParams();
  const navigate = useNavigate();

  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  /* The draft. */
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [moduleId, setModuleId] = useState("");

  const [saving, setSaving] = useState(false);
  const [savingSwitch, setSavingSwitch] = useState<"published" | "preview" | null>(null);
  const [said, setSaid] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [fieldFailure, setFieldFailure] = useState<string | null>(null);

  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteFailure, setDeleteFailure] = useState<string | null>(null);

  const [video, setVideo] = useState<VideoState | null>(null);
  const [removeVideoOpen, setRemoveVideoOpen] = useState(false);
  const [removingVideo, setRemovingVideo] = useState(false);

  const [uploading, setUploading] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploadFailure, setUploadFailure] = useState<string | null>(null);
  const cancelUpload = useRef<(() => void) | null>(null);

  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(true);
  /** True while the page is leaving on purpose, so the guard lets it. */
  const leaving = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelUpload.current?.();
    };
  }, []);

  /** Puts the draft back to what the server just said. */
  const adopt = useCallback((answer: LessonDetail) => {
    setLesson(answer);
    setTitle(answer.title);
    setDescription(answer.description ?? "");
    setModuleId(answer.moduleId);
  }, []);

  const loadVideo = useCallback(async (): Promise<void> => {
    try {
      const answer = await getVideo(lessonId);
      if (mounted.current) setVideo(answer);
    } catch {
      // The card keeps whatever it last knew. A video state that cannot be
      // read is not a reason to blank a page the owner is editing text on.
    }
  }, [lessonId]);

  const load = useCallback(async (): Promise<void> => {
    try {
      const answer = await getLesson(lessonId);
      if (!mounted.current) return;
      adopt(answer);
      setProblem(null);
      setMissing(false);
    } catch (thrown) {
      if (!mounted.current) return;
      /*
       * A lesson that is not there is a page that says so. It must never sign
       * the owner out: the guard answers 404 to a signed-in student, so a 404
       * here is ambiguous — which is why `http.ts` only ends the session on a
       * 401 that survives a refresh, and why this branch is safe.
       */
      if (isApiCode(thrown, "LESSON_NOT_FOUND") || isApiCode(thrown, "NO_COURSE")) setMissing(true);
      else
        setProblem(
          describeAccountError(thrown, t.admin.errors).message ?? t.admin.errors.generic,
        );
    }
  }, [adopt, lessonId, t.admin.errors]);

  useEffect(() => {
    void load();
    void loadVideo();
  }, [load, loadVideo]);

  /*
   * Polling, but only while something is moving and the tab is visible.
   *
   * An encode can take forty minutes, and a card that asked every five
   * seconds regardless would make a background tab a steady source of
   * requests for the whole of it. Both conditions, because either alone
   * leaves the bad case: a visible tab showing a finished video, or a
   * hidden tab watching one encode.
   */
  const moving =
    video !== null && (video.status === "PROCESSING" || video.status === "UPLOADING");

  useEffect(() => {
    if (!moving) return;

    let timer: number | undefined;

    const tick = () => {
      if (document.visibilityState === "visible") void loadVideo();
      timer = window.setTimeout(tick, VIDEO_POLL_MS);
    };

    timer = window.setTimeout(tick, VIDEO_POLL_MS);

    const onVisible = () => {
      // Coming back to the tab should show the truth at once rather than
      // after the next tick.
      if (document.visibilityState === "visible") void loadVideo();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [moving, loadVideo]);

  /* A video that has just become ready changes the lesson's own facts too. */
  const videoStatus = video?.status ?? null;
  const previousStatus = useRef(videoStatus);
  useEffect(() => {
    if (previousStatus.current !== videoStatus) {
      previousStatus.current = videoStatus;
      if (videoStatus === "READY" || videoStatus === null) void load();
    }
  }, [videoStatus, load]);

  const dirty =
    lesson !== null &&
    !leaving.current &&
    (title !== lesson.title ||
      description !== (lesson.description ?? "") ||
      moduleId !== lesson.moduleId);

  const blocker = useUnsavedChanges(dirty || uploading !== null);

  /* -- saving ------------------------------------------------------------ */

  const save = useCallback(async (): Promise<void> => {
    if (lesson === null || saving) return;

    const trimmed = title.trim();
    if (trimmed.length === 0) {
      setFieldFailure(words.needsTitle);
      return;
    }

    setSaving(true);
    setFieldFailure(null);
    setNotice(null);

    try {
      const answer = await patchLesson(lesson.id, {
        title: trimmed,
        description: description.trim().length === 0 ? null : description,
        moduleId,
      });
      if (!mounted.current) return;
      adopt(answer);
      // After the server has answered, and not a moment before.
      setSaid(words.saved);
    } catch (thrown) {
      if (!mounted.current) return;
      setNotice(describeAccountError(thrown, t.admin.errors).message ?? words.notSaved);
    } finally {
      if (mounted.current) setSaving(false);
    }
  }, [adopt, description, lesson, moduleId, saving, t.admin.errors, title, words]);

  const flip = useCallback(
    async (which: "published" | "preview", next: boolean): Promise<void> => {
      if (lesson === null) return;

      setSavingSwitch(which);
      setNotice(null);
      try {
        const answer = await patchLesson(
          lesson.id,
          which === "published" ? { isPublished: next } : { isPreview: next },
        );
        if (!mounted.current) return;
        // Only the saved facts, not the draft: the owner may be mid-sentence
        // in the description and this answer must not take it away.
        setLesson(answer);
        setSaid(
          which === "published"
            ? next
              ? words.isPublished
              : words.isHidden
            : next
              ? words.previewOn
              : words.previewOff,
        );
      } catch (thrown) {
        if (!mounted.current) return;
        setNotice(
          describeAccountError(thrown, t.admin.errors).message ?? words.notSavedSwitch,
        );
      } finally {
        if (mounted.current) setSavingSwitch(null);
      }
    },
    [lesson, t.admin.errors, words],
  );

  /* -- files ------------------------------------------------------------- */

  const addFile = useCallback(
    (file: File) => {
      if (lesson === null) return;

      setUploadFailure(null);
      setUploading(file.name);
      setProgress(0);

      const handle = uploadLessonFile(lesson.id, file, (fraction) => {
        if (mounted.current) setProgress(fraction);
      });
      cancelUpload.current = handle.cancel;

      void handle.done
        .then((answer) => {
          if (!mounted.current) return;
          setLesson(answer);
          setSaid(words.files.added(file.name));
        })
        .catch((thrown: unknown) => {
          if (!mounted.current) return;
          setUploadFailure(
            describeUploadFailure(thrown, file.name, words.files.failures, locale),
          );
        })
        .finally(() => {
          if (!mounted.current) return;
          cancelUpload.current = null;
          setUploading(null);
          setProgress(0);
        });
    },
    [lesson, locale, words.files],
  );

  const removeFile = useCallback(
    async (file: LessonFile): Promise<void> => {
      if (lesson === null) return;
      setUploadFailure(null);
      try {
        setLesson(await deleteFile(lesson.id, file.id));
        setSaid(words.files.removed(file.title));
      } catch (thrown) {
        if (!mounted.current) return;
        setUploadFailure(
          describeAccountError(thrown, t.admin.errors).message ?? words.files.notRemoved,
        );
      }
    },
    [lesson, t.admin.errors, words.files],
  );

  /* -- deleting ---------------------------------------------------------- */

  const remove = useCallback(async (): Promise<void> => {
    if (lesson === null) return;

    setDeleting(true);
    setDeleteFailure(null);
    try {
      await deleteLesson(lesson.id);
      // Nothing left to lose, so the guard must not ask on the way out.
      leaving.current = true;
      void navigate("/admin/course", { replace: true });
    } catch (thrown) {
      if (!mounted.current) return;
      setDeleteFailure(
        describeAccountError(thrown, t.admin.errors).message ?? words.didntWork,
      );
      setDeleting(false);
    }
  }, [lesson, navigate, t.admin.errors, words.didntWork]);

  /* -- the states -------------------------------------------------------- */

  if (missing) {
    return (
      <div className="pt-4 nav:pt-5">
        <BackLink />
        <h1
          ref={heading}
          tabIndex={-1}
          className="m-0 mt-4 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none"
        >
          {words.notFound}
        </h1>
        <p className="mt-3 max-w-[52ch] text-[14px] leading-relaxed text-muted">
          {words.notFoundBody}
        </p>
      </div>
    );
  }

  if (problem !== null) {
    return (
      <div className="pt-4 nav:pt-5">
        <BackLink />
        <h1
          ref={heading}
          tabIndex={-1}
          className="m-0 mt-4 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none"
        >
          {words.heading}
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="m-0 flex-1 text-[14px] text-danger">
            {problem}
          </p>
          <button
            type="button"
            onClick={() => {
              setProblem(null);
              void load();
            }}
            className="h-11 cursor-pointer rounded-full border-0 bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line nav:h-[34px]"
          >
            {t.admin.common.tryAgain}
          </button>
        </div>
      </div>
    );
  }

  if (lesson === null) {
    return (
      <div className="pt-4 nav:pt-5">
        <BackLink />
        <h1
          ref={heading}
          tabIndex={-1}
          className="m-0 mt-4 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none"
        >
          {words.heading}
        </h1>
        <p className="mt-4 flex items-center gap-2.5 text-[14px] text-muted">
          <Spinner className="h-4 w-4" />
          {words.loading}
        </p>
      </div>
    );
  }

  const busy = saving || deleting || savingSwitch !== null;

  return (
    <div className="pt-4 nav:pt-5">
      <p role="status" aria-live="polite" className="sr-only">
        {said}
      </p>

      <BackLink />

      <div className="mt-4 flex flex-col gap-4 nav:flex-row nav:items-end nav:justify-between">
        <div className="min-w-0">
          <h1
            ref={heading}
            tabIndex={-1}
            className="m-0 text-start text-[30px] font-medium leading-[1.05] tracking-[-0.045em] text-ink focus:outline-none rtl:tracking-normal"
          >
            {/* The name's own order, the page's own side — as the course
                page's heading, which never had a `dir`, already did. */}
            <bdi dir="auto">{lesson.title}</bdi>
          </h1>
          {/* A sentence of ours, so it follows the page and not the module's
              name inside it — see the same line on CoursePage. The name is
              isolated instead, which is what keeps "01-AI TOOLS" in order. */}
          <p className="m-0 mt-2 text-start text-[14px] text-muted">
            {words.where(
              numbers.format(lesson.moduleNumber),
              isolate(lesson.moduleTitle),
              numbers.format(lesson.lessonNumber),
            )}
          </p>
        </div>

        <div className="flex flex-none gap-2">
          <button
            type="button"
            disabled={busy || uploading !== null}
            onClick={() => {
              setDeleteFailure(null);
              setDeleteOpen(true);
            }}
            className="h-[38px] cursor-pointer rounded-full border-0 bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            {words.deleteLesson}
          </button>

          <button
            type="submit"
            form="lesson-form"
            disabled={busy || !dirty}
            className="h-[38px] cursor-pointer rounded-full border-0 bg-accent px-4 text-[13px] font-semibold text-on-accent transition-colors duration-200 hover:bg-accent-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? t.admin.common.saving : words.saveChanges}
          </button>
        </div>
      </div>

      {notice === null ? null : (
        <p
          role="alert"
          className="mt-4 rounded-[14px] bg-danger-bg px-4 py-3 text-[13.5px] font-medium leading-[1.45] text-danger"
        >
          {notice}
        </p>
      )}

      <div className="mt-5 grid grid-cols-1 gap-[18px] wide:grid-cols-[1.35fr_1fr]">
        <form
          id="lesson-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          className="flex flex-col gap-4 rounded-[18px] border border-line bg-surface p-5"
        >
          <TextField
            id="lesson-title"
            label={words.title}
            maxLength={TITLE_MAX}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            error={fieldFailure ?? undefined}
          />

          <div>
            <label
              htmlFor="lesson-description"
              className="mb-2 block text-[13.5px] font-medium text-ink"
            >
              {words.description}{" "}
              <span className="font-normal text-muted">{words.optional}</span>
            </label>
            <textarea
              dir="auto"
              id="lesson-description"
              rows={4}
              maxLength={DESCRIPTION_MAX}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="w-full resize-y rounded-[12px] border border-field bg-surface px-3.5 py-3 text-[14px] leading-[1.5] text-ink outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted focus:border-ink focus:shadow-[0_0_0_4px_var(--ring)]"
            />
          </div>

          {lesson.modules.length > 1 ? (
            <div>
              <label htmlFor="lesson-module" className="mb-2 block text-[13.5px] font-medium text-ink">
                {words.module}
              </label>
              <select
                id="lesson-module"
                value={moduleId}
                onChange={(event) => setModuleId(event.target.value)}
                className="h-11 w-full cursor-pointer rounded-[12px] border border-field bg-surface px-3 text-[14px] text-ink outline-none transition-[border-color,box-shadow] duration-200 focus:border-ink focus:shadow-[0_0_0_4px_var(--ring)]"
              >
                {lesson.modules.map((module) => (
                  <option key={module.id} value={module.id} dir="auto">
                    {module.title}
                  </option>
                ))}
              </select>
              <p className="m-0 mt-2 text-[13px] text-muted">{words.movingIt}</p>
            </div>
          ) : null}

          <SwitchRow
            id="lesson-published"
            title={words.published}
            note={words.publishedNote}
            checked={lesson.isPublished}
            saving={savingSwitch === "published"}
            disabled={saving || deleting}
            onChange={(next) => void flip("published", next)}
          />

          <SwitchRow
            id="lesson-preview"
            title={words.freePreview}
            note={words.freePreviewNote}
            checked={lesson.isPreview}
            saving={savingSwitch === "preview"}
            disabled={saving || deleting}
            onChange={(next) => void flip("preview", next)}
          />

          {/* Why students cannot see it yet, when that is the case. Said
              plainly, because publishing a lesson whose video is not there is
              allowed and the owner should not have to wonder why nothing
              happened. */}
          {lesson.hiddenReason === null ? null : (
            <p className="m-0 flex items-start gap-2.5 rounded-[12px] bg-warn-bg px-3.5 py-3 text-[13px] font-medium leading-[1.45] text-warn">
              <svg
                width="18"
                height="18"
                viewBox="0 0 20 20"
                aria-hidden="true"
                className="mt-px flex-none"
              >
                <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                <path d="M10 6.2v4.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                <circle cx="10" cy="13.6" r="1" fill="currentColor" />
              </svg>
              <span>{words.hidden[lesson.hiddenReason]}</span>
            </p>
          )}
        </form>

        <div className="flex flex-col gap-[18px]">
          <LessonVideoCard
            lessonId={lesson.id}
            lessonTitle={lesson.title}
            video={video ?? EMPTY_VIDEO}
            busy={busy}
            onChanged={() => {
              void loadVideo();
              void load();
            }}
            onRemove={() => {
              setRemoveVideoOpen(true);
            }}
          />

          <LessonFilesCard
            lesson={lesson}
            uploading={uploading}
            progress={progress}
            failure={uploadFailure}
            busy={busy}
            onAdd={addFile}
            onCancel={() => cancelUpload.current?.()}
            onRemove={(file) => void removeFile(file)}
            onDismiss={() => setUploadFailure(null)}
          />
        </div>
      </div>

      {removeVideoOpen ? (
        <RemoveVideoDialog
          pending={removingVideo}
          onCancel={() => {
            setRemoveVideoOpen(false);
          }}
          onConfirm={() => {
            setRemovingVideo(true);
            void removeVideo(lesson.id)
              .then(async () => {
                setRemoveVideoOpen(false);
                await loadVideo();
                await load();
                setSaid(words.video.removed);
              })
              .catch((thrown: unknown) => {
                setNotice(
                  describeAccountError(thrown, t.admin.errors).message ?? words.didntWork,
                );
              })
              .finally(() => {
                setRemovingVideo(false);
              });
          }}
        />
      ) : null}

      {deleteOpen ? (
        <DeleteLessonDialog
          title={lesson.title}
          fileCount={lesson.files.length}
          studentsWithProgress={lesson.studentsWithProgress}
          pending={deleting}
          failure={deleteFailure}
          onClose={() => setDeleteOpen(false)}
          onConfirm={() => void remove()}
        />
      ) : null}

      {blocker.state === "blocked" ? (
        <Dialog
          title={uploading === null ? words.leave.unsavedTitle : words.leave.uploadingTitle}
          onClose={() => blocker.reset?.()}
          footer={
            <>
              <DialogSecondary onClick={() => blocker.reset?.()}>
                {words.leave.stay}
              </DialogSecondary>
              <DialogPrimary
                tone="danger"
                onClick={() => {
                  cancelUpload.current?.();
                  blocker.proceed?.();
                }}
              >
                {words.leave.go}
              </DialogPrimary>
            </>
          }
        >
          <p className="m-0 text-[14px] leading-relaxed text-muted">
            {uploading === null
              ? words.leave.unsavedBody
              : words.leave.uploadingBody(isolate(uploading))}
          </p>
        </Dialog>
      ) : null}
    </div>
  );
}

/** How often the card asks again while a video is uploading or encoding. */
const VIDEO_POLL_MS = 5000;

/**
 * What the card shows before the first answer comes back.
 *
 * A separate constant rather than a null check in twenty places: "no video"
 * and "we have not asked yet" look identical to the owner for the half
 * second it takes, and making them the same object keeps the card's own
 * logic to one shape.
 */
const EMPTY_VIDEO: VideoState = {
  status: null,
  percent: null,
  preparingSeconds: null,
  originalName: null,
  durationSec: null,
  width: null,
  height: null,
  sizeBytes: null,
  variants: [],
  hasPoster: false,
  reason: null,
  playable: false,
  upload: null,
};

function SwitchRow({
  id,
  title,
  note,
  checked,
  saving,
  disabled,
  onChange,
}: {
  /**
   * The row's own id, for the note a screen reader reads with the switch.
   *
   * Given rather than derived from the title: the title is a translated
   * sentence, and an `id` built out of one is neither stable across
   * languages nor, in Arabic, made of characters an id should carry.
   */
  id: string;
  title: string;
  note: string;
  checked: boolean;
  saving: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  const noteId = `${id}-note`;

  return (
    <div className="flex items-center justify-between gap-4 rounded-[14px] bg-canvas px-4 py-3.5 shadow-[inset_0_0_0_1px_var(--line)]">
      <div className="min-w-0">
        <p className="m-0 text-[14px] font-semibold text-ink">{title}</p>
        <p id={noteId} className="m-0 text-[13px] leading-[1.4] text-muted">
          {note}
        </p>
      </div>
      <Switch
        checked={checked}
        saving={saving}
        disabled={disabled}
        label={title}
        describedBy={noteId}
        onChange={onChange}
      />
    </div>
  );
}

function BackLink() {
  const { t } = useI18n();

  return (
    <Link
      to="/admin/course"
      // Named, because the sidebar has a "Course" link too and "Course" on
      // its own does not say that this one goes back. The arrow is part of
      // the label, because it points the other way in Arabic.
      aria-label={t.admin.lesson.backLabel}
      className="-my-3 inline-flex items-center gap-1.5 rounded-[6px] py-3 text-[13px] font-medium text-muted transition-colors duration-200 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      {t.admin.lesson.back}
    </Link>
  );
}
