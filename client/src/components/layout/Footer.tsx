import { Link } from "react-router-dom";
import { LEGAL_LINKS } from "../../config/site";
import { useSocialLinks } from "../../features/home/use-site-settings";
import { useAuth } from "../../features/auth/useAuth";
import { useI18n } from "../../i18n/useI18n";
import type { Dictionary } from "../../i18n/types";
import { prefersReducedMotion } from "../../lib/motion";
import { useLinks } from "../../routes/use-links";
import { UpArrowIcon } from "./nav-icons";
import { SOCIAL_ICONS } from "./social-icons";
import { SiteThemeToggle } from "./SiteThemeToggle";

/** The underline that draws itself in on hover, from both edges in turn. */
const DRAW_LINK =
  "block w-fit py-[7px] text-base font-medium bg-[linear-gradient(currentColor,currentColor)] bg-[length:0_1px] bg-no-repeat bg-[position:0_calc(100%-6px)] rtl:bg-[position:100%_calc(100%-6px)] [transition:background-size_.35s_var(--ease-out)] hover:bg-[length:100%_1px]";

const CHIP = "grid h-[46px] w-[46px] place-items-center rounded-full bg-chip text-ink [transition:translate_.3s_var(--ease-out),background-color_.2s,color_.2s] hover:-translate-y-1 hover:bg-ink hover:text-surface";

function scrollToTop(): void {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

type Column = { title: string; links: { key: string; label: string; to: string }[] };

export function Footer() {
  const { t } = useI18n();
  const { to, section } = useLinks();
  const { status } = useAuth();
  const signedIn = status === "authenticated";
  // A year is not a quantity: it takes no thousands separator, in either
  // language. Both designs print 2026, not 2,026.
  const year = String(new Date().getFullYear());
  const f = t.nav.footer;

  /**
   * The three columns, with anything that has nowhere to go left out.
   *
   * The legal pages do not exist yet, so that column currently has no links
   * and is not drawn at all — a heading over nothing is worse than one less
   * column, and a link that goes nowhere is worse than both. The list is kept
   * in config/site.ts: give one of them a path and it appears here, in both
   * languages, with no change to this file.
   */
  const legal = LEGAL_LINKS.filter(
    (link): link is { key: typeof link.key; href: string } => link.href !== null,
  ).map((link) => ({ key: link.key, label: f.legal[link.key], to: link.href }));

  const columns: Column[] = [
    {
      title: f.columns.course,
      links: [
        { key: "curriculum", label: f.course.curriculum, to: section("course") },
        { key: "gallery", label: f.course.gallery, to: section("work") },
        { key: "instructor", label: f.course.instructor, to: section("mentor") },
        { key: "pricing", label: f.course.pricing, to: section("price") },
      ],
    },
    {
      title: f.columns.help,
      links: [
        { key: "faq", label: f.help.faq, to: section("faq") },
        { key: "contact", label: f.help.contact, to: section("faq") },
        /*
         * "Sign in", or "My account" for somebody who already is.
         *
         * The design points this at the pricing section, which is a slip in a
         * static mock-up: here it is the sign-in page, in this language. And
         * offering to sign in to a reader who is signed in is the same kind of
         * slip one step further on — the link worked, it just took them to a
         * page that redirected them straight back out.
         *
         * While the session is still being read the sign-in wording stays:
         * it is what the great majority of readers want, and a label that
         * changes under them after the page has settled is worse than one
         * that was right all along.
         */
        signedIn
          ? { key: "account", label: t.nav.account.label, to: to("account") }
          : { key: "signIn", label: f.help.signIn, to: to("login") },
      ],
    },
    ...(legal.length > 0 ? [{ title: f.columns.legal, links: legal }] : []),
  ];

  return (
    <footer className="border-t border-rule-strong bg-surface pb-[110px] pt-12 [transition:background-color_.4s,border-color_.35s] nav:pb-[26px] nav:pt-[76px]">
      <div className="mx-auto max-w-[1440px] px-[clamp(16px,5.55vw,96px)]">
        <div className="grid gap-[26px] nav:grid-cols-2 nav:gap-6">
          <div>
            <Link to={to("home")} className="text-2xl font-semibold tracking-[-0.02em] rtl:tracking-normal">
              {t.common.brand}
            </Link>
            <p className="mt-2.5 max-w-[38ch] text-base leading-[1.5] text-muted">{f.description}</p>
            <Socials dict={t} />
          </div>

          <div className="grid grid-cols-2 gap-6 border-t border-line pt-6 nav:grid-cols-3 nav:border-0 nav:pt-0">
            {columns.map((column) => (
              <nav key={column.title} aria-label={column.title}>
                <small className="mb-2 block text-sm text-muted">{column.title}</small>
                {column.links.map((link) => (
                  <Link key={link.key} to={link.to} className={DRAW_LINK}>
                    {link.label}
                  </Link>
                ))}
              </nav>
            ))}
          </div>
        </div>

        <div className="mt-[26px] flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5 text-sm text-muted nav:mt-[60px]">
          <span>{f.copyright(year, t.common.brand)}</span>
          <div className="flex items-center gap-2 text-ink">
            <SiteThemeToggle className="h-11 w-11 rounded-full bg-chip" />
            <button
              type="button"
              onClick={scrollToTop}
              className="inline-flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border-0 bg-chip px-[18px] text-sm font-semibold text-ink"
            >
              {t.common.backToTop}
              <UpArrowIcon size={14} />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}

/**
 * The social row — or nothing, while none of the accounts has a real address.
 *
 * Four grey circles that go nowhere would look like the real thing until
 * somebody pressed one, so an icon appears only once its link exists. The
 * addresses come from the owner's settings; config/site.ts holds the order
 * the row is drawn in, which the design chose and a new account should not
 * shuffle.
 */
function Socials({ dict }: { dict: Dictionary }) {
  const live = useSocialLinks();

  if (live.length === 0) return null;

  return (
    <div className="mt-[26px] flex gap-2">
      {live.map((social) => (
        <a
          key={social.name}
          href={social.href}
          aria-label={dict.nav.footer.socials[social.name]}
          target="_blank"
          rel="noreferrer noopener"
          className={CHIP}
        >
          {SOCIAL_ICONS[social.name]}
        </a>
      ))}
    </div>
  );
}
