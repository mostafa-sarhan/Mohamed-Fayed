import { useEffect } from "react";

/**
 * Stops this page's address leaving in a `Referer` header.
 *
 * Belt to `useLinkToken`'s braces. The token is out of the address within a
 * tick of the page loading, but a request that starts inside that tick — a
 * font, an image, anything — would carry the original URL, token and all, to
 * wherever it was going. `no-referrer` sends nothing at all, which on a page
 * whose only job is to spend a one-time token costs nothing.
 *
 * Added imprecisely late, which is the honest limitation: the document request
 * that got here has already been made. It covers what this page goes on to do,
 * not how it was reached.
 */
export function useNoReferrer(): void {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.appendChild(meta);

    return () => {
      meta.remove();
    };
  }, []);
}
