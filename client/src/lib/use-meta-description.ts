import { useEffect } from "react";

/**
 * The description a search result and a shared link show, while a page is
 * mounted.
 *
 * Added at runtime and taken away again on the way out, for the same reason
 * `usePageTitle` is: a single-page app has one static `<head>`, and a
 * description left behind by the last page is worse than none — it describes
 * the wrong thing, confidently.
 *
 * Three tags rather than one. `description` is what a search engine reads;
 * `og:description` and `og:title` are what a messaging app shows when
 * somebody pastes the link, which for a policy is how most people arrive at
 * it — a reply from support with a link in it. The title tag is left to
 * `usePageTitle`; `og:title` mirrors it here so the two cannot drift.
 */
export function useMetaDescription(description: string, title?: string): void {
  useEffect(() => {
    const tags = [
      meta({ name: "description" }, description),
      meta({ property: "og:description" }, description),
      ...(title === undefined ? [] : [meta({ property: "og:title" }, title)]),
    ];

    return () => {
      tags.forEach((tag) => tag.remove());
    };
  }, [description, title]);
}

function meta(attributes: Record<string, string>, content: string): HTMLMetaElement {
  const tag = document.createElement("meta");
  for (const [name, value] of Object.entries(attributes)) tag.setAttribute(name, value);
  tag.content = content;
  document.head.appendChild(tag);
  return tag;
}
