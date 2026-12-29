import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { useVideoUploads } from "../../features/admin/VideoUploads";
import {
  prepareTimeLeft,
  sameFile,
  timeLeft,
  uploadSpeed,
  videoSize,
  type UploadPhase,
} from "../../features/admin/video-upload";
import {
  playlistHref,
  posterHref,
  VIDEO_ACCEPT,
  type UploadInProgress,
  type VideoState,
} from "../../features/admin/video.api";
import { describeVideo, duration } from "../../features/admin/video-status";
import { useI18n } from "../../i18n/useAdminI18n";
import type { AdminDictionary } from "../../i18n/types";

/** The wording, in whichever language the page is being read in. */
type VideoWords = AdminDictionary["admin"]["lesson"]["video"];

/**
 * The Video card: the one part of the lesson page with a life of its own.
 *
 * Every state it can be in is a state the owner can be left looking at for
 * an hour, so each one has to say what is happening, how far along it is,
 * and what can be done about it. The states, in the order a video moves
 * through them: nothing, uploading, paused, processing, ready, failed.
 *
 * The upload itself does not live here. It lives in the provider above the
 * router, so leaving this page does not stop it; this card finds it again by
 * lesson id when the page comes back.
 */

const VideoPlayer = lazy(() =>
  import("../../components/admin/VideoPlayer").then((module) => ({ default: module.VideoPlayer })),
);

type Props = {
  lessonId: string;
  lessonTitle: string;
  video: VideoState;
  /** Asks the page to read the lesson and the video again. */
  onChanged: () => void;
  /** Opens the "remove this video?" dialog. */
  onRemove: () => void;
  busy: boolean;
};

export function LessonVideoCard({
  lessonId,
  lessonTitle,
  video,
  onChanged,
  onRemove,
  busy,
}: Props) {
  const uploads = useVideoUploads();
  const handle = uploads.forLesson(lessonId);
  const picker = useRef<HTMLInputElement | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const headingId = useId();

  /*
   * A finished upload hands the card back to the server's answer.
   *
   * The engine says "processing" and stops; the status after that comes from
   * polling, so the handle is cleared and the page asked to re-read. Without
   * this the card would sit on the engine's last word for ever.
   */
  const { t } = useI18n();
  const words = t.admin.lesson.video;

  const phase = handle?.phase;
  useEffect(() => {
    if (phase?.kind === "processing") {
      uploads.clear(lessonId);
      onChanged();
    }
  }, [phase?.kind, lessonId, uploads, onChanged]);

  const choose = (file: File | null) => {
    setRefused(null);
    if (file === null) return;

    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!VIDEO_ACCEPT.includes(`.${extension}`)) {
      setRefused(words.notAVideo(file.name));
      return;
    }

    /*
     * A reload offering the same file continues it; a different one is
     * refused rather than started.
     *
     * Starting it would mean cancelling a 9 GB upload the owner cannot see,
     * because they picked the wrong take from a folder of similarly named
     * files. The engine sends the name, size and modified time and the
     * server decides; this check is so the refusal is immediate rather than
     * a round trip.
     */
    const waiting = video.upload;
    if (waiting && handle === null && !sameFile(file, waiting)) {
      setRefused(words.partWay(waiting.originalName));
      return;
    }

    uploads.start(lessonId, file);
  };

  const pick = () => {
    picker.current?.click();
  };

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-[18px] border border-line bg-surface p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={headingId} className="m-0 text-[15px] font-semibold text-ink">
          {words.title}
        </h2>
        <StatusPill phase={handle?.phase} video={video} />
      </div>

      <input
        ref={picker}
        type="file"
        accept={VIDEO_ACCEPT}
        className="sr-only"
        aria-label={words.choose}
        onChange={(event) => {
          choose(event.target.files?.[0] ?? null);
          // Cleared so choosing the same file twice in a row still fires.
          event.target.value = "";
        }}
      />

      <div className="mt-4">
        <Body
          lessonId={lessonId}
          lessonTitle={lessonTitle}
          video={video}
          phase={handle?.phase}
          fileName={handle?.fileName ?? null}
          busy={busy}
          onPick={pick}
          onCancel={() => {
            void uploads.cancel(lessonId).then(onChanged);
          }}
          onResume={() => {
            handle?.resume();
          }}
          onRemove={onRemove}
        />
      </div>

      {refused === null ? null : (
        <p role="alert" className="m-0 mt-3 text-[13px] leading-[1.5] text-danger">
          {refused}
        </p>
      )}
    </section>
  );
}

/* -- the status pill -------------------------------------------------------- */

function StatusPill({ phase, video }: { phase: UploadPhase | undefined; video: VideoState }) {
  const { t } = useI18n();
  const { tone, label } = pillFor(phase, video, t);
  const colours = {
    ok: "bg-ok-bg text-ok",
    warn: "bg-warn-bg text-warn",
    danger: "bg-danger-bg text-danger",
    muted: "bg-chip text-muted",
  }[tone];

  return (
    <span
      className={`inline-flex h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold ${colours}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 flex-none rounded-full bg-current" />
      {label}
    </span>
  );
}

function pillFor(
  phase: UploadPhase | undefined,
  video: VideoState,
  t: AdminDictionary,
): { tone: "ok" | "warn" | "danger" | "muted"; label: string } {
  const words = t.admin.lesson.video;
  const status = t.admin.course.video;

  if (phase?.kind === "paused") return { tone: "warn", label: words.paused };
  if (phase?.kind === "retrying") return { tone: "warn", label: words.reconnecting };
  if (phase?.kind === "sending" || phase?.kind === "starting") {
    return { tone: "warn", label: status.uploading };
  }
  if (phase?.kind === "processing") return { tone: "warn", label: status.processing };
  if (phase?.kind === "failed") return { tone: "danger", label: words.uploadFailed };

  // Past the upload, the lesson list and this card say the same thing, so
  // they read it from the same place.
  return describeVideo(video.status, status);
}

/* -- the body, one state at a time ------------------------------------------ */

type BodyProps = {
  lessonId: string;
  lessonTitle: string;
  video: VideoState;
  phase: UploadPhase | undefined;
  /** The file this tab is sending, when it is this tab doing the sending. */
  fileName: string | null;
  busy: boolean;
  onPick: () => void;
  onCancel: () => void;
  onResume: () => void;
  onRemove: () => void;
};

/**
 * The card's body, with the video that is still live kept underneath it.
 *
 * `playable` and `status` disagree during a replacement and both are right:
 * the status is what is being prepared, `playable` is what is being served.
 * Only the READY branch renders its own player, so every other branch that
 * has something live gets one added here rather than each remembering to.
 */
function Body(props: BodyProps) {
  const { video, phase } = props;
  const inner = <BodyFor {...props} />;

  /*
   * Whether the body is already showing the player, rather than whether the
   * status says READY.
   *
   * Not the same question, and the difference is the whole bug the walk
   * found the second time: the moment Replace is clicked, this tab has an
   * upload phase but the state it last fetched still says READY — so a check
   * on the status alone concluded "the player is already there" and added
   * nothing, while the body had in fact swapped the player out for a
   * progress bar. The owner saw the lesson's video vanish again.
   */
  const rendersItsOwnPlayer =
    (phase === undefined || phase.kind === "processing" || phase.kind === "done") &&
    !video.upload &&
    video.status === "READY";

  if (!video.playable || rendersItsOwnPlayer) return inner;

  return (
    <>
      {inner}
      <StillPlaying lessonId={props.lessonId} lessonTitle={props.lessonTitle} video={video} />
    </>
  );
}

function BodyFor(props: BodyProps) {
  const { t, locale } = useI18n();
  const words = t.admin.lesson.video;

  const { lessonId, lessonTitle, video, phase, fileName, busy, onPick, onCancel, onResume, onRemove } =
    props;

  if (phase?.kind === "paused") {
    return (
      <Progress
        name={nameOf(fileName, video, words)}
        sent={phase.sentBytes}
        total={phase.totalBytes}
        detail={words.nothingLost(phase.why)}
        action={
          <>
            <CardButton onClick={onResume}>{words.resume}</CardButton>
            <CardLink onClick={onCancel}>{t.admin.common.cancel}</CardLink>
          </>
        }
      />
    );
  }

  if (phase?.kind === "retrying") {
    return (
      <Progress
        name={nameOf(fileName, video, words)}
        sent={phase.sentBytes}
        total={phase.totalBytes}
        detail={words.retrying(
          new Intl.NumberFormat(locale).format(phase.inSeconds),
          new Intl.NumberFormat(locale).format(phase.attempt),
        )}
        action={<CardLink onClick={onCancel}>{t.admin.common.cancel}</CardLink>}
      />
    );
  }

  if (phase?.kind === "sending" || phase?.kind === "starting") {
    /*
     * While starting, show what the server already has rather than zero.
     *
     * "Starting" is the moment between picking the file and the server
     * answering with the offset, and for a resumed upload that answer is
     * most of the file. Showing 0 until it arrives makes the bar snap back
     * to the left and then jump to 27% — the walk read it mid-snap and
     * reported a restart that had not happened, which is roughly what an
     * owner would conclude too.
     */
    const sent = phase.kind === "sending" ? phase.sentBytes : (video.upload?.receivedBytes ?? 0);
    const total = phase.kind === "sending" ? phase.totalBytes : (video.upload?.totalBytes ?? 0);
    const speed = phase.kind === "sending" ? uploadSpeed(phase.bytesPerSecond) : "";
    const left =
      phase.kind === "sending" ? timeLeft(sent, total, phase.bytesPerSecond, words) : "";

    return (
      <Progress
        name={nameOf(fileName, video, words)}
        sent={sent}
        total={total}
        detail={[speed, left].filter(Boolean).join(" · ") || words.keepTabOpen}
        action={<CardLink onClick={onCancel}>{t.admin.common.cancel}</CardLink>}
      />
    );
  }

  if (phase?.kind === "failed") {
    return (
      <Failed
        why={phase.why}
        onTryAgain={onPick}
        onCancel={onCancel}
      />
    );
  }

  /* An upload this tab did not start: a reload, or another tab's. */
  if (video.upload) {
    return <Unfinished upload={video.upload} onContinue={onPick} onCancel={onCancel} />;
  }

  if (video.status === "PROCESSING") {
    /*
     * Preparing has a bar and a time of its own, like sending does.
     *
     * It is the longer of the two waits by some way — a one-hour lesson is
     * over an hour of encoding — and it used to be the one with nothing but
     * a percentage. "You can leave this page" is only reassuring next to a
     * figure that says how long leaving it for; on its own it reads as "we
     * have no idea". The estimate is absent for the first few per cent
     * rather than wrong; see `prepareTimeLeft`.
     */
    const left = prepareTimeLeft(video.percent, video.preparingSeconds, words);

    return (
      <Progress
        name={video.originalName ?? words.yourVideo}
        sent={video.percent ?? 0}
        total={100}
        unit="percent"
        label={words.preparingLabel(video.originalName ?? words.yourVideo)}
        detail={[words.preparing, left].filter(Boolean).join(" · ")}
        action={<CardLink onClick={onCancel}>{t.admin.common.cancel}</CardLink>}
      />
    );
  }

  if (video.status === "FAILED") {
    return (
      <Failed
        why={video.reason ?? words.couldNotPrepare}
        onTryAgain={onPick}
        onCancel={onCancel}
      />
    );
  }

  if (video.status === "READY") {
    return (
      <Ready
        lessonId={lessonId}
        lessonTitle={lessonTitle}
        video={video}
        busy={busy}
        onReplace={onPick}
        onRemove={onRemove}
      />
    );
  }

  return <Empty onPick={onPick} busy={busy} />;
}

/**
 * What to call the video on the card.
 *
 * The tab's own handle first, because it is the only one that knows the name
 * at the moment it matters. The server's record arrives on the next fetch, so
 * reading only that showed "Your video" for the whole of an upload the owner
 * had just picked a file for by name — and then the real name after a reload,
 * which is the wrong way round.
 */
function nameOf(fileName: string | null, video: VideoState, words: VideoWords): string {
  return fileName ?? video.upload?.originalName ?? video.originalName ?? words.yourVideo;
}

/* -- states ---------------------------------------------------------------- */

function Empty({ onPick, busy }: { onPick: () => void; busy: boolean }) {
  const { t } = useI18n();
  const words = t.admin.lesson.video;

  const [over, setOver] = useState(false);

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => {
        setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        // Dropping is a convenience on top of the button, never the only
        // way: it does not exist on a phone and cannot be done from a
        // keyboard.
        const file = event.dataTransfer.files[0];
        if (file) {
          const input = event.currentTarget
            .closest("section")
            ?.querySelector<HTMLInputElement>('input[type="file"]');
          if (input) {
            const transfer = new DataTransfer();
            transfer.items.add(file);
            input.files = transfer.files;
            input.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }
      }}
      className={`rounded-[12px] border border-dashed px-4 py-6 text-center transition-colors ${
        over ? "border-accent bg-chip" : "border-line"
      }`}
    >
      <p className="m-0 text-[14px] text-ink">{words.dragHere}</p>
      <p className="m-0 mt-1 text-[13px] text-muted">{words.formats}</p>
      <div className="mt-3">
        <CardButton onClick={onPick} disabled={busy}>
          {words.chooseFile}
        </CardButton>
      </div>
    </div>
  );
}

type ProgressProps = {
  name: string;
  sent: number;
  total: number;
  detail: string;
  action: React.ReactNode;
  unit?: "bytes" | "percent";
  /**
   * What a screen reader is told the bar is for.
   *
   * Given by the caller because this one component now draws both waits, and
   * a bar announced as "uploading lecture.mp4" while the server is encoding
   * it says the wrong thing to the one person who cannot see that the card
   * above it says otherwise.
   */
  label?: string;
};

function Progress({ name, sent, total, detail, action, unit = "bytes", label }: ProgressProps) {
  const { t, locale } = useI18n();
  const numbers = new Intl.NumberFormat(locale);

  const percent = total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p
          className="m-0 min-w-0 truncate text-start text-[14px] font-semibold text-ink"
          title={name}
        >
          <bdi dir="auto">{name}</bdi>
        </p>
        <p dir="ltr" className="m-0 flex-none text-[13px] tabular-nums text-muted">
          {numbers.format(percent)}%
          {unit === "bytes" && total > 0 ? ` · ${videoSize(total)}` : ""}
        </p>
      </div>

      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? t.admin.lesson.video.uploadingLabel(name)}
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-chip"
      >
        <div
          className="h-full rounded-full bg-ink transition-[inline-size] duration-300"
          style={{ inlineSize: `${String(percent)}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-[13px] text-muted">{detail}</p>
        <div className="flex flex-none items-center gap-2">{action}</div>
      </div>
    </div>
  );
}

function Unfinished({
  upload,
  onContinue,
  onCancel,
}: {
  upload: UploadInProgress;
  onContinue: () => void;
  onCancel: () => void;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.lesson.video;
  const numbers = new Intl.NumberFormat(locale);

  const percent =
    upload.totalBytes > 0
      ? Math.min(100, Math.round((upload.receivedBytes / upload.totalBytes) * 100))
      : 0;

  return (
    <div>
      <p
        className="m-0 truncate text-start text-[14px] font-semibold text-ink"
        title={upload.originalName}
      >
        <bdi dir="auto">{upload.originalName}</bdi>
      </p>
      <p className="m-0 mt-1 text-[13px] leading-[1.5] text-muted">
        {words.alreadyOnServer(numbers.format(percent), videoSize(upload.totalBytes))}
      </p>
      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t.admin.lesson.video.uploadingLabel(upload.originalName)}
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-chip"
      >
        <div
          className="h-full rounded-full bg-ink transition-[inline-size] duration-300"
          style={{ inlineSize: `${String(percent)}%` }}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <CardButton onClick={onContinue}>{words.chooseTheFile}</CardButton>
        <CardLink onClick={onCancel}>{words.cancelUpload}</CardLink>
      </div>
    </div>
  );
}

function Failed({
  why,
  onTryAgain,
  onCancel,
}: {
  why: string;
  onTryAgain: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const words = t.admin.lesson.video;

  return (
    <div>
      <p role="alert" className="m-0 text-[13px] leading-[1.5] text-danger">
        {why}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <CardButton onClick={onTryAgain}>{words.tryAgain}</CardButton>
        <CardLink onClick={onCancel}>{words.clear}</CardLink>
      </div>
    </div>
  );
}

function Ready({
  lessonId,
  lessonTitle,
  video,
  busy,
  onReplace,
  onRemove,
}: {
  lessonId: string;
  lessonTitle: string;
  video: VideoState;
  busy: boolean;
  onReplace: () => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const words = t.admin.lesson.video;

  return (
    <div>
      <Suspense
        fallback={
          <div className="aspect-video w-full animate-pulse rounded-[12px] bg-chip" aria-hidden="true" />
        }
      >
        <VideoPlayer
          src={playlistHref(lessonId)}
          poster={video.hasPoster ? posterHref(lessonId) : undefined}
          label={words.playerLabel(lessonTitle)}
        />
      </Suspense>

      {/* A running time, a height and a size: Latin in both languages. */}
      <p dir="ltr" className="m-0 mt-3 text-start text-[13px] text-muted">
        {[
          video.durationSec === null ? null : duration(video.durationSec),
          // Not grouped: "1080p" is the name of a resolution, not a count.
          video.height === null ? null : `${String(video.height)}p`,
          video.sizeBytes === null ? null : videoSize(video.sizeBytes),
        ]
          .filter((part): part is string => part !== null)
          .join(" · ")}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <CardButton onClick={onReplace} disabled={busy}>
          {words.replace}
        </CardButton>
        <CardLink onClick={onRemove} disabled={busy}>
          {words.removeVideo}
        </CardLink>
      </div>
    </div>
  );
}

/**
 * The video students can still watch, under whatever is being prepared.
 *
 * The point of replacing a video without taking the lesson down is lost if
 * the owner cannot see that it is still there. The server keeps serving the
 * old one until the new one is ready — this is the part of that the owner
 * can actually look at.
 */
function StillPlaying({
  lessonId,
  lessonTitle,
  video,
}: {
  lessonId: string;
  lessonTitle: string;
  video: VideoState;
}) {
  const { t } = useI18n();
  const words = t.admin.lesson.video;

  return (
    <div className="mt-5 border-t border-line pt-5">
      <p className="m-0 mb-3 text-[13px] text-muted">{words.stillPlaying}</p>
      <Suspense
        fallback={
          <div
            className="aspect-video w-full animate-pulse rounded-[12px] bg-chip"
            aria-hidden="true"
          />
        }
      >
        <VideoPlayer
          src={playlistHref(lessonId)}
          poster={video.hasPoster ? posterHref(lessonId) : undefined}
          label={words.stillPlayingLabel(lessonTitle)}
        />
      </Suspense>
    </div>
  );
}

/* -- small controls --------------------------------------------------------- */

function CardButton({
  children,
  onClick,
  disabled = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-9 items-center rounded-full bg-chip px-3.5 text-[13px] font-semibold text-ink transition-colors hover:bg-line disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function CardLink({
  children,
  onClick,
  disabled = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-9 items-center rounded-full px-2 text-[13px] text-muted underline underline-offset-4 transition-colors hover:text-ink disabled:opacity-50"
    >
      {children}
    </button>
  );
}
