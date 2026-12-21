import { Link } from "react-router-dom";

/** "← Back to sign in", the quiet way off these pages. */
export function BackToSignIn({ label = "← Back to sign in" }: { label?: string }) {
  return (
    <p className="mt-7 text-center text-[14px] text-muted">
      <Link
        to="/login"
        className="font-medium text-muted transition-colors duration-200 hover:text-ink"
      >
        {label}
      </Link>
    </p>
  );
}
