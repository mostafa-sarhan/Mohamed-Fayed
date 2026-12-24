import { useId, useState } from "react";
import type { HomeContent } from "./content.types";

/**
 * The questions, as an accordion.
 *
 * Several may be open at once, unlike the curriculum: somebody comparing two
 * answers should not have the first close when they open the second, and
 * these answers are short enough that the page stays navigable with all six
 * open.
 *
 * Each question is a `<button>` inside an `<h3>`, so the six of them are
 * headings in the page's outline — which is how somebody using a screen
 * reader finds the one they want without reading all six.
 */
export function Faq({
  content,
  contactHref,
}: {
  content: HomeContent;
  /** Null when there is no WhatsApp number yet; the link is then not drawn. */
  contactHref: string | null;
}) {
  const { faq } = content;
  const panelId = useId();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());

  const toggle = (id: string): void => {
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  return (
    <section
      id="faq"
      className="mx-auto max-w-[1440px] scroll-mt-24 px-4 pb-[clamp(64px,9vw,140px)] nav:px-20"
    >
      <div className="grid gap-x-12 gap-y-7 nav:grid-cols-[1fr_1.4fr] nav:items-start">
        <div>
          <h2 className="text-balance text-[clamp(32px,4.6vw,68px)] font-medium leading-[1.25] ltr:leading-[1.04] ltr:tracking-[-0.04em]">
            {faq.heading}
          </h2>
          {contactHref === null ? null : (
            <a
              href={contactHref}
              className="mt-5 inline-block text-[16px] font-medium underline underline-offset-4 hover:text-ink"
            >
              {faq.contact}
            </a>
          )}
        </div>

        <ul className="list-none p-0">
          {faq.items.map((item) => {
            const isOpen = open.has(item.id);
            return (
              <li key={item.id} className="border-t border-line last:border-b">
                <h3 className="m-0">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`${panelId}-${item.id}`}
                    onClick={() => toggle(item.id)}
                    className="flex w-full cursor-pointer items-center gap-4 border-0 bg-transparent py-5 text-start text-[clamp(16px,1.35vw,20px)] font-medium text-ink"
                  >
                    <span className="flex-1">{item.question}</span>
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 20 20"
                      aria-hidden="true"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      className={`flex-none text-muted transition-transform duration-300 motion-reduce:transition-none ${
                        isOpen ? "rotate-45" : ""
                      }`}
                    >
                      <path d="M10 4v12M4 10h12" />
                    </svg>
                  </button>
                </h3>

                <div
                  id={`${panelId}-${item.id}`}
                  className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${
                    isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                  }`}
                >
                  <div className="overflow-clip">
                    <p className="pb-5 pe-8 text-[clamp(15px,1.15vw,17px)] leading-[1.65] text-muted">
                      {item.answer}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
