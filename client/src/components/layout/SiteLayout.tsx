import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { ConfirmEmailBar } from "../auth/ConfirmEmailBar";
import { prefersReducedMotion } from "../../lib/motion";
import { Footer } from "./Footer";
import { Navbar } from "./Navbar";

/** Navbar, page, footer — the frame every public page sits in. */
export function SiteLayout() {
  const { pathname, hash } = useLocation();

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
    // where the offer rides above the bar instead.
    <div className="flex min-h-dvh flex-col pb-[86px] nav:pb-0">
      <Navbar />
      {/* Directly under the bar, full width, and nothing at all unless the
          signed-in account still has an address to confirm. */}
      <ConfirmEmailBar />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
