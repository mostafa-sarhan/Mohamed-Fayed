import { isLearner } from "../auth/destinations";
import { useAuth } from "../auth/useAuth";
import { Navbar } from "../../components/layout/Navbar";
import { OfferProvider } from "../offer/OfferProvider";
import { NotFound } from "./NotFound";

/**
 * The not-found page, with the bar above it and nothing below it.
 *
 * `SiteLayout` would be the obvious thing to reuse and is the wrong one: it
 * ends in the marketing footer, and the design ends this page at the two
 * buttons. That is deliberate rather than an omission — the page is a full
 * screen high by design (`100svh` less the chrome), and a footer under it
 * would push the buttons off the bottom on a phone and leave somebody
 * scrolling past a sitemap to find the way out.
 *
 * The bar is the site's own, unchanged. The bottom padding mirrors
 * `SiteLayout`: on a phone the navbar fixes the buy bar to the bottom of the
 * screen for anybody who has not bought the course, and without this the
 * second button sits underneath it.
 */
export function NotFoundLayout() {
  const { user } = useAuth();

  return (
    <OfferProvider>
      <div className={`flex min-h-dvh flex-col nav:pb-0 ${isLearner(user) ? "" : "pb-[86px]"}`}>
        <Navbar />
        <main className="flex-1">
          <NotFound />
        </main>
      </div>
    </OfferProvider>
  );
}
