import { useRef } from "react";
import type { HomeContent } from "./content.types";
import { RisingLines } from "./parts";
import { clamp, useFrame, useSeen } from "./use-scroll";

/** Who the course is for. The words come up one by one as they are read. */
export function Audiences({ content }: { content: HomeContent }) {
  const { ref: heading, seen } = useSeen<HTMLHeadingElement>();

  return (
    <section className="hm-audiences hm-wide">
      {/*
       * Shown, not `sr-only`.
       *
       * Every other section on this page names itself out loud, and this one
       * did not: a reader scrolling past met two unlabelled statements about
       * people and had to work out from them what question was being
       * answered. It was in the markup the whole time, for screen readers
       * only — so the page already agreed the heading was needed and only
       * sighted readers went without it.
       *
       * It rises in like the price and the curriculum headings, and sits in
       * the space the first row's top padding was already leaving: no box,
       * no icon, and no gap that was not there before.
       */}
      <h2 ref={heading} className={`hm-rise ${seen ? "is-in" : ""}`}>
        <RisingLines lines={[content.audiences.heading]} />
      </h2>
      {content.audiences.items.map((item) => (
        <div key={item.id}>
          <h3>{item.heading}</h3>
          <Words text={item.body} />
        </div>
      ))}
    </section>
  );
}

function Words({ text }: { text: string }) {
  const paragraph = useRef<HTMLParagraphElement>(null);

  useFrame(paragraph, (height) => {
    const element = paragraph.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const read = clamp((height * 0.86 - box.top) / (height * 0.42 + box.height * 0.75));
    const words = element.children;
    for (let i = 0; i < words.length; i += 1) {
      words[i]?.classList.toggle("is-read", i < read * words.length);
    }
  });

  return (
    <p ref={paragraph}>
      {text.split(/\s+/u).map((word, index) => (
        // The space is inside, so a screen reader hears a sentence.
        <span key={`${String(index)}-${word}`}>{word} </span>
      ))}
    </p>
  );
}
