import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { prefersReducedMotion } from "../../lib/motion";
import { formatNumber } from "../../lib/relative-time";
import { freePosterUrl } from "../course/course.api";
import { LockGlyph, PlayGlyph, TickGlyph } from "../course/glyphs";
import { clock } from "../course/lengths";
import { moduleHash, moduleNumber } from "../course/numbering";
import { FilmGlance, FreeFilm } from "./FreeFilm";
import { lockedStill, type ContentModule, type Mark, type Row } from "./rows";

/**
 * The course as drawers: every module's title is always there, and its
 * lessons are under it.
 *
 * - **A name is never cut and never changed.** It is the owner's, and it is
 *   printed inside a `<bdi>` because he writes some modules in Arabic and
 *   some in English, and the page's own direction is no guide to which.
 * - **The lesson numbers run on through the course.** The fourth lesson is 4
 *   whether it is the first of module 01 or the last of module 00, because
 *   that is how somebody refers to it: "lesson 19".
 * - **The lock is a picture and nothing more.** What keeps a lesson shut is
 *   the server. A locked row is a link to the join page, and this page asks
 *   for no film but the free ones.
 */
export function Drawers({
  modules,
  open,
  onToggle,
}: {
  modules: ContentModule[];
  /** The positions of the drawers that are open. */
  open: ReadonlySet<number>;
  onToggle: (index: number) => void;
}) {
  /** The free lesson that is playing. One at a time, across the page. */
  const [playing, setPlaying] = useState<string | null>(null);

  return (
    <ol className="co-modules">
      {modules.map((module, index) => (
        <Drawer
          key={module.key}
          module={module}
          index={index}
          isOpen={open.has(index)}
          onToggle={() => {
            // A film in a drawer nobody can see is only a noise.
            if (module.rows.some((row) => row.lesson.id === playing)) setPlaying(null);
            onToggle(index);
          }}
          playing={playing}
          onPlay={(id) => setPlaying((was) => (was === id ? null : id))}
        />
      ))}
    </ol>
  );
}

function Drawer({
  module,
  index,
  isOpen,
  onToggle,
  playing,
  onPlay,
}: {
  module: ContentModule;
  index: number;
  isOpen: boolean;
  onToggle: () => void;
  playing: string | null;
  onPlay: (lessonId: string) => void;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const count = module.rows.length;
  /* Nothing to open: a module still being filmed, with no sentence either. */
  const isEmpty = count === 0 && module.summary === null;

  const minutes = module.seconds === null ? null : Math.max(1, Math.round(module.seconds / 60));
  const facts = [
    // Nothing to open yet, and the module is on this page while it is off a
    // student's own list: say which it is rather than show a bare name.
    ...(count === 0 ? [t.content.beingPrepared] : [t.content.lessons(count, formatNumber(count, locale))]),
    ...(minutes === null ? [] : [t.content.minutes(minutes, formatNumber(minutes, locale))]),
  ].join(t.content.comma);

  const title = (
    <>
      <span className="co-n" aria-hidden="true">
        {moduleNumber(index)}
      </span>
      <span className="co-t">
        <bdi dir="auto">{module.title}</bdi>
      </span>
      <span className="co-m">
        {module.free === 0 ? null : (
          <b>{t.content.freeLessons(module.free, formatNumber(module.free, locale))}</b>
        )}
        {facts}
      </span>
      {isEmpty ? null : <span className="co-x" aria-hidden="true" />}
    </>
  );

  return (
    <li id={moduleHash(index)} className={isOpen ? "is-open" : ""}>
      <h2>
        {isEmpty ? (
          <span className="co-bar">{title}</span>
        ) : (
          <button
            type="button"
            className="co-bar"
            aria-expanded={isOpen}
            aria-controls={id}
            onClick={onToggle}
          >
            {title}
          </button>
        )}
      </h2>

      {isEmpty ? null : (
        <div id={id} className="co-drawer" {...hidden(!isOpen)}>
          <div>
            {count === 0 ? (
              <p dir="auto" className="co-summary">
                {module.summary}
              </p>
            ) : (
              <ol>
                {module.rows.map((row, at) => (
                  <li
                    key={row.lesson.id}
                    // The first few come in one after another, the rest with them.
                    style={{ "--i": Math.min(at, 6) } as React.CSSProperties}
                  >
                    <Lesson
                      row={row}
                      still={lockedStill(index)}
                      at={at}
                      isPlaying={playing === row.lesson.id}
                      onPlay={() => onPlay(row.lesson.id)}
                    />
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** A closed drawer is closed to the keyboard and to a screen reader too. */
function hidden(is: boolean): Record<string, unknown> {
  // React 18 passes an unknown attribute through only as a string.
  return is ? { inert: "" } : {};
}

function Lesson({
  row,
  still,
  at,
  isPlaying,
  onPlay,
}: {
  row: Row;
  still: string;
  /** Its place in the module, which crops the picture behind the lock. */
  at: number;
  isPlaying: boolean;
  onPlay: () => void;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const { lesson, mark } = row;
  const { glancing, over, out } = useGlance(mark === "free" && !isPlaying);

  const length = clock(lesson.durationSec, locale);
  const number = formatNumber(row.number, locale);
  /* One label for the row, rather than four fragments to hear in turn. */
  const label = t.content.row(number, lesson.title, t.content.marks[mark]);

  const face = (
    <>
      <span className="co-frame" aria-hidden="true">
        {mark === "free" ? (
          <Still src={freePosterUrl(lesson.id)} instead={still} />
        ) : (
          <img
            src={still}
            alt=""
            loading="lazy"
            style={{ objectPosition: `50% ${String((at * 23 + 12) % 90)}%` }}
          />
        )}
        {glancing ? <FilmGlance lessonId={lesson.id} /> : null}
        <u>
          <MarkGlyph mark={mark} />
        </u>
      </span>
      <span className="co-name" aria-hidden="true">
        <span>{number}.</span>
        <bdi dir="auto">{lesson.title}</bdi>
      </span>
      <span className="co-end" aria-hidden="true">
        {mark === "free" ? <em>{t.content.freeWord}</em> : null}
        {length === null ? null : <time>{length}</time>}
      </span>
    </>
  );

  if (row.href !== null) {
    return (
      <Link to={row.href} className={`co-lesson is-${mark}`} aria-label={label}>
        {face}
      </Link>
    );
  }

  return (
    <>
      <button
        type="button"
        className="co-lesson is-free"
        aria-label={label}
        aria-expanded={isPlaying}
        aria-controls={id}
        onPointerEnter={over}
        onPointerLeave={out}
        onClick={onPlay}
      >
        {face}
      </button>
      <div id={id} className={`co-film ${isPlaying ? "is-on" : ""}`}>
        <div>{isPlaying ? <FreeFilm lessonId={lesson.id} title={lesson.title} /> : null}</div>
      </div>
    </>
  );
}

/** A free lesson's own picture, or the module's if it has none to show. */
function Still({ src, instead }: { src: string; instead: string }) {
  const [missing, setMissing] = useState(false);
  return (
    <img src={missing ? instead : src} alt="" loading="lazy" onError={() => setMissing(true)} />
  );
}

/** Long enough that crossing the list on the way somewhere asks for nothing. */
const GLANCE_AFTER_MS = 250;

/** Whether a real mouse is resting on something. */
function useGlance(wanted: boolean): {
  glancing: boolean;
  over: (event: React.PointerEvent) => void;
  out: () => void;
} {
  const [glancing, setGlancing] = useState(false);
  const timer = useRef(0);

  const out = (): void => {
    window.clearTimeout(timer.current);
    setGlancing(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return {
    glancing: glancing && wanted,
    out,
    over: (event) => {
      if (event.pointerType !== "mouse" || prefersReducedMotion()) return;
      timer.current = window.setTimeout(() => setGlancing(true), GLANCE_AFTER_MS);
    },
  };
}

function MarkGlyph({ mark }: { mark: Mark }) {
  if (mark === "locked") return <LockGlyph />;
  return mark === "done" ? <TickGlyph /> : <PlayGlyph />;
}

/**
 * What the page shows while it is still asking: title rows of the real
 * height, so the modules arriving moves nothing. The list says it is loading
 * once, because eight empty rows read out are eight empty rows.
 */
export function WaitingDrawers({ count = 8 }: { count?: number }) {
  const { t } = useI18n();
  return (
    <ol className="co-modules" aria-busy="true" aria-label={t.content.loading}>
      {Array.from({ length: count }, (_, index) => (
        <li key={index} aria-hidden="true">
          <div className="co-bar">
            <span className="co-n">{moduleNumber(index)}</span>
            <span className="co-ghost" />
          </div>
        </li>
      ))}
    </ol>
  );
}
