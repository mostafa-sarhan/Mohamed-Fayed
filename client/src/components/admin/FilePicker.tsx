import { useCallback, useEffect, useRef, useState } from "react";
import {
  uploadMedia,
  UploadFailed,
  type UploadResult,
  type UploadSlot,
} from "../../features/admin/upload-media";
import { useI18n } from "../../i18n/useI18n";

/**
 * Choosing or dropping one file, and watching it go.
 *
 * Four states and no more: nothing chosen, sending, failed, done. Each has
 * exactly one thing to press, which is what keeps a control this small from
 * turning into a dialog.
 *
 * The upload is cancelled when this unmounts. Without that, closing a card
 * mid-send leaves a request running whose result nothing will read — and on
 * a film that is minutes of the owner's connection spent on bytes the
 * server will sweep away unreferenced.
 */
export function FilePicker({
  slot,
  label,
  hint,
  current,
  preparing = false,
  onUploaded,
  onRemove,
}: {
  slot: UploadSlot;
  label: string;
  hint: string;
  /** What is there now, to show beside the button. Null for nothing yet. */
  current: { src: string | null; isFilm: boolean } | null;
  /** True while the server is still preparing a film that was sent. */
  preparing?: boolean;
  onUploaded: (result: UploadResult) => void;
  /** Given only when the file can be taken away again. */
  onRemove?: () => void;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.home.upload;

  const [sending, setSending] = useState(false);
  const [percent, setPercent] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);

  const input = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<(() => void) | null>(null);

  // Stop an upload this control is no longer on screen to report.
  useEffect(() => () => cancelRef.current?.(), []);

  const send = useCallback(
    (file: File) => {
      setLastFile(file);
      setProblem(null);
      setPercent(0);
      setSending(true);

      const handle = uploadMedia(slot, file, setPercent);
      cancelRef.current = handle.cancel;

      handle.done
        .then((result) => {
          setSending(false);
          cancelRef.current = null;
          onUploaded(result);
        })
        .catch((failure: unknown) => {
          setSending(false);
          cancelRef.current = null;
          if (failure instanceof UploadFailed) {
            // A cancel is not a failure: the owner did it on purpose and
            // already knows. Anything else gets the server's own sentence,
            // which says which rule was broken.
            setProblem(failure.cancelled ? words.stopped : failure.message || words.failed);
            return;
          }
          setProblem(words.failed);
        });
    },
    [slot, onUploaded, words.failed, words.stopped],
  );

  const percentText = new Intl.NumberFormat(locale, { style: "percent" }).format(percent);

  return (
    <div className="grid grid-cols-1 gap-2">
      <span className="text-[13px] font-semibold text-ink">{label}</span>

      {current?.src != null && !sending && (
        <div className="overflow-hidden rounded-lg border border-line bg-bg">
          {current.isFilm ? (
            // Muted and loop, as the page itself plays them, and no controls:
            // this is a thumbnail, not a player.
            <video src={current.src} muted loop playsInline className="block h-28 w-full object-cover" />
          ) : (
            <img src={current.src} alt="" className="block h-28 w-full object-contain" />
          )}
        </div>
      )}

      {preparing && (
        <p className="m-0 text-[13px] text-muted" aria-live="polite">
          {t.admin.home.work.preparing}
        </p>
      )}

      {sending ? (
        <div className="grid grid-cols-1 gap-2">
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(percent * 100)}
            aria-label={label}
            className="h-2 w-full overflow-hidden rounded-full bg-chip"
          >
            <div
              className="h-full bg-ink transition-[width] duration-150"
              style={{ width: `${String(Math.round(percent * 100))}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-muted">{words.sending(percentText)}</span>
            <button type="button" className={BUTTON} onClick={() => cancelRef.current?.()}>
              {words.cancel}
            </button>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            const file = event.dataTransfer.files[0];
            if (file !== undefined) send(file);
          }}
          className={`grid grid-cols-1 gap-1 rounded-lg border border-dashed p-3 text-center transition-colors ${
            over ? "border-ink bg-chip" : "border-line"
          }`}
        >
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" className={BUTTON} onClick={() => input.current?.click()}>
              {current?.src == null ? words.choose : words.replace}
            </button>
            {onRemove !== undefined && current?.src != null && (
              <button type="button" className={BUTTON} onClick={onRemove}>
                {words.remove}
              </button>
            )}
            {problem !== null && lastFile !== null && (
              <button type="button" className={BUTTON} onClick={() => send(lastFile)}>
                {words.retry}
              </button>
            )}
          </div>
          <span className="text-[12px] text-muted">{words.drop}</span>
          <span className="text-[12px] text-muted">{hint}</span>
        </div>
      )}

      {problem !== null && (
        <p className="m-0 text-[13px] text-danger" role="alert">
          {problem}
        </p>
      )}

      <input
        ref={input}
        type="file"
        className="hidden"
        accept={ACCEPT[slot]}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file !== undefined) send(file);
          // Cleared so choosing the same file twice in a row fires again,
          // which is exactly what a retry after a failure looks like.
          event.target.value = "";
        }}
      />
    </div>
  );
}

/**
 * What the file chooser offers, per slot.
 *
 * A hint to the owner's file dialog and nothing more: the server decides
 * what it will take, from the file's own bytes. A browser that ignores this
 * — or an owner who types a name past it — changes nothing.
 */
const ACCEPT: Record<UploadSlot, string> = {
  film: "video/mp4,video/quicktime,video/webm,video/x-matroska",
  trailer: "video/mp4,video/quicktime,video/webm,video/x-matroska",
  poster: "image/png,image/jpeg,image/webp",
  photo: "image/png,image/jpeg,image/webp",
  logo: "image/png,image/jpeg,image/webp",
};

const BUTTON =
  "inline-flex h-9 cursor-pointer items-center rounded-full border border-line bg-bg px-3 text-[13px] font-semibold text-ink";
