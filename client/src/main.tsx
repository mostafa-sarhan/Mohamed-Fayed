import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { watchForGoogleIntent } from "./features/auth/google-intent";
import { ThemeProvider } from "./features/theme/ThemeProvider";
import { router } from "./router";
import "./styles/tokens.css";
import "./styles/globals.css";

const container = document.getElementById("root");
if (!container) throw new Error("No #root element in index.html");

// Watches for someone heading towards a sign-in page, so Google's script
// is already on its way when they get there. Does nothing until then.
watchForGoogleIntent();

// The theme is the whole document's and belongs out here. Who is signed in is
// not: there are two kinds of session on this site and neither provider has
// any business running on the other's pages, so both sit inside the router,
// over their own branch of it.
createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>
  </StrictMode>,
);
