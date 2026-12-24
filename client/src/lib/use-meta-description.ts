import { useEffect } from "react";

/**
 * The description a search result and a shared link show, while a page is
 * mounted.
 *
 * Changed on the way in and put back on the way out, for the same reason
 * `usePageTitle` is: a single-page app has one static `<head>`, and a
 * description left behind by the last page is worse than none — it describes
 * the wrong thing, confidently.
 *
 * **Changed, not added.** `index.html` now ships `description`, `og:title`
 * and `og:description` of its own, written in at build time for the apps
 * that draw link previews and never run JavaScript. A hook that appended its
 * own copy would leave two of each tag in the head, and which one a reader
 * picked would be anyone's guess. So each tag here is found, written over,
 * and given its first value back when the page closes. A tag that is genuinely
 * missing — the dev server leaves some out — is created, and then removed
 * again rather than left behind holding a stale value.
 *
 * Three tags rather than one. `description` is what a search engine reads;
 * `og:description` and `og:title` are what a messaging app shows when
 * somebody pastes the link, which for a policy is how most people arrive at
 * it — a reply from support with a link in it. The title tag is left to
 * `usePageTitle`; `og:title` mirrors it here so the two cannot drift.
 */
export function useMetaDescription(description: string, title?: string): void {
  useEffect(() => {
    const restorers = [
      set({ name: "description" }, description),
      set({ property: "og:description" }, description),
      ...(title === undefined ? [] : [set({ property: "og:title" }, title)]),
    ];

    return () => {
      restorers.forEach((restore) => {
        restore();
      });
    };
  }, [description, title]);
}

/**
 * Writes `content` into the one tag matching `attributes`, and hands back the
 * undo.
 *
 * The selector is built from the same attributes the tag would be created
 * with, so the tag this finds is exactly the tag it would otherwise have
 * added — which is what keeps the count at one either way.
 */
function set(attributes: Record<string, string>, content: string): () => void {
  const selector = Object.entries(attributes)
    .map(([name, value]) => `[${name}="${value}"]`)
    .join("");

  const existing = document.head.querySelector<HTMLMetaElement>(`meta${selector}`);

  if (existing) {
    const previous = existing.content;
    existing.content = content;
    return () => {
      existing.content = previous;
    };
  }

  const tag = document.createElement("meta");
  for (const [name, value] of Object.entries(attributes)) tag.setAttribute(name, value);
  tag.content = content;
  document.head.appendChild(tag);
  return () => {
    tag.remove();
  };
}
