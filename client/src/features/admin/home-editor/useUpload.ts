import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../../i18n/useAdminI18n";
import { uploadMedia, UploadFailed, type UploadResult, type UploadSlot } from "../upload-media";

const isFilm = (slot: UploadSlot): boolean => slot === "film" || slot === "trailer";

/** What the server takes, by the end of the name; it then checks the bytes. */
const FILM_NAME = /\.(mp4|mov|m4v|webm|mkv)$/iu;
const PICTURE_NAME = /\.(png|jpe?g|webp)$/iu;
const FILM_BYTES = 2 * 1024 ** 3;
const PICTURE_BYTES = 10 * 1024 ** 2;

/** What the file chooser offers. A hint and nothing more. */
export const acceptOf = (slot: UploadSlot): string =>
  isFilm(slot) ? "video/*,.mkv" : "image/png,image/jpeg,image/webp";

/**
 * One file on its way to the home page.
 *
 * The obvious mistakes are answered here, before a byte is sent: nobody
 * should wait for a two-gigabyte film to arrive to be told it was a PDF. The
 * server checks all of it again.
 *
 * Stopped when the control goes away, so a deleted row does not leave a film
 * travelling to nowhere.
 */
export function useUpload(slot: UploadSlot, onDone: (result: UploadResult, file: File) => void) {
  const words = useI18n().t.admin.home.upload;
  /** 0 to 1 while it is being sent, or null. */
  const [sent, setSent] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [last, setLast] = useState<File | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => () => cancelRef.current?.(), []);

  const send = useCallback(
    (file: File) => {
      const film = isFilm(slot);
      setLast(null);
      if (!(film ? FILM_NAME : PICTURE_NAME).test(file.name)) {
        setProblem(film ? words.wrongFilm : words.wrongPicture);
        return;
      }
      if (file.size > (film ? FILM_BYTES : PICTURE_BYTES)) {
        setProblem(film ? words.filmTooLarge : words.pictureTooLarge);
        return;
      }

      setProblem(null);
      setSent(0);
      const handle = uploadMedia(slot, file, setSent);
      cancelRef.current = handle.cancel;

      handle.done
        .then((result) => done.current(result, file))
        .catch((failure: unknown) => {
          setLast(file);
          if (!(failure instanceof UploadFailed)) return setProblem(words.failed);
          if (failure.cancelled) return setProblem(words.stopped);
          if (failure.status === 413) {
            return setProblem(film ? words.filmTooLarge : words.pictureTooLarge);
          }
          if (failure.status === 415) return setProblem(film ? words.wrongFilm : words.wrongPicture);
          setProblem(failure.status === 503 ? words.noTools : words.failed);
        })
        .finally(() => {
          setSent(null);
          cancelRef.current = null;
        });
    },
    [slot, words],
  );

  const cancel = useCallback(() => cancelRef.current?.(), []);
  const retry = last === null ? null : () => send(last);

  return { sent, problem, send, cancel, retry };
}
