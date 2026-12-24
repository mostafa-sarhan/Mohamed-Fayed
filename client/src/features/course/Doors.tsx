import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { prefersReducedMotion } from "../../lib/motion";
import { useHls } from "../learn/use-hls";
import { freePlaylistUrl, freePosterUrl } from "./course.api";
import type { PublicLesson } from "./course.types";
import { clock } from "./lengths";
import type { Trailer } from "./use-trailer";

/**
 * The free lessons: three doors, one of them open.
 *
 * Films side by side, the open one wide and the others narrow with their
 * names upright. Moving over one opens it. Pressing the open one plays it
 * with sound, and the row grows to the full width of the page. On a phone
 * they are stacked bars and the open one is tall — all of which is the CSS's
 * job, not this component's; what is here is which door is open, which one
 * is playing, and nothing else.
 *
 * **Nothing streams until somebody presses play.** A closed door, and an
 * open one nobody has pressed, is the lesson's poster: one image. The
 * design's prototype loops three clips behind the heading, which it can
 * because its clips are three seconds long. A real lesson is eight minutes
 * of encrypted HLS, and three of those playing silently behind a page nobody
 * has touched is tens of megabytes charged to an Egyptian mobile plan to
 * decorate a heading. The poster stands in until it is asked for, which is
 * what the brief allows for exactly this reason.
 *
 * How many doors: one free lesson is one wide door, two are two, three or
 * more put the first three here and the rest are reached from the list
 * below. None, and the one wide door holds the trailer instead — see
 * `TrailerDoor`, which is what a visitor sees before any lesson has been
 * marked free.
 */

/** How many doors the row holds. Past this, the list below has them. */
export const DOORS = 3;

export type PlayRequest = { lessonId: string; at: number };

type Props = {
  lessons: PublicLesson[];
  /** Every lesson in the course, for "there are 36 more lessons inside". */
  lessonsTotal: number;
  joinHref: string;
  /** Raised by the module list's "Watch" buttons: open this one and play it. */
  request: PlayRequest | null;
  /** Shown in the one wide door when no lesson is free. */
  trailer: Trailer;
};

export function Doors({ lessons, lessonsTotal, joinHref, request, trailer }: Props) {
  const { t, locale } = useI18n();
  const shown = lessons.slice(0, DOORS);

  const [open, setOpen] = useState(0);
  /** The lesson that is streaming. Null until somebody presses something. */
  const [sounding, setSounding] = useState<string | null>(null);
  const [paused, setPaused] = useState(true);
  const [ended, setEnded] = useState(false);
  const [at, setAt] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const row = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  const film = useHls({
    video,
    src: sounding === null ? null : freePlaylistUrl(sounding),
    startAt: 0,
    attempt,
  });

  /** Open a door and turn the sound on. */
  const start = useCallback(
    (index: number) => {
      const lesson = shown[index];
      if (lesson === undefined) return;

      setOpen(index);
      setEnded(false);
      setAt(0);
      if (sounding === lesson.id) {
        // The same lesson again: `useHls` rebuilds on a new attempt, which is
        // what "Watch again" needs after the film has run to the end.
        setAttempt((n) => n + 1);
      }
      setSounding(lesson.id);
    },
    [shown, sounding],
  );

  /*
   * The module list's "Watch" buttons: scroll up here and play.
   *
   * Keyed on the timestamp as well as the lesson, so pressing the same
   * button twice plays it twice rather than being swallowed as "no change".
   */
  const servedRequest = useRef(0);
  useEffect(() => {
    if (request === null || request.at === servedRequest.current) return;
    const index = shown.findIndex((lesson) => lesson.id === request.lessonId);
    if (index === -1) return;

    servedRequest.current = request.at;
    row.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
    start(index);
  }, [request, shown, start]);

  /** Pressing a door does one of three things, depending which door it is. */
  const press = (index: number): void => {
    if (index !== open) {
      /*
       * A door that is not the open one.
       *
       * If something is already playing, carry the sound across to this
       * lesson — that is what the row being wide means. If nothing is, just
       * open it: a press on a narrow poster is "show me this one", not
       * "start it", and starting it would be a surprise with sound in it.
       */
      if (sounding !== null) start(index);
      else {
        setOpen(index);
        setEnded(false);
      }
      return;
    }

    if (sounding === null) {
      start(index);
      return;
    }

    if (video === null) return;
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
  };

  const hover = (index: number, event: React.PointerEvent): void => {
    /*
     * Mouse only, and not while something is playing.
     *
     * On a touch screen the browser fires a hover on the way to a tap, so
     * without the first check one door would open under the finger and
     * another would be pressed. The second is what stops a cursor drifting
     * across the row from cutting off the lesson somebody is watching.
     */
    if (event.pointerType !== "mouse" || sounding !== null) return;
    setOpen(index);
    setEnded(false);
  };

  const toggleFullScreen = (): void => {
    if (document.fullscreenElement !== null) void document.exitFullscreen();
    else void frame.current?.requestFullscreen().catch(() => undefined);
  };

  if (shown.length === 0) return <TrailerDoor trailer={trailer} />;

  // "36 more lessons inside": everything in the course that is not free.
  const left = lessonsTotal - lessons.length;

  return (
    <section
      ref={row}
      id="free"
      aria-label={t.course.doors.label}
      className={`cp-doors ${sounding === null ? "" : "is-playing"} ${
        sounding !== null && !paused ? "is-sounding" : ""
      }`}
    >
      {shown.map((lesson, index) => {
        const isOpen = index === open;
        const isSounding = sounding === lesson.id;
        const length = clock(lesson.durationSec, locale);
        const playing = isSounding && !paused;

        return (
          <div
            key={lesson.id}
            ref={isSounding ? frame : null}
            className={`cp-door ${isOpen ? "is-open" : ""} ${
              isSounding && (ended || film.trouble !== null) ? "is-ended" : ""
            }`}
            onPointerEnter={(event) => hover(index, event)}
          >
            {isSounding ? (
              /* No `controls`: the disc, the scrub bar and the button below
                 are the controls, as the design draws them. */
              <video
                ref={setVideo}
                playsInline
                autoPlay
                poster={freePosterUrl(lesson.id)}
                onPlay={() => setPaused(false)}
                onPause={() => setPaused(true)}
                onEnded={() => setEnded(true)}
                onTimeUpdate={(event) => {
                  const element = event.currentTarget;
                  if (element.duration > 0) setAt(element.currentTime / element.duration);
                }}
              />
            ) : (
              <img src={freePosterUrl(lesson.id)} alt="" loading="lazy" />
            )}

            <i aria-hidden="true" />

            <button
              type="button"
              onClick={() => press(index)}
              aria-label={`${playing ? t.course.doors.pause : t.course.doors.play}: ${
                lesson.title
              }`}
            >
              <span className="cp-upright" aria-hidden="true">
                {lesson.title}
              </span>

              <span className="cp-cap" aria-hidden="true">
                <u>{playing ? <PauseGlyph /> : <PlayGlyph />}</u>
                <span>
                  <b>{lesson.title}</b>
                  <small>
                    {length === null ? t.course.doors.free : t.course.doors.freeAnd(length)}
                  </small>
                </span>
              </span>
            </button>

            {isSounding ? (
              <>
                <input
                  type="range"
                  className="cp-seek"
                  min={0}
                  max={1000}
                  step={1}
                  value={Math.round(at * 1000)}
                  aria-label={t.course.doors.seek}
                  style={{ "--at": `${String(at * 100)}%` } as React.CSSProperties}
                  onChange={(event) => {
                    if (video !== null && video.duration > 0) {
                      video.currentTime = (Number(event.target.value) / 1000) * video.duration;
                    }
                  }}
                />

                {/* Not in the design, which has no way into full screen at
                    all. A lesson somebody is watching has to have one. */}
                <button
                  type="button"
                  className="cp-full"
                  onClick={toggleFullScreen}
                  aria-label={t.learn.player.fullScreen}
                >
                  <FullScreenGlyph />
                </button>
              </>
            ) : null}

            {isSounding && film.trouble !== null ? (
              <div className="cp-ended">
                <b>{t.course.doors.trouble}</b>
              </div>
            ) : isSounding && ended ? (
              <div className="cp-ended">
                <b>
                  {left > 0
                    ? t.course.doors.moreInside(left, formatCount(left, locale))
                    : t.course.doors.moreInsidePlain}
                </b>
                <Link className="cp-join" to={joinHref}>
                  <span>{t.course.join}</span>
                  <i aria-hidden="true">
                    <ArrowGlyph />
                  </i>
                </Link>
                <button type="button" onClick={() => start(index)}>
                  {t.course.doors.watchAgain}
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

/* -- the one wide door, when no lesson is free ----------------------------- */

/**
 * The trailer, in the place the free lessons would have been.
 *
 * A course with nothing marked free still has something to show, and the
 * specification says what: one wide door holding the trailer film, or its
 * picture when there is no film. So this is not an empty state dressed up —
 * it is the same row, the same height, the same shape on a phone, with one
 * door in it.
 *
 * **Nothing to press if there is only a picture.** A play button drawn over a
 * still that has no film behind it is a button that can only disappoint, and
 * the disappointment arrives after the press rather than before it. With no
 * film the door is an image and an image only: no button, no disc, no
 * caption promising a length. With a film it behaves as any other door does
 * — press to play with sound, press again to pause.
 *
 * With neither, nothing is drawn at all. The sentence at the top of the page
 * has already stopped promising free lessons by then, so the page simply
 * moves from the title to what is inside the course, which is the truth
 * about a course that has no trailer and nothing free in it.
 */
function TrailerDoor({ trailer }: { trailer: Trailer }) {
  const { t } = useI18n();
  const [playing, setPlaying] = useState(false);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const frame = useRef<HTMLDivElement>(null);

  if (!trailer.known || (trailer.src === null && trailer.poster === null)) return null;

  const press = (): void => {
    if (trailer.src === null) return;
    if (!playing) {
      setPlaying(true);
      return;
    }
    if (video === null) return;
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
  };

  const full = (): void => {
    if (document.fullscreenElement !== null) void document.exitFullscreen();
    else void frame.current?.requestFullscreen().catch(() => undefined);
  };

  const sounding = playing && trailer.src !== null;

  return (
    <section
      id="free"
      aria-label={t.course.doors.trailerLabel}
      className={`cp-doors is-one ${sounding ? "is-playing is-sounding" : ""}`}
    >
      <div ref={frame} className="cp-door is-open">
        {sounding ? (
          <video
            ref={setVideo}
            src={trailer.src ?? undefined}
            poster={trailer.poster ?? undefined}
            playsInline
            autoPlay
            controls={false}
            onPlay={() => setPlaying(true)}
            onEnded={() => setPlaying(false)}
          />
        ) : (
          <img src={trailer.poster ?? undefined} alt={t.course.doors.trailerAlt} />
        )}

        <i aria-hidden="true" />

        {/* The whole difference between a film and a picture, in one
            condition: with no film there is no control here at all. */}
        {trailer.src === null ? null : (
          <button type="button" onClick={press} aria-label={t.course.doors.trailerPlay}>
            <span className="cp-cap" aria-hidden="true">
              <u>
                <PlayGlyph />
              </u>
              <span>
                <b>{t.course.doors.trailerName}</b>
                <small>{t.course.doors.trailerNote}</small>
              </span>
            </span>
          </button>
        )}

        {sounding ? (
          <button
            type="button"
            className="cp-full"
            onClick={full}
            aria-label={t.learn.player.fullScreen}
          >
            <FullScreenGlyph />
          </button>
        ) : null}
      </div>
    </section>
  );
}

/* -- odds and ends --------------------------------------------------------- */

function formatCount(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

function PlayGlyph() {
  return (
    <svg width="26" height="26" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 3v14l12-7z" fill="currentColor" />
    </svg>
  );
}

function PauseGlyph() {
  return (
    <svg width="26" height="26" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 3h3.5v14H5zM11.5 3H15v14h-3.5z" fill="currentColor" />
    </svg>
  );
}

function FullScreenGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 7.5V3h4.5M16.5 7.5V3H12M3 12.5V17h4.5M16.5 12.5V17H12" />
    </svg>
  );
}

function ArrowGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
    </svg>
  );
}
