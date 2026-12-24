import { useRef, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import type { HomeContent, Work } from "./content.types";
import { Arrow } from "./parts";
import { useFilm } from "./use-film";
import { clamp, setVar, smoothstep, useFrame } from "./use-scroll";

/**
 * The studio: three films side by side, shown clearly from the first moment.
 *
 * One screen and no more. The films settle and the title rises as the section
 * comes into view, so by the time it fills the screen there is nothing left
 * to wait for and the page simply carries on.
 *
 * A phone has room for one film, so it shows them one at a time, turned over
 * with two arrows.
 */
export function Scene({ content }: { content: HomeContent }) {
  const { lang } = useI18n();
  const section = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const through = useRef(0);

  /** The one a phone is showing. A wider screen shows all of them. */
  const [at, setAt] = useState(1);
  const [turned, setTurned] = useState(false);

  const films = content.scene.workIds
    .map((id) => content.works.find((work) => work.id === id))
    .filter((work): work is Work => work !== undefined);

  useFrame(section, (height) => {
    if (!section.current || !pin.current) return;
    const { top } = section.current.getBoundingClientRect();
    const target = clamp((height * 0.7 - top) / (height * 0.7));
    through.current += (target - through.current) * 0.14;

    setVar(pin.current, "--near", clamp(1 - top / height));
    setVar(pin.current, "--title", smoothstep(through.current, 0.4, 0.9));
  });

  const shown = films[Math.min(at, films.length - 1)];
  const turn = (by: 1 | -1): void => {
    setTurned(true);
    setAt((now) => (Math.min(now, films.length - 1) + by + films.length) % films.length);
  };

  return (
    <section ref={section} id="work" className="hm-scene">
      <div ref={pin} className="hm-pin">
        <div className="hm-panels">
          {films.map((work) => (
            <Panel key={work.id} work={work} shown={work === shown} />
          ))}
        </div>
        {films.length > 1 ? (
          <div className="hm-turn" dir="ltr">
            <Arrow side="previous" label={content.gallery.previous} onClick={() => turn(-1)} />
            <Arrow side="next" label={content.gallery.next} onClick={() => turn(1)} />
            <p role="status" className="sr-only">
              {turned && shown ? `${shown.index}: ${shown.caption}` : ""}
            </p>
          </div>
        ) : null}
        <h2 lang={lang}>
          <span className="hm-title">
            {content.scene.headingLines.map((line) => (
              <span key={line}>{line} </span>
            ))}
          </span>
        </h2>
      </div>
    </section>
  );
}

function Panel({ work, shown }: { work: Work; shown: boolean }) {
  const film = useFilm({ wanted: true, startAt: work.startAt, src: work.src });

  return (
    <div className={`hm-panel ${shown ? "is-shown" : ""}`}>
      <video
        ref={film.ref}
        src={work.src}
        poster={work.poster}
        muted
        loop
        playsInline
        preload={film.preload}
        // The gallery below names every one of these.
        aria-hidden="true"
        tabIndex={-1}
      />
    </div>
  );
}
