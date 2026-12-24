import { useI18n } from "../../i18n/useI18n";

/**
 * The privacy policy in two lists: what we know, and what we do not.
 *
 * The second column is struck through, which is the whole point of it —
 * a list of things that are not collected reads as a list of things that are
 * unless it is marked as the opposite. The line through them is drawn, not
 * written, so the words are still the plain words to a screen reader; the
 * headings above each column are what carries the meaning there, and they
 * are real headings rather than styled text for the same reason.
 */
export function WhatWeKnow() {
  const { t } = useI18n();
  const { know } = t.policies.privacy;

  return (
    <div className="pl-know">
      <div>
        <h2>{know.yes}</h2>
        <ul>
          {know.yesItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <div>
        <h2>{know.no}</h2>
        <ul>
          {know.noItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
