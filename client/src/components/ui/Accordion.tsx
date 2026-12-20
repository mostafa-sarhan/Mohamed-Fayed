import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type AccordionItem = {
  id: string;
  title: string;
  body: ReactNode;
};

type Props = {
  items: AccordionItem[];
  /** One row open at a time, or several. */
  multiple?: boolean;
  className?: string;
};

/**
 * Numbered disclosure rows. Each head is a button, so Enter and Space work for
 * free; arrow keys, Home and End move between heads.
 */
export function Accordion({ items, multiple = false, className }: Props) {
  const baseId = useId();
  const [open, setOpen] = useState<string[]>([]);
  const headRefs = useRef(new Map<string, HTMLButtonElement>());

  const toggle = (id: string): void => {
    setOpen((current) => {
      if (current.includes(id)) return current.filter((openId) => openId !== id);
      return multiple ? [...current, id] : [id];
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    const moves: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: items.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    const target = items[(next + items.length) % items.length];
    if (!target) return;
    event.preventDefault();
    headRefs.current.get(target.id)?.focus();
  };

  return (
    <div className={["fy-acc", className].filter(Boolean).join(" ")}>
      {items.map((item, index) => {
        const isOpen = open.includes(item.id);
        const headId = `${baseId}-head-${item.id}`;
        const panelId = `${baseId}-panel-${item.id}`;

        return (
          <div key={item.id} className={`fy-acc__row${isOpen ? " is-open" : ""}`}>
            <button
              type="button"
              id={headId}
              className="fy-acc__head"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => toggle(item.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              ref={(node) => {
                if (node) headRefs.current.set(item.id, node);
                else headRefs.current.delete(item.id);
              }}
            >
              <span className="fy-acc__n">{String(index + 1).padStart(2, "0")}</span>
              <span className="fy-acc__t">{item.title}</span>
              <span className="fy-acc__pm" aria-hidden="true" />
            </button>

            <div className="fy-acc__body" role="region" id={panelId} aria-labelledby={headId}>
              <div>
                <div className="fy-acc__in" {...(isOpen ? {} : { inert: "" })}>
                  {item.body}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
