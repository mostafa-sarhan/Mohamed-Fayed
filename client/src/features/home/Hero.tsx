import { useRef, useState, type CSSProperties } from "react";
import type { Fact, HomeContent } from "./content.types";
import { JoinButtons, RisingLines } from "./parts";
import { useFilm } from "./use-film";
import { clamp, setVar, useFrame, useSeen } from "./use-scroll";

/** The opening: the promise, the paragraph and the two ways in. */
export function Hero({
  content,
  joinHref,
  instapayHref,
}: {
  content: HomeContent;
  /** Where "Join the course" goes. One function decides; see destinations.ts. */
  joinHref: string;
  instapayHref: string | null;
}) {
  const { hero } = content;
  const { ref, seen } = useSeen<HTMLElement>();

  return (
    <section ref={ref} className={`hm-hero hm-wide hm-rise ${seen ? "is-in" : ""}`}>
      <h1>
        <RisingLines lines={hero.headingLines} />
      </h1>
      <div>
        <p>{hero.body}</p>
        <JoinButtons
          joinHref={joinHref}
          join={hero.join}
          instapayHref={instapayHref}
          instapay={hero.instapay}
        />
      </div>
    </section>
  );
}

/**
 * The trailer, which opens out to the edges of the screen as it is scrolled
 * into. The box keeps its size throughout and only its clip changes, so
 * nothing below it moves.
 *
 * Once there is a film it starts by itself, silently — the only way a browser
 * lets one start — and a press anywhere on it plays it from the beginning
 * with its sound. Where movement is not wanted, or the browser holds it back,
 * the still stands and the button is an ordinary play button.
 *
 * The button stays where it is: it does not follow the mouse.
 */
export function Trailer({ content }: { content: HomeContent }) {
  const { trailer } = content;
  const box = useRef<HTMLDivElement>(null);
  const opened = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [moving, setMoving] = useState(false);

  useFrame(box, (height) => {
    const element = box.current;
    if (!element) return;
    const y = window.scrollY;
    const top = element.getBoundingClientRect().top + y;
    const target = clamp((y - Math.max(0, top - height * 0.6)) / (height * 0.38));
    opened.current += (target - opened.current) * 0.16;
    setVar(element, "--open", opened.current);
  });

  return (
    <div
      ref={box}
      className={`hm-trailer ${playing ? "is-playing" : moving ? "is-moving" : ""}`}
      /*
       * The film's own shape, as the frame's shape.
       *
       * Set here rather than in the stylesheet because only the server knows
       * it: it measured the film when it prepared it. A frame of any other
       * shape is black bars down the sides or across the top — which is what
       * the page had at 1165x600 and at 1440x900 respectively — or a cropped
       * picture, which is worse. Null, before there is a prepared film, falls
       * through to the 16:9 in the stylesheet.
       */
      style={trailer.ratio === null ? undefined : { "--film": trailer.ratio } as CSSProperties}
    >
      {playing && trailer.src !== null ? (
        <video src={trailer.src} poster={trailer.poster ?? undefined} controls autoPlay playsInline />
      ) : (
        <>
          {trailer.src === null ? (
            trailer.poster === null ? null : (
              <img
                src={trailer.poster}
                alt={trailer.alt}
                // No width and height: the frame above already holds exactly
                // the room the still will fill, from the film's own shape, so
                // an intrinsic size here could only disagree with it.
                // The largest thing above the fold. Lowercase and spread because
                // React 18 warns about the camelCase name.
                {...{ fetchpriority: "high" }}
                decoding="async"
              />
            )
          ) : (
            <SilentTrailer
              key={trailer.src}
              src={trailer.src}
              poster={trailer.poster}
              onMoving={() => setMoving(true)}
            />
          )}
          <button
            type="button"
            className="hm-play"
            // Nothing to press until there is a film; the room is kept.
            hidden={trailer.src === null}
            onClick={() => setPlaying(true)}
          >
            <i aria-hidden="true">
              {moving ? <SoundGlyph /> : <PlayGlyph />}
            </i>
            <span>{moving ? trailer.sound : trailer.play}</span>
          </button>
        </>
      )}
    </div>
  );
}

/** The film itself, on whenever it is on the screen. The button over it speaks for it. */
function SilentTrailer({
  src,
  poster,
  onMoving,
}: {
  src: string;
  poster: string | null;
  onMoving: () => void;
}) {
  const film = useFilm({ wanted: true });

  return (
    <video
      ref={film.ref}
      className="hm-silent"
      src={src}
      poster={poster ?? undefined}
      muted
      loop
      playsInline
      preload={film.preload}
      onPlaying={onMoving}
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}

function PlayGlyph() {
  return (
    <svg width="30" height="30" viewBox="0 0 20 20">
      <path d="M5 3v14l12-7z" fill="currentColor" />
    </svg>
  );
}

function SoundGlyph() {
  return (
    <svg width="30" height="30" viewBox="0 0 20 20" fill="none">
      <path d="M3 7.5v5h3l4 3.5V4L6 7.5z" fill="currentColor" />
      <path
        d="M13 7.4a3.6 3.6 0 0 1 0 5.2M15.2 5a7 7 0 0 1 0 10"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** The four facts, as a description list, because that is what they are. */
export function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="hm-facts hm-wide">
      {facts.map((fact) => (
        <div key={fact.id}>
          <dt>{fact.term}</dt>
          <dd>{fact.detail}</dd>
        </div>
      ))}
    </dl>
  );
}
