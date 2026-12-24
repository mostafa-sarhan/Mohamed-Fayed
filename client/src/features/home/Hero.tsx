import { useRef, useState } from "react";
import type { Fact, HomeContent } from "./content.types";
import { JoinButtons, RisingLines } from "./parts";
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
 * The play button stays where it is: it does not follow the mouse.
 */
export function Trailer({ content }: { content: HomeContent }) {
  const { trailer } = content;
  const box = useRef<HTMLDivElement>(null);
  const opened = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);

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
    <div ref={box} className={`hm-trailer ${playing ? "is-playing" : ""}`}>
      {playing && trailer.src !== null ? (
        <video src={trailer.src} poster={trailer.poster} controls autoPlay playsInline />
      ) : (
        <>
          <img
            src={trailer.poster}
            alt={trailer.alt}
            width={1600}
            height={900}
            // The largest thing above the fold. Lowercase and spread because
            // React 18 warns about the camelCase name.
            {...{ fetchpriority: "high" }}
            decoding="async"
          />
          <button
            type="button"
            className="hm-play"
            onClick={() => {
              if (trailer.src === null) setWaiting(true);
              else setPlaying(true);
            }}
          >
            <i aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 20 20">
                <path d="M5 3v14l12-7z" fill="currentColor" />
              </svg>
            </i>
            <span>{trailer.play}</span>
          </button>
          {/* Until there is a film, pressing play says so. */}
          <p role="status" className={`hm-pending ${waiting ? "is-on" : ""}`}>
            {waiting ? trailer.pending : ""}
          </p>
        </>
      )}
    </div>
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
