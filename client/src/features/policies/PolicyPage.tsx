import { useMemo } from "react";
import { useI18n } from "../../i18n/useI18n";
import { useMetaDescription } from "../../lib/use-meta-description";
import { usePageTitle } from "../../lib/use-page-title";
import { ContactBlock } from "./ContactBlock";
import { PolicyTabs } from "./PolicyTabs";
import { updatedOn } from "./policy-date";
import type { PolicyDoc } from "./policy.types";
import { useReading } from "./use-reading";
import "./policies.css";

/**
 * One component, three documents.
 *
 * Everything the three policies have in common is here — the green opening
 * with its tabs, the answers with the index that follows the reading, the
 * contact block — and everything they do not is in the `doc` each page hands
 * it. Three copies of this file would be three places to fix a heading level
 * or a sticky offset, and the one that was missed would be the one nobody
 * reads until they need it.
 *
 * Nothing on the page waits for a request. The words are in the bundle, so
 * the policy is readable on the first paint; only the contact block asks the
 * server anything, and it draws nothing until it has an answer.
 */
export function PolicyPage({ doc }: { doc: PolicyDoc }) {
  const { t, lang } = useI18n();

  usePageTitle(doc.title);
  useMetaDescription(doc.description, doc.title);

  const ids = useMemo(() => doc.answers.map((answer) => answer.id), [doc.answers]);
  const reading = useReading(ids);

  return (
    <div className="pl">
      <div className="pl-head pl-wide">
        <PolicyTabs current={doc.page} />

        <div className="pl-hero">
          <div>
            <h1>{doc.heading}</h1>
            <p className="pl-sub">{doc.subtitle}</p>
            <p className="pl-date">{t.policies.updated(updatedOn(lang))}</p>
          </div>
          {/* The one thing that explains this page. */}
          {doc.aside}
        </div>
      </div>

      <div className="pl-body pl-wide">
        {/*
         * The index, on a computer only.
         *
         * Hidden below 900px rather than stacked above the answers: on a
         * phone it would be a screenful of links in front of the text they
         * link to, and the text is what somebody came for. The answers are
         * in the same order with or without it, so nothing is lost.
         */}
        <nav className="pl-index" aria-label={doc.title}>
          {doc.answers.map((answer) => (
            <a
              key={answer.id}
              href={`#${answer.id}`}
              data-reading={answer.id === reading}
              aria-current={answer.id === reading ? "true" : undefined}
            >
              {answer.question}
            </a>
          ))}
        </nav>

        <div className="pl-answers">
          {doc.answers.map((answer) => (
            <section key={answer.id} id={answer.id} aria-labelledby={`${answer.id}-h`}>
              <h2 id={`${answer.id}-h`}>{answer.question}</h2>
              <p>{answer.answer}</p>
            </section>
          ))}
        </div>
      </div>

      <ContactBlock />
    </div>
  );
}
