import { useRef } from "react";
import type { HomeContent } from "./content.types";
import { clamp, useFrame } from "./use-scroll";

/** Who the course is for. The words come up one by one as they are read. */
export function Audiences({ content }: { content: HomeContent }) {
  return (
    <section className="hm-audiences hm-wide">
      <h2 className="sr-only">{content.audiences.heading}</h2>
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
