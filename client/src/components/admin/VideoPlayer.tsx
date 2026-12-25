import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * Playing the owner's own encrypted HLS.
 *
 * Two paths, because the web has two:
 *
 * **Safari** plays HLS natively. Setting `src` to the playlist is all it
 * takes, and it fetches the segments and the key itself — with cookies,
 * because the requests are same-origin. Loading a JavaScript player on top
 * of that would be slower, heavier and worse at picture-in-picture and
 * AirPlay.
 *
 * **Everything else** needs hls.js, which is **imported dynamically**. That
 * is load-bearing rather than tidy: it is around 150 kB, it is only ever
 * needed by one card on one admin page, and a static import would put it in
 * the admin chunk where every sign-in would pay for it. A dynamic import
 * gives it a chunk of its own that is fetched the first time a ready video
 * is shown and never otherwise. The student bundle, which does not import
 * this file at all, cannot grow because of it.
 */

type Props = {
  /** The master playlist. */
  src: string;
  poster?: string | undefined;
  /** For the accessible name, since a video of a lesson is about something. */
  label: string;
};

type LoadState = "idle" | "loading" | "ready" | "failed";

export function VideoPlayer({ src, poster, label }: Props) {
  const words = useI18n().t.admin.lesson.video;
  const video = useRef<HTMLVideoElement | null>(null);
  const [state, setState] = useState<LoadState>("idle");

  useEffect(() => {
    const element = video.current;
    if (element === null) return;

    let cancelled = false;
    // Typed loosely because hls.js is only present at runtime, in its own
    // chunk, and a type-only import of it would be a static dependency.
    let engine: { destroy: () => void } | null = null;

    const play = async () => {
      setState("loading");
      try {
        const { default: Hls } = await import("hls.js/light");
        if (cancelled) return;

        /*
         * hls.js first, and the native player only where it cannot run.
         *
         * The obvious order is the other way round — ask the element whether
         * it plays HLS, and reach for the library only if it says no — and it
         * is wrong, which the browser walk showed by the video not playing at
         * all. Chrome answers `canPlayType("application/vnd.apple.mpegurl")`
         * with `"maybe"`, which is truthy, and then cannot play it: the
         * element was handed the playlist as its `src` and reported "no
         * supported sources". `canPlayType` is allowed to guess, and for this
         * type Chrome guesses wrongly.
         *
         * `Hls.isSupported()` is a fact rather than a guess — it is a test of
         * Media Source Extensions. So: use the library wherever it works, and
         * fall back to the element only where it does not, which in practice
         * means Safari and every browser on iOS, where the native player
         * handles HLS properly and hls.js cannot run at all.
         */
        if (!Hls.isSupported()) {
          if (element.canPlayType("application/vnd.apple.mpegurl") !== "") {
            element.src = src;
            setState("ready");
            return;
          }
          setState("failed");
          return;
        }

        const hls = new Hls({
          // The segments and the key are behind the owner's cookie session.
          // Without this they go out without one and every request is a 401.
          xhrSetup: (xhr: XMLHttpRequest) => {
            xhr.withCredentials = true;
          },
          // A lesson is watched start to finish far more often than it is
          // scrubbed, and the owner is checking their own upload. A modest
          // buffer keeps that responsive without downloading an hour of
          // video to look at the first ten seconds.
          maxBufferLength: 30,
        });

        hls.loadSource(src);
        hls.attachMedia(element);
        hls.on(Hls.Events.ERROR, (_event: unknown, data: { fatal?: boolean }) => {
          if (data.fatal === true) setState("failed");
        });

        engine = hls;
        setState("ready");
      } catch {
        if (!cancelled) setState("failed");
      }
    };

    void play();

    return () => {
      cancelled = true;
      engine?.destroy();
    };
  }, [src]);

  return (
    <div className="overflow-hidden rounded-[12px] bg-chip">
      <video
        ref={video}
        controls
        preload="metadata"
        playsInline
        poster={poster}
        aria-label={label}
        className="block h-auto w-full"
      >
        {/* A track element with no captions is still the right place for the
            browser to put its own, and its absence is what makes some screen
            readers announce the video as having none. */}
        {words.noPlayer}
      </video>

      {state === "failed" ? (
        <p role="alert" className="m-0 px-3 py-2 text-[13px] text-danger">
          {words.cannotPlay}
        </p>
      ) : null}
    </div>
  );
}
