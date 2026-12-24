import { useI18n } from "../../i18n/useI18n";
import { useLinks } from "../../routes/use-links";

/** What making an account agrees to, beside every button that makes one. */
export function TermsLine({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  const { to } = useLinks();
  const words = t.auth.signUp;

  return (
    <p className={className}>
      {words.termsLead} <LegalLink to={to("terms")}>{words.terms}</LegalLink> {words.termsAnd}{" "}
      <LegalLink to={to("privacy")}>{words.privacy}</LegalLink>
      {words.termsTail}
    </p>
  );
}

/**
 * **A new tab, deliberately.** This line sits under a half-filled form, and
 * somebody who presses it is not leaving — they are checking one thing and
 * coming back. Navigating in place would unmount the form and lose the
 * address and password already typed, and the back button would bring them
 * to an empty one. A plain `<a target="_blank">` rather than a router link
 * for the same reason: a new tab is a new document, and the router has no
 * part in it.
 */
function LegalLink({ to, children }: { to: string; children: string }) {
  return (
    <a
      href={to}
      target="_blank"
      rel="noreferrer noopener"
      className="font-medium text-ink underline underline-offset-2"
    >
      {children}
    </a>
  );
}
