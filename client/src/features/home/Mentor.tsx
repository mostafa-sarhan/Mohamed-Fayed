import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import { prefersReducedMotion } from "../../lib/motion";
import type { ClientLogo, HomeContent } from "./content.types";
import { useSeen } from "./use-scroll";

/**
 * Who is teaching it: the photograph, the paragraph, two numbers that count
 * up once, and the strip of client marks moving along underneath.
 *
 * Black, as the design has it, in both themes. This is the one section whose
 * colour is part of what it says rather than a consequence of the theme, so
 * it does not follow the theme — and because it does not, its colours are
 * written here rather than taken from the tokens.
 */
export function Mentor({ content }: { content: HomeContent }) {
  const { mentor, logos } = content;

  return (
    // scroll-mt-24 like every other section the chrome links to: the sticky
    // bar is 80px and the offer strip above it another 40, so a link that
    // lands flush would put the heading under them.
    <section id="mentor" className="scroll-mt-24 bg-black text-white">
      <div className="mx-auto grid max-w-[1440px] gap-x-14 gap-y-9 px-4 py-[clamp(56px,8vw,120px)] nav:grid-cols-[minmax(0,420px)_minmax(0,1fr)] nav:px-20">
        <div className="overflow-clip rounded-[20px] bg-white/[0.06]">
          <img
            src={mentor.photo}
            alt={mentor.photoAlt}
            width={840}
            height={1050}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </div>

        <div>
          <h2 className="text-[clamp(38px,5.4vw,84px)] font-medium leading-[1.05] ltr:tracking-[-0.045em]">
            {mentor.nameLines.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </h2>

          <p className="mt-6 max-w-[46em] text-[clamp(16px,1.25vw,19px)] leading-[1.7] text-white/70">
            {mentor.body}
          </p>

          <dl className="mt-9 grid gap-7 xs:grid-cols-2">
            {mentor.numbers.map((number) => (
              <Number
                key={number.id}
                value={number.value}
                suffix={number.suffix}
                label={number.label}
              />
            ))}
          </dl>
        </div>
      </div>

      <LogoStrip logos={logos} label={mentor.logosLabel} />
    </section>
  );
}

/**
 * One figure, counting up the first time it is seen and then standing still.
 *
 * The real number is in the markup from the start and the count is drawn over
 * it, so what a screen reader is given is "150+" once, not every value on the
 * way there — a counting number read aloud is a stream of numbers that means
 * nothing.
 */
function Number({ value, suffix, label }: { value: number; suffix: string; label: string }) {
  const { locale } = useI18n();
  const { ref, seen } = useSeen<HTMLDivElement>();
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0));

  useEffect(() => {
    if (!seen || prefersReducedMotion()) return;

    const started = performance.now();
    const RUN_MS = 1100;
    let frame = requestAnimationFrame(function step(now: number) {
      const through = Math.min(1, (now - started) / RUN_MS);
      // Eased out, so it arrives rather than stopping dead.
      const eased = 1 - (1 - through) ** 3;
      setShown(Math.round(value * eased));
      if (through < 1) frame = requestAnimationFrame(step);
    });

    return () => cancelAnimationFrame(frame);
  }, [seen, value]);

  return (
    <div ref={ref}>
      <dt className="sr-only">{label}</dt>
      <dd className="m-0">
        <b className="block text-[clamp(38px,4.4vw,64px)] font-medium leading-none tabular-nums">
          <span aria-hidden="true">
            {formatNumber(shown, locale)}
            {suffix}
          </span>
          <span className="sr-only">
            {formatNumber(value, locale)}
            {suffix}
          </span>
        </b>
        <span aria-hidden="true" className="mt-2.5 block text-[15px] text-white/60">
          {label}
        </span>
      </dd>
    </div>
  );
}

/**
 * The client marks, moving along slowly.
 *
 * The list is drawn twice, and the second copy is `aria-hidden`: the movement
 * is a translation of the whole strip by exactly half its width, so the
 * moment the first copy has left, the second is where it started and the loop
 * is seamless. A screen reader hears eight names once.
 *
 * It is a CSS animation rather than a scroll effect because it is not about
 * scrolling: it moves at its own pace whether the page does or not, and under
 * reduced motion it stops entirely and becomes a still row.
 */
function LogoStrip({ logos, label }: { logos: ClientLogo[]; label: string }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="overflow-clip border-t border-white/10 py-9"
      // Always left to right: a row of marks has no reading order, and
      // flipping it in Arabic would only mean maintaining two directions of
      // the same animation.
      dir="ltr"
    >
      <ul className="flex w-max list-none items-center gap-[clamp(40px,6vw,96px)] p-0 motion-safe:animate-[home-logos_38s_linear_infinite]">
        {logos.map((logo) => (
          <Mark key={logo.id} logo={logo} />
        ))}
        {logos.map((logo) => (
          <Mark key={`${logo.id}-again`} logo={logo} hidden />
        ))}
      </ul>
    </div>
  );
}

function Mark({ logo, hidden = false }: { logo: ClientLogo; hidden?: boolean }) {
  return (
    <li {...(hidden ? { "aria-hidden": true } : {})} className="flex-none">
      <img
        src={logo.src}
        alt={hidden ? "" : logo.alt}
        width={logo.width}
        height={logo.height}
        loading="lazy"
        // Sized by height so marks of very different proportions sit on one
        // line, and dimmed so no one client shouts over the others.
        className="h-[clamp(26px,2.4vw,40px)] w-auto opacity-60 invert"
      />
    </li>
  );
}
