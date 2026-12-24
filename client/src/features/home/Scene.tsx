import { useRef } from "react";
import { useI18n } from "../../i18n/useI18n";
import type { HomeContent, Work } from "./content.types";
import { useFilm } from "./use-film";
import { clamp, setVar, smoothstep, useFrame } from "./use-scroll";

/**
 * The studio: three films side by side, shown clearly from the first moment.
 *
 * The section is taller than the screen and the screen inside it is sticky,
 * so the scroll position works as a slow move closer and, at the end, raises
 * the title over a soft shade. On a phone only the middle film is drawn.
 */
export function Scene({ content }: { content: HomeContent }) {
  const { lang } = useI18n();
  const section = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const through = useRef(0);

  const films = content.scene.workIds
    .map((id) => content.works.find((work) => work.id === id))
    .filter((work): work is Work => work !== undefined);

  useFrame(section, (height) => {
    if (!section.current || !pin.current) return;
    const box = section.current.getBoundingClientRect();
    const travel = box.height - height;
    const target = clamp((height * 0.45 - box.top) / (height * 0.45 + travel * 0.8));
    through.current += (target - through.current) * 0.14;

    setVar(pin.current, "--near", clamp((-box.top / travel) * 0.5 + 0.5));
    setVar(pin.current, "--title", smoothstep(through.current, 0.72, 0.98));
  });

  return (
    <section ref={section} id="work" className="hm-scene">
      <div ref={pin} className="hm-pin">
        <div className="hm-panels">
          {films.map((work) => (
            <Panel key={work.id} work={work} />
          ))}
        </div>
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

function Panel({ work }: { work: Work }) {
  const film = useFilm({ wanted: true, startAt: work.startAt, src: work.src });

  return (
    <div className="hm-panel">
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
