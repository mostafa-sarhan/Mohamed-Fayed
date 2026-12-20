import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { prefersReducedMotion } from "../../lib/theme";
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
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
