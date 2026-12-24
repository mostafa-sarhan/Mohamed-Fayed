import { Link } from "react-router-dom";
import { LEGAL_LINKS } from "../../config/site";
import { useContactDetails, useSocialLinks } from "../../features/home/use-site-settings";
import { useAuth } from "../../features/auth/useAuth";
import { useI18n } from "../../i18n/useI18n";
import type { Dictionary } from "../../i18n/types";
import { prefersReducedMotion } from "../../lib/motion";
import type { PageKey } from "../../routes/paths";
import { useLinks } from "../../routes/use-links";
import { UpArrowIcon } from "./nav-icons";
import { SOCIAL_ICONS } from "./social-icons";
import { SiteThemeToggle } from "./SiteThemeToggle";

/** The underline that draws itself in on hover, from both edges in turn. */
const DRAW_LINK =
  "block w-fit py-[7px] font-medium bg-[linear-gradient(currentColor,currentColor)] bg-[length:0_1px] bg-no-repeat bg-[position:0_calc(100%-6px)] rtl:bg-[position:100%_calc(100%-6px)] [transition:background-size_.35s_var(--ease-out)] hover:bg-[length:100%_1px]";

const CHIP = "grid h-[46px] w-[46px] place-items-center rounded-full bg-chip text-ink [transition:translate_.3s_var(--ease-out),background-color_.2s,color_.2s] hover:-translate-y-1 hover:bg-ink hover:text-surface";

function scrollToTop(): void {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

type Column = {
  title: string;
  links: { key: string; label: string; to: string }[];
  /** On a phone: one line across both columns, in place of a third column. */
  inLine?: boolean;
};

/** `aboveBar`: the phone's buy bar is over the bottom of the screen. */
export function Footer({ aboveBar }: { aboveBar: boolean }) {
  const { t } = useI18n();
  const { to, section } = useLinks();
  const { status } = useAuth();
  const signedIn = status === "authenticated";
  // A year is not a quantity: it takes no thousands separator, in either
  // language. Both designs print 2026, not 2,026.
  const year = String(new Date().getFullYear());
  const f = t.nav.footer;
  // The same source the policy pages' contact block reads, so the two can
  // never come to different conclusions about the same address.
  const { address } = useContactDetails();

  // Only the policies that exist: no heading over nothing, no dead link.
  const legal = LEGAL_LINKS.filter(
    (link): link is { key: typeof link.key; page: PageKey } => link.page !== null,
  ).map((link) => ({ key: link.key, label: f.legal[link.key], to: to(link.page) }));

  const columns: Column[] = [
    {
      title: f.columns.course,
      links: [
        { key: "curriculum", label: f.course.curriculum, to: to("content") },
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
        // Nothing in its place once signed in: the account menu is in the bar.
        ...(signedIn ? [] : [{ key: "signIn" as const, label: f.help.signIn, to: to("login") }]),
      ],
    },
    ...(legal.length > 0 ? [{ title: f.columns.legal, links: legal, inLine: true }] : []),
  ];

  return (
    <footer
      className={`border-t border-rule-strong bg-surface pt-10 [transition:background-color_.4s,border-color_.35s] nav:pb-[26px] nav:pt-[76px] ${
        aboveBar ? "pb-[104px]" : "pb-6"
      }`}
    >
      <div className="px-[clamp(16px,5.55vw,96px)]">
        <div className="grid gap-[26px] nav:grid-cols-2 nav:gap-6">
          <div>
            <Link to={to("home")} className="text-2xl font-semibold tracking-[-0.02em] rtl:tracking-normal">
              {t.common.brand}
            </Link>
            <p className="mt-2.5 max-w-[38ch] text-base leading-[1.5] text-muted">{f.description}</p>
            {/* `bdi`: it may read left to right inside an Arabic line. */}
            {address !== null && (
              <address className="mt-2.5 max-w-[38ch] text-base not-italic leading-[1.5] text-muted">
                <bdi>{address}</bdi>
              </address>
            )}
            <Socials dict={t} />
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-6 nav:grid-cols-3 nav:gap-y-6 nav:border-0 nav:pt-0">
            {columns.map((column) => (
              <nav
                key={column.title}
                aria-label={column.title}
                className={column.inLine ? "max-nav:col-span-2 max-nav:text-sm" : ""}
              >
                <small className="mb-1 block text-sm text-muted nav:mb-2">{column.title}</small>
                <div className={column.inLine ? "max-nav:flex max-nav:flex-wrap max-nav:gap-x-4" : ""}>
                  {column.links.map((link) => (
                    <Link key={link.key} to={link.to} className={DRAW_LINK}>
                      {link.label}
                    </Link>
                  ))}
                </div>
              </nav>
            ))}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-line pt-5 text-sm text-muted nav:mt-[60px]">
          <span>{f.copyright(year, t.common.brand)}</span>
          <div className="flex items-center gap-2 text-ink min-[440px]:me-12">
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

/** The ways of reaching him that have an address in Settings, and no others. */
function Socials({ dict }: { dict: Dictionary }) {
  const live = useSocialLinks();

  if (live.length === 0) return null;

  return (
    <div className="mt-5 flex flex-wrap gap-2 nav:mt-[26px]">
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
