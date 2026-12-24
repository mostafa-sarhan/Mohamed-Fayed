import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { ConfirmEmailBar } from "../auth/ConfirmEmailBar";
import { isLearner } from "../../features/auth/destinations";
import { useAuth } from "../../features/auth/useAuth";
import { OfferProvider } from "../../features/offer/OfferProvider";
import { useI18n } from "../../i18n/useI18n";
import { prefersReducedMotion } from "../../lib/motion";
import { pagePath } from "../../routes/paths";
import { Footer } from "./Footer";
import { Navbar } from "./Navbar";
import { WhatsAppButton } from "./WhatsAppButton";

/** Navbar, page, footer — the frame every public page sits in. */
export function SiteLayout() {
  const { pathname, hash } = useLocation();
  const { user } = useAuth();
  const { lang } = useI18n();

  /* Room for the buy bar, on the pages that have one: see `Navbar`. */
  const hasBar = !isLearner(user) && pathname !== pagePath(lang, "join");

  // React Router does not scroll to #hash targets on its own.
  useEffect(() => {
    const behavior = prefersReducedMotion() ? "auto" : "smooth";

    if (!hash) {
      window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }

    const target = document.getElementById(hash.slice(1));
    target?.scrollIntoView({ behavior, block: "start" });
  }, [pathname, hash]);

  return (
    // The phone's buy bar is fixed to the bottom of the screen, so the page
    // keeps its height out from under it. Nothing to reserve on a desktop,
    // where the offer rides above the bar instead — and nothing for a student
    // who has the course, for whom the bar is not drawn at all. Reserving
    // space for a bar that is not there would leave 86px of nothing under
    // every footer.
    /*
     * One fetch for the price, around the whole frame.
     *
     * The navbar, the launch strip and the home page's price section each
     * name a figure, and they have to name the same one. Put here rather
     * than in the page, because the bar and the strip are outside it.
     */
    <OfferProvider>
      <div className={`flex min-h-dvh flex-col nav:pb-0 ${hasBar ? "pb-[86px]" : ""}`}>
        <Navbar />
        {/* Directly under the bar, full width, and nothing at all unless the
            signed-in account still has an address to confirm. */}
        <ConfirmEmailBar />
        <main className="flex-1">
          <Outlet />
        </main>
        <Footer />
        <WhatsAppButton aboveBar={hasBar} />
      </div>
    </OfferProvider>
  );
}
