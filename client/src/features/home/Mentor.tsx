import { useRef } from "react";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import type { ClientLogo, HomeContent } from "./content.types";
import { clamp, setVar, smoothstep, useFrame } from "./use-scroll";

/**
 * The instructor: a face coming out of the dark, his name at full size, and
 * the numbers counting up as the light reaches him.
 */
export function Mentor({ content }: { content: HomeContent }) {
  const { mentor, logos } = content;
  const { locale } = useI18n();
  const section = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const numbers = useRef<HTMLDivElement>(null);
  const through = useRef(0);

  useFrame(section, (height) => {
    if (!section.current || !pin.current) return;
    const box = section.current.getBoundingClientRect();
    const target = clamp((height * 0.35 - box.top) / (box.height - height + height * 0.1));
    through.current += (target - through.current) * 0.12;

    const now = through.current;
    setVar(pin.current, "--light", smoothstep(now, 0.05, 0.62));
    setVar(pin.current, "--near", now);
    setVar(pin.current, "--title", smoothstep(now, 0.42, 0.74));

    const counted = smoothstep(now, 0.45, 0.85);
    numbers.current?.querySelectorAll("b").forEach((figure, index) => {
      const number = mentor.numbers[index];
      if (!number) return;
      const text = formatNumber(Math.round(number.value * counted), locale) + number.suffix;
      if (figure.textContent !== text) figure.textContent = text;
    });
  });

  return (
    <>
      <section ref={section} id="mentor" className="hm-mentor">
        <div ref={pin} className="hm-pin">
          <div className="hm-photo">
            <img
              src={mentor.photo}
              alt={mentor.photoAlt}
              width={1500}
              height={1500}
              loading="lazy"
            />
          </div>
          <div className="hm-about hm-wide">
            <h2>
              {mentor.nameLines.map((line) => (
                <span key={line}>{line} </span>
              ))}
            </h2>
            <div>
              <p>{mentor.body}</p>
              <div ref={numbers} className="hm-numbers">
                {mentor.numbers.map((number) => (
                  <div key={number.id}>
                    {/* Counted in the frame loop, so it is read out here. */}
                    <b aria-hidden="true">{formatNumber(number.value, locale) + number.suffix}</b>
                    <span className="sr-only">
                      {formatNumber(number.value, locale) + number.suffix}
                    </span>
                    <span>{number.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
      <LogoStrip logos={logos} label={mentor.logosLabel} />
    </>
  );
}

/** Clients' marks in one endless row: the list twice, moving by one length. */
function LogoStrip({ logos, label }: { logos: ClientLogo[]; label: string }) {
  if (logos.length === 0) return null;

  return (
    <div role="group" aria-label={label} dir="ltr" className="hm-logos">
      <ul>
        {[false, true].flatMap((again) =>
          logos.map((logo) => (
            <li key={`${logo.id}${again ? "-again" : ""}`} aria-hidden={again || undefined}>
              <img
                src={logo.src}
                alt={again ? "" : logo.alt}
                width={logo.width}
                height={logo.height}
                loading="lazy"
              />
            </li>
          )),
        )}
      </ul>
    </div>
  );
}
