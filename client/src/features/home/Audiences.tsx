import { useRef, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";
import type { HomeContent } from "./content.types";
import { clamp, progressThrough, useScroll } from "./use-scroll";

/**
 * Who the course is for: two short paragraphs, set large, whose words come up
 * out of grey one at a time as the section is scrolled through.
 *
 * The effect is per word and the words are real text. Each is a `<span>` with
 * an opacity, so what is read aloud, searched for and selected is an ordinary
 * paragraph — the lightening is a property of how it is drawn, not of what it
 * is.
 *
 * Under reduced motion every word is simply at full strength from the start,
 * which is the end state and the readable one.
 */
export function Audiences({ content }: { content: HomeContent }) {
  return (
    <section className="mx-auto max-w-[1440px] px-4 py-[clamp(80px,13vw,200px)] nav:px-20">
      <h2 className="sr-only">{content.audiences.heading}</h2>

      {content.audiences.items.map((item) => (
        <Row key={item.id} heading={item.heading} body={item.body} />
      ))}
    </section>
  );
}

function Row({ heading, body }: { heading: string; body: string }) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [through, setThrough] = useState(() => (prefersReducedMotion() ? 1 : 0));

  const words = body.split(" ");

  useScroll(() => {
    const element = paragraph.current;
    if (!element) return;

    const box = element.getBoundingClientRect();
    /*
     * Measured against a band across the middle of the screen rather than the
     * whole of it, so the words finish lighting while the paragraph is still
     * being read rather than as it leaves.
     */
    const seen = progressThrough(box, window.innerHeight * 0.82);
    const next = clamp((seen - 0.1) / 0.5);
    setThrough((was) => (Math.abs(was - next) < 0.004 ? was : next));
  });

  return (
    <div className="grid gap-x-12 gap-y-3.5 border-t border-line py-[clamp(30px,5vw,72px)] first:border-t-0 nav:grid-cols-[4fr_7fr]">
      <h3 className="text-[clamp(30px,3.6vw,54px)] font-medium leading-[1.2] ltr:tracking-[-0.03em]">
        {heading}
      </h3>

      <p
        ref={paragraph}
        className="text-[clamp(23px,2.95vw,46px)] leading-[1.5] rtl:leading-[1.62] ltr:tracking-[-0.02em]"
      >
        {words.map((word, index) => {
          // Each word lights over a short slice of the pass, in order.
          const lit = clamp((through * (words.length + 8) - index) / 2.5);
          return (
            <span
              key={`${word}-${String(index)}`}
              className="transition-opacity duration-[350ms] motion-reduce:transition-none"
              style={{ opacity: 0.14 + 0.86 * lit }}
            >
              {word}
              {index < words.length - 1 ? " " : ""}
            </span>
          );
        })}
      </p>
    </div>
  );
}
