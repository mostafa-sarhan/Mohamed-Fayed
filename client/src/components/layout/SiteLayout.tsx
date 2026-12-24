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

  // The phone's buy bar, fixed to the bottom of the screen: see `Navbar`.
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
    // One fetch of the price for everything that names it: bar, strip and page.
    <OfferProvider>
      <div className="flex min-h-dvh flex-col">
        <Navbar />
        <ConfirmEmailBar />
        <main className="flex-1">
          <Outlet />
        </main>
        <Footer aboveBar={hasBar} />
        <WhatsAppButton aboveBar={hasBar} />
      </div>
    </OfferProvider>
  );
}
