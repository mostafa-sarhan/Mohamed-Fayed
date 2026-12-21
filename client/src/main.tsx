import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { AuthProvider } from "./features/auth/AuthProvider";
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

createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>,
);
