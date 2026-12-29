import { useId, useState } from "react";
import { SOCIAL_ICONS } from "../../components/layout/social-icons";
import type { HomeContent } from "./content.types";

/** The questions. Any number can be open, so two answers can be compared. */
export function Faq({
  content,
  contactHref,
}: {
  content: HomeContent;
  contactHref: string | null;
}) {
  const { faq } = content;
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const id = useId();

  const toggle = (question: string): void => {
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(question)) next.add(question);
      return next;
    });
  };

  return (
    <section id="faq" className="hm-faq hm-wide">
      <div className="hm-split">
        <div>
          <h2>{faq.heading}</h2>
          {contactHref === null ? null : (
            <a href={contactHref} target="_blank" rel="noopener noreferrer">
              {SOCIAL_ICONS.whatsapp}
              {faq.contact}
            </a>
          )}
        </div>

        <ul>
          {faq.items.map((item) => {
            const isOpen = open.has(item.id);
            return (
              <li key={item.id} className={isOpen ? "is-on" : ""}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`${id}-${item.id}`}
                    onClick={() => toggle(item.id)}
                  >
                    {item.question}
                    <i aria-hidden="true" />
                  </button>
                </h3>
                <div id={`${id}-${item.id}`} className="hm-answer">
                  <p>{item.answer}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
