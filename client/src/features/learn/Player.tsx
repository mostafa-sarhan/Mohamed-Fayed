import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { masterPlaylistUrl, posterUrl } from "./learn.api";
import { useHls, type FilmTrouble } from "./use-hls";
import { Watermark } from "./Watermark";

const SPEEDS = [1, 1.25, 1.5, 2] as const;

type Props = {
  lessonId: string;
  /** Where to resume, in whole seconds. */
  startAt: number;
  /** The signed-in student's address, drawn over the picture. */
  email: string;
  /** Called about every ten seconds, on pause, and when the page is left. */
  onProgress: (positionSec: number) => void;
  /** Called once when the film reaches its end. */
  onEnded: () => void;
};

/**
 * The lesson player.
 *
 * Built on a plain `<video>` with the browser's own controls turned off,
 * because the controls are part of the design and because `controls` on a
 * `<video>` brings a download button and a picture-in-picture button with it
 * on most browsers — two one-click ways to take a copy of a film that is
 * otherwise encrypted and short-lived.
 */
export function Player({ lessonId, startAt, email, onProgress, onEnded }: Props) {
  const { t } = useI18n();
  const wrapper = useRef<HTMLDivElement | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [element, setElement] = useState<HTMLVideoElement | null>(null);

  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [full, setFull] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  /*
   * The watermark needs to know which element is the player.
   *
   * As state rather than as a ref, because the mark is told about it through
   * a prop and a ref does not re-render when it is filled in.
   */
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);

  const film = useHls({ video: element, src: masterPlaylistUrl(lessonId), startAt, attempt });

  /*
   * The position the page saves is read from a ref, not from state.
   *
   * The save fires on a timer and when the tab is hidden, and both of those
   * run from closures that were made when the effect was set up. A ref is the
   * value *now*; `at` would be the value when the timer was last rebuilt,
   * which is how a player saves a position ten seconds out of date.
   */
  const position = useRef(0);
  position.current = at;

  const report = useCallback(() => {
    if (position.current > 0) onProgress(position.current);
  }, [onProgress]);

  /* -- saving: every ten seconds, on pause, and on the way out ------------- */

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(report, 10_000);
    return () => window.clearInterval(timer);
  }, [playing, report]);

  useEffect(() => {
    /*
     * `visibilitychange`, not `beforeunload`.
     *
     * A phone closing a tab or switching apps often never fires `unload` at
     * all, and `beforeunload` is unreliable on every mobile browser. Hidden
     * is the last moment the page is certain to be told about.
     */
    const onHide = () => {
      if (document.visibilityState === "hidden") report();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", report);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", report);
      report();
    };
  }, [report]);

  /* -- the element's own events -------------------------------------------- */

  useEffect(() => {
    const node = video.current;
    if (node === null) return;
    setElement(node);

    const onTime = () => setAt(node.currentTime);
    const onMeta = () => setLength(Number.isFinite(node.duration) ? node.duration : 0);
    const onPlay = () => setPlaying(true);
    const onPause = () => {
      setPlaying(false);
      report();
    };
    const onEnd = () => {
      setPlaying(false);
      onEnded();
    };

    node.addEventListener("timeupdate", onTime);
    node.addEventListener("loadedmetadata", onMeta);
    node.addEventListener("durationchange", onMeta);
    node.addEventListener("play", onPlay);
    node.addEventListener("pause", onPause);
    node.addEventListener("ended", onEnd);

    return () => {
      node.removeEventListener("timeupdate", onTime);
      node.removeEventListener("loadedmetadata", onMeta);
      node.removeEventListener("durationchange", onMeta);
      node.removeEventListener("play", onPlay);
      node.removeEventListener("pause", onPause);
      node.removeEventListener("ended", onEnd);
    };
  }, [report, onEnded]);

  useEffect(() => {
    const onFull = () => setFull(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", onFull);
    return () => document.removeEventListener("fullscreenchange", onFull);
  }, []);

  /**
   * The mark was taken off the picture, so the film stops.
   *
   * Pausing and not refusing: the student keeps the lesson, keeps his
   * session, and can press play the moment the mark is back — which it
   * already is by the time this runs. Nothing is reported anywhere and
   * nobody is accused; the point is that a recording made from this page
   * carries the address of the account that made it, and a film that stops
   * whenever the mark goes is what keeps that true.
   */
  const markTampered = useCallback(() => {
    video.current?.pause();
  }, []);

  /* -- the controls --------------------------------------------------------- */

  const toggle = useCallback(() => {
    const node = video.current;
    if (node === null) return;
    if (node.paused) void node.play().catch(() => undefined);
    else node.pause();
  }, []);

  const seekBy = useCallback((seconds: number) => {
    const node = video.current;
    if (node === null) return;
    node.currentTime = Math.max(0, Math.min(node.duration || 0, node.currentTime + seconds));
  }, []);

  const goFullScreen = useCallback(() => {
    // The wrapper, not the video: full screen on the element itself hands the
    // browser's own controls back and loses the watermark and ours with them.
    if (document.fullscreenElement !== null) void document.exitFullscreen();
    else void wrapper.current?.requestFullscreen().catch(() => undefined);
  }, []);

  const changeSpeed = useCallback(() => {
    const next = (speedIndex + 1) % SPEEDS.length;
    setSpeedIndex(next);
    if (video.current) video.current.playbackRate = SPEEDS[next]!;
  }, [speedIndex]);

  const toggleMute = useCallback(() => {
    const node = video.current;
    if (node === null) return;
    node.muted = !node.muted;
    setMuted(node.muted);
  }, []);

  /**
   * Space, arrows, F and M — on the wrapper, which is focusable.
   *
   * Not on the window: a student typing in the help box or tabbing through
   * the lesson list would otherwise find the space bar playing the film.
   */
  const onKey = (event: React.KeyboardEvent) => {
    const handled: Record<string, () => void> = {
      " ": toggle,
      k: toggle,
      ArrowRight: () => seekBy(5),
      ArrowLeft: () => seekBy(-5),
      ArrowUp: () => seekBy(30),
      ArrowDown: () => seekBy(-30),
      f: goFullScreen,
      m: toggleMute,
    };
    const action = handled[event.key] ?? handled[event.key.toLowerCase()];
    if (action === undefined) return;
    event.preventDefault();
    action();
  };

  if (film.trouble !== null) {
    return (
      <Trouble
        trouble={film.trouble}
        onRetry={() => {
          setAttempt((count) => count + 1);
        }}
      />
    );
  }

  return (
    <div
      ref={(node) => {
        wrapper.current = node;
        setFrame(node);
      }}
      tabIndex={0}
      onKeyDown={onKey}
      aria-label={t.learn.player.label}
      className="group relative isolate aspect-video w-full overflow-hidden rounded-[18px] bg-black outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    >
      <video
        ref={video}
        playsInline
        poster={posterUrl(lessonId)}
        // No `controls`: the browser's own bar brings a download button and a
        // picture-in-picture button with it.
        className="h-full w-full bg-black object-contain"
        onContextMenu={(event) => event.preventDefault()}
      />

      <Watermark email={email} player={frame} onTampered={markTampered} />

      {/* The big button, over the poster, until the film is running. */}
      {!playing && (
        <button
          type="button"
          onClick={toggle}
          aria-label={t.learn.player.play}
          className="absolute inset-0 z-10 grid place-items-center"
        >
          <span className="grid h-[86px] w-[86px] place-items-center rounded-full bg-white/95 text-accent shadow-[0_10px_40px_rgba(0,0,0,0.3)] transition-transform duration-200 hover:scale-105 motion-reduce:transition-none">
            <svg width="30" height="30" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5 3v14l12-7z" fill="currentColor" />
            </svg>
          </span>
        </button>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/70 to-transparent p-3 ltr:pl-4 rtl:pr-4">
        <div className="pointer-events-auto flex items-center gap-3 text-white">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? t.learn.player.pause : t.learn.player.play}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-white/15"
          >
            {playing ? (
              <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                <path fill="currentColor" d="M5 3h4v14H5zM11 3h4v14h-4z" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                <path fill="currentColor" d="M5 3v14l12-7z" />
              </svg>
            )}
          </button>

          <span className="w-[46px] shrink-0 text-[13px] tabular-nums">{clock(at)}</span>

          <input
            type="range"
            min={0}
            max={Math.max(1, Math.floor(length))}
            value={Math.floor(at)}
            aria-label={t.learn.player.seek}
            onChange={(event) => {
              const node = video.current;
              if (node) node.currentTime = Number(event.target.value);
            }}
            className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-white/30 accent-white"
          />

          <span className="w-[46px] shrink-0 text-[13px] tabular-nums">{clock(length)}</span>

          <button
            type="button"
            onClick={changeSpeed}
            aria-label={t.learn.player.speed}
            className="shrink-0 rounded-full px-2 py-1 text-[13px] tabular-nums hover:bg-white/15"
          >
            {SPEEDS[speedIndex]}x
          </button>

          {film.levels.length > 1 && (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-label={t.learn.player.quality}
                className="rounded-full px-2 py-1 text-[13px] hover:bg-white/15"
              >
                {film.level === -1 ? t.learn.player.auto : film.levels[film.level]}
              </button>
              {menuOpen && (
                <ul className="absolute bottom-full z-30 mb-2 min-w-[108px] overflow-hidden rounded-[10px] bg-black/90 py-1 text-[13px] ltr:right-0 rtl:left-0">
                  <QualityChoice
                    label={t.learn.player.auto}
                    chosen={film.level === -1}
                    onChoose={() => {
                      film.chooseLevel(-1);
                      setMenuOpen(false);
                    }}
                  />
                  {/* Best first. hls.js hands its levels over smallest to
                      largest; a quality menu that opens on 480p reads as an
                      apology. The real index goes with each one, so what is
                      reordered is the list and not the choice. */}
                  {film.levels
                    .map((height, index) => ({ height, index }))
                    .reverse()
                    .map(({ height, index }) => (
                      <QualityChoice
                        key={height}
                        label={height}
                        chosen={film.level === index}
                        onChoose={() => {
                          film.chooseLevel(index);
                          setMenuOpen(false);
                        }}
                      />
                    ))}
                </ul>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? t.learn.player.unmute : t.learn.player.mute}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-white/15"
          >
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
              {muted ? (
                <path d="M3 7v6h3l5 4V3L6 7H3zm11.3-.7 1.4 1.4L14.4 9l1.3 1.3-1.4 1.4L13 10.4l-1.3 1.3-1.4-1.4L11.6 9l-1.3-1.3 1.4-1.4L13 7.6l1.3-1.3z" />
              ) : (
                <path d="M3 7v6h3l5 4V3L6 7H3zm10.5-.5a5 5 0 0 1 0 7l-1.2-1.2a3.3 3.3 0 0 0 0-4.6z" />
              )}
            </svg>
          </button>

          <button
            type="button"
            onClick={goFullScreen}
            aria-label={full ? t.learn.player.exitFullScreen : t.learn.player.fullScreen}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-white/15"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 20 20"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <path d="M7 3H3v4M13 3h4v4M7 17H3v-4M13 17h4v-4" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

function QualityChoice({
  label,
  chosen,
  onChoose,
}: {
  label: string;
  chosen: boolean;
  onChoose: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onChoose}
        aria-pressed={chosen}
        className={`block w-full px-3 py-1.5 text-start hover:bg-white/15 ${
          chosen ? "text-white" : "text-white/70"
        }`}
      >
        {label}
      </button>
    </li>
  );
}

/**
 * What went wrong, and the one thing worth offering about it.
 *
 * The position is kept by the page, not by the player, so "try again" picks
 * up where the film stopped rather than at the beginning — which is the
 * difference between a hiccup and losing twenty minutes.
 */
function Trouble({ trouble, onRetry }: { trouble: Exclude<FilmTrouble, null>; onRetry: () => void }) {
  const { t } = useI18n();
  const words = t.learn.trouble[trouble];

  return (
    <div
      role="alert"
      className="grid aspect-video w-full place-items-center rounded-[18px] bg-chip px-6 text-center"
    >
      <div className="max-w-[420px]">
        <p className="text-[18px] font-semibold text-fg">{words.title}</p>
        <p className="mt-2 text-[15px] leading-[1.6] text-muted">{words.detail}</p>
        {trouble !== "access" && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-5 rounded-[10px] bg-accent px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-accent-2"
          >
            {t.learn.trouble.retry}
          </button>
        )}
      </div>
    </div>
  );
}

/** 0:00, or 1:02:03 once past an hour. */
function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const s = whole % 60;
  const m = Math.floor(whole / 60) % 60;
  const h = Math.floor(whole / 3600);
  const pad = (value: number) => String(value).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
