import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Outlet } from "react-router-dom";
import { useI18n } from "../../i18n/useAdminI18n";
import { onAdminSignedOut } from "./admin.api";
import { cancelVideo } from "./video.api";
import { uploadVideo, type UploadHandle } from "./video-upload";

/**
 * Uploads that outlive the page they were started on.
 *
 * This sits above the dashboard's routes, so moving from a lesson to the
 * students list and back does not interrupt a 9 GB upload. That is not a
 * nicety: an owner who starts an upload and then goes to answer a question
 * about a refund would otherwise come back to nothing, and would have no way
 * to know that leaving the page was what did it.
 *
 * Deliberately not a worker or a service worker. Both survive navigation too,
 * and both put the file in a second place where its progress has to be
 * mirrored back — which is a lot of machinery for a problem that a React
 * context above the router already solves. Closing the *tab* still stops it,
 * which is why there is a warning for that.
 */

type Uploads = {
  /** The upload for one lesson, if there is one in this tab. */
  forLesson: (lessonId: string) => UploadHandle | null;
  start: (lessonId: string, file: File) => UploadHandle;
  /** Cancels and tells the server to forget it. */
  cancel: (lessonId: string) => Promise<void>;
  /** Forgets a finished one, so the card stops showing it. */
  clear: (lessonId: string) => void;
  /** True while any upload in this tab is still sending. */
  busy: boolean;
};

const UploadsContext = createContext<Uploads | null>(null);

export function VideoUploadsProvider({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  const words = t.admin.lesson.video;
  const leaving = t.admin.lesson.leave.closingTab;

  /*
   * A counter nothing reads, and it is load-bearing.
   *
   * The handles are mutated in place — one object per upload, its `phase`
   * replaced as chunks land — so nothing about them changes identity, and a
   * `useState` of the map would not either. The counter is what gives the
   * context value a new identity on every change, which is what makes the
   * cards re-render.
   *
   * Re-rendering this component is not enough on its own, which is the part
   * that had to be found in a browser: the children here are `<Outlet />`,
   * and the element React Router hands it is the same element object every
   * time, so React compares it, sees no change and stops — the pages below
   * never re-rendered at all. The card sat at "0%" with no speed and no time
   * left for a whole 326 MB upload while the chunks went up perfectly, every
   * seven seconds, behind it.
   */
  const [version, redraw] = useState(0);
  const uploads = useRef(new Map<string, UploadHandle>());

  const bump = useCallback(() => {
    redraw((n) => n + 1);
  }, []);

  const start = useCallback(
    (lessonId: string, file: File) => {
      const existing = uploads.current.get(lessonId);
      if (existing) existing.cancel();

      const handle = uploadVideo({
        lessonId,
        file,
        onChange: bump,
        words,
      });

      // The rejection is handled here so an upload nobody is watching does
      // not become an unhandled promise rejection in the console. The phase
      // on the handle is what the card reads; this just stops the noise.
      handle.done.catch(() => undefined);

      uploads.current.set(lessonId, handle);
      bump();
      return handle;
    },
    [bump, words],
  );

  const cancel = useCallback(
    async (lessonId: string) => {
      uploads.current.get(lessonId)?.cancel();
      uploads.current.delete(lessonId);
      bump();
      // The server has a partial file and a row; this is what throws them
      // away. Failing here is survivable — the upload expires in a week —
      // so it does not stop the card returning to its empty state.
      await cancelVideo(lessonId).catch(() => undefined);
    },
    [bump],
  );

  const clear = useCallback(
    (lessonId: string) => {
      uploads.current.delete(lessonId);
      bump();
    },
    [bump],
  );

  const forLesson = useCallback((lessonId: string) => uploads.current.get(lessonId) ?? null, []);

  const busy = [...uploads.current.values()].some(
    (handle) =>
      handle.phase.kind === "sending" ||
      handle.phase.kind === "retrying" ||
      handle.phase.kind === "starting",
  );

  /*
   * Closing the tab warns first.
   *
   * Registered only while something is actually sending. A page that always
   * asks "are you sure" trains people to click through it, and by the time
   * it means something they no longer read it.
   */
  useEffect(() => {
    if (!busy) return;

    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Browsers ignore the text and show their own, but setting it is still
      // what marks the event as wanting a prompt in older ones.
      event.returnValue = leaving;
      return leaving;
    };

    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [busy, leaving]);

  /*
   * Signing out stops everything.
   *
   * The session ending is not a reason to keep pushing chunks at a server
   * that will refuse them — each one would refresh, fail and retry, which is
   * a sign-in screen's worth of noise in the network tab and a battery's
   * worth of pointless work.
   */
  useEffect(
    () =>
      onAdminSignedOut(() => {
        for (const handle of uploads.current.values()) handle.cancel();
        uploads.current.clear();
        bump();
      }),
    [bump],
  );

  const value = useMemo<Uploads>(
    () => ({ forLesson, start, cancel, clear, busy }),
    // `version` is in here on purpose: see the note on it above. Without it
    // the value keeps its identity for the whole upload and no card moves.
    [forLesson, start, cancel, clear, busy, version],
  );

  return (
    <UploadsContext.Provider value={value}>{children ?? <Outlet />}</UploadsContext.Provider>
  );
}

export function useVideoUploads(): Uploads {
  const value = useContext(UploadsContext);
  if (value === null) {
    throw new Error("useVideoUploads must be used inside VideoUploadsProvider.");
  }
  return value;
}
