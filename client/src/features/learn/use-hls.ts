/**
 * Attaching an encrypted HLS stream to a `<video>`, in its own chunk.
 *
 * hls.js is large. Nobody visiting the home page should pay for it, so it is
 * reached through a dynamic `import()` — Vite then puts it in a chunk of its
 * own, fetched the first time a lesson page opens and never before.
 *
 * The **light** build, which is 366 KB against the full 584 KB. What it
 * leaves out is alternate audio, subtitles, EME, CMCD, interstitials,
 * I-frame trick-play and HEVC/AC-3 in MPEG-2 TS — and this site uses none of
 * them: the encoder writes H.264 and AAC and nothing else, there is no
 * `<track>` anywhere and no second audio track, and the encryption here is
 * AES-128 clear-key, which hls.js decrypts itself. EME is for Widevine and
 * FairPlay, which are a different thing and not what this is.
 *
 * Which engine plays it is decided by `Hls.isSupported()` — that is, by
 * whether this browser has Media Source Extensions — and **not** by asking
 * the element what it can play. `canPlayType("application/vnd.apple.mpegurl")`
 * answers "maybe" in Chrome, which is a long-standing false positive: Chrome
 * has never implemented HLS, and on macOS it sometimes gets away with it
 * through the platform's decoder while the same build on Windows plays
 * nothing at all. A player that believes that answer works on the machine it
 * was written on and fails for half the students.
 *
 * It is also not merely a question of whether something plays. hls.js is what
 * knows the renditions, so it is what makes the quality control possible, and
 * it is what reports a 403 on a segment as a 403 rather than as a blank
 * screen. Native playback gives up both, so it is the fallback and not the
 * preference — iOS, where there is no MSE and the element is the only way.
 */

import { useEffect, useRef, useState } from "react";

/** What went wrong, in terms the page can say out loud. */
export type FilmTrouble = "network" | "format" | "access" | null;

type Options = {
  video: HTMLVideoElement | null;
  src: string | null;
  /** Where to start, in seconds. Applied once, when the film is ready. */
  startAt: number;
  /** Bumped by the page to try again after a failure. */
  attempt: number;
};

export type Film = {
  trouble: FilmTrouble;
  /** The heights on offer, highest first, plus "auto" as the first entry. */
  levels: string[];
  /** Which one is chosen: -1 for automatic. */
  level: number;
  chooseLevel: (level: number) => void;
};

export function useHls({ video, src, startAt, attempt }: Options): Film {
  /*
   * Where to begin, read when the film is set up rather than when the effect
   * was written.
   *
   * A ref and not a dependency: a saved position arriving a moment after the
   * player mounted must not tear the film down and build it again, which is
   * what adding it to the dependency list would do — and what the student
   * would see as the lesson restarting under them.
   */
  const begin = useRef(startAt);
  begin.current = startAt;

  const [trouble, setTrouble] = useState<FilmTrouble>(null);
  const [levels, setLevels] = useState<string[]>([]);
  const [level, setLevel] = useState(-1);
  const [choose, setChoose] = useState<{ fn: (level: number) => void }>({ fn: () => {} });

  useEffect(() => {
    if (video === null || src === null) return;

    let dead = false;
    let destroy = () => {};
    setTrouble(null);

    /**
     * Start where they left off.
     *
     * On `loadedmetadata` and not earlier. hls.js announces a parsed manifest
     * before the element has anything seekable in it, and a `currentTime`
     * written at that moment is accepted and silently discarded — the lesson
     * then begins at zero, every time, which is the whole feature failing
     * quietly. By `loadedmetadata` there is a duration and the seek sticks.
     */
    const seekOnce = () => {
      const at = begin.current;
      if (at > 0 && video.currentTime < 1) {
        try {
          video.currentTime = at;
        } catch {
          // A browser that refuses the seek plays from the start: worse, not
          // broken, and nothing a student needs to be told about.
        }
      }
    };

    /** The element plays it by itself: iOS, and nothing else in practice. */
    const playNatively = () => {
      video.src = src;
      video.addEventListener("loadedmetadata", seekOnce, { once: true });
      destroy = () => {
        video.removeEventListener("loadedmetadata", seekOnce);
        video.removeAttribute("src");
        video.load();
      };
    };

    void (async () => {
      const { default: Hls } = await import("hls.js/light");
      if (dead) return;

      if (!Hls.isSupported()) {
        // No Media Source Extensions. On an iPhone that is normal and the
        // element handles it; anywhere else it means this browser genuinely
        // cannot play the lesson, and the page says so.
        if (video.canPlayType("application/vnd.apple.mpegurl") !== "") playNatively();
        else setTrouble("format");
        return;
      }

      const hls = new Hls({
        /*
         * hls.js is told where to begin as well as being seeked there.
         *
         * This is the part that stops it fetching the first segments of a
         * lesson nobody is going to watch: with a start position it loads
         * from there instead of from zero and then jumping. The seek on
         * `loadedmetadata` below stays, because this one is a request and
         * that one is the guarantee.
         */
        startPosition: begin.current > 0 ? begin.current : -1,
        // The key and the segments are cookie-authenticated, same origin.
        xhrSetup: (xhr) => {
          xhr.withCredentials = true;
        },
        // Modest, because every segment is a request the server authorises.
        maxBufferLength: 30,
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (dead) return;
        setLevels(hls.levels.map((entry) => `${entry.height}p`));
      });

      video.addEventListener("loadedmetadata", seekOnce, { once: true });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        if (!dead) setLevel(hls.autoLevelEnabled ? -1 : data.level);
      });

      /** hls.js names its error kinds; comparing against the enum keeps it honest. */
      const NETWORK = Hls.ErrorTypes.NETWORK_ERROR;

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (dead || !data.fatal) return;

        /*
         * A 401 or 403 on a segment is not a network error.
         *
         * It is the server saying the student may no longer watch — a refund,
         * a revoked grant, a suspended account — and retrying would hammer a
         * door that is now locked. The page says so instead.
         */
        const status = data.response?.code ?? 0;
        if (status === 401 || status === 403) {
          setTrouble("access");
          hls.destroy();
          return;
        }

        if (data.type === NETWORK) {
          setTrouble("network");
          hls.destroy();
          return;
        }

        setTrouble("format");
        hls.destroy();
      });

      hls.loadSource(src);
      hls.attachMedia(video);

      setChoose({
        fn: (wanted: number) => {
          hls.currentLevel = wanted;
          setLevel(wanted);
        },
      });

      destroy = () => {
        video.removeEventListener("loadedmetadata", seekOnce);
        hls.destroy();
      };
    })();

    return () => {
      dead = true;
      destroy();
    };
    // `startAt` is not here on purpose: it is read through the ref above, so
    // a saved position arriving a moment late changes where the film begins
    // without tearing it down and starting it again.
  }, [video, src, attempt]);

  return { trouble, levels, level, chooseLevel: choose.fn };
}
