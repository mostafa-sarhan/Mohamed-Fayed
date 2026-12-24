import { useRef } from "react";
import { useI18n } from "../../i18n/useI18n";
import type { HomeContent, Work } from "./content.types";
import { useFilm } from "./use-film";
import { clamp, setVar, smoothstep, strobe, useFrame } from "./use-scroll";

/** When each panel's light comes on, as a share of the way through. */
const LIGHTS = [0.05, 0.3, 0.55];

/**
 * The dark studio: three films side by side whose lights come on one after
 * another as the page is scrolled through.
 *
 * The section is taller than the screen and the screen inside it is sticky,
 * so the scroll position works as a dimmer. On a phone only the middle film
 * is drawn, and its light comes on with the scene.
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

    const now = through.current;
    const wide = window.innerWidth >= 900;
    pin.current.querySelectorAll<HTMLElement>(".hm-panel").forEach((panel, index) => {
      setVar(panel, "--light", strobe(clamp(now * 1.55 - (wide ? (LIGHTS[index] ?? 0) : 0))));
    });
    setVar(pin.current, "--near", clamp((-box.top / travel) * 0.5 + 0.5));
    setVar(pin.current, "--title", smoothstep(now, 0.72, 0.98));
  });

  /* A small lamp under the pointer, so the dark is worth exploring. */
  const onPointerMove = (event: React.PointerEvent): void => {
    if (event.pointerType !== "mouse") return;
    pin.current?.querySelectorAll<HTMLElement>(".hm-panel").forEach((panel) => {
      const box = panel.getBoundingClientRect();
      panel.style.setProperty("--x", `${String(event.clientX - box.left)}px`);
      panel.style.setProperty("--y", `${String(event.clientY - box.top)}px`);
    });
  };

  return (
    <section ref={section} id="work" className="hm-scene">
      <div ref={pin} className="hm-pin" onPointerMove={onPointerMove}>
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
  const film = useFilm({ wanted: true, startAt: work.startAt });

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
      <i aria-hidden="true" />
    </div>
  );
}
