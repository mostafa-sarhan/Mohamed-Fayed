import { useContactDetails } from "../../features/home/use-site-settings";
import { Link } from "react-router-dom";
import { LEGAL_LINKS } from "../../config/site";
import { useSocialLinks } from "../../features/home/use-site-settings";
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
  // The same source the policy pages' contact block reads, so the two can
  // never come to different conclusions about the same address.
  const { address } = useContactDetails();

  /**
   * The three columns, with anything that has nowhere to go left out.
   *
   * The legal column is drawn from config/site.ts, and only for the pages
   * that exist — a heading over nothing is worse than one less column, and a
   * link that goes nowhere is worse than both. `to` puts the language in, so
   * the footer on the Arabic site points at the Arabic policies.
   */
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
        /*
         * "Sign in", and nothing in its place for somebody who already is.
         *
         * The design points this at the pricing section, which is a slip in a
         * static mock-up: here it is the sign-in page, in this language. And
         * offering to sign in to a reader who is signed in is the same kind of
         * slip one step further on — the link worked, it just took them to a
         * page that redirected them straight back out.
         *
         * It used to become "My account" for them. There is no account page
         * any more, and the four things it offered are in the account menu at
         * the top of this very page — so rather than point a second control
         * at the same menu, the row is simply not drawn. A reader who is
         * signed in loses nothing: the menu is in the bar on every screen.
         *
         * While the session is still being read the sign-in wording stays:
         * it is what the great majority of readers want, and a label that
         * changes under them after the page has settled is worse than one
         * that was right all along.
         */
        ...(signedIn ? [] : [{ key: "signIn" as const, label: f.help.signIn, to: to("login") }]),
      ],
    },
    ...(legal.length > 0 ? [{ title: f.columns.legal, links: legal }] : []),
  ];

  return (
    <footer className="border-t border-rule-strong bg-surface pb-[110px] pt-12 [transition:background-color_.4s,border-color_.35s] nav:pb-[26px] nav:pt-[76px]">
      <div className="px-[clamp(16px,5.55vw,96px)]">
        <div className="grid gap-[26px] nav:grid-cols-2 nav:gap-6">
          <div>
            <Link to={to("home")} className="text-2xl font-semibold tracking-[-0.02em] rtl:tracking-normal">
              {t.common.brand}
            </Link>
            <p className="mt-2.5 max-w-[38ch] text-base leading-[1.5] text-muted">{f.description}</p>
            {/*
              * Where the business is, when the owner has said.
              *
              * Drawn only when there is one in this language, like every
              * other optional detail in this footer. `<address>` because
              * that is what the element is for, and `bdi` because an
              * address is read left to right inside an Arabic line that is
              * not. Not a link: a map link would be a guess at a place.
              */}
            {address !== null && (
              <address className="mt-2.5 max-w-[38ch] text-base not-italic leading-[1.5] text-muted">
                <bdi>{address}</bdi>
              </address>
            )}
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
 * How to reach him — or nothing, while none of the ways has an address.
 *
 * Six grey circles that went nowhere would look like the real thing until
 * somebody pressed one, so a mark appears only once its address exists. All
 * six come from the dashboard Settings and nowhere else: WhatsApp and the
 * email address from their own fields, Instagram, TikTok, YouTube and
 * Facebook from the four link boxes. The order is the design's and lives
 * beside the reading, in `use-site-settings`.
 */
function Socials({ dict }: { dict: Dictionary }) {
  const live = useSocialLinks();

  if (live.length === 0) return null;

  return (
    /* Wrapping, because the row is now as long as the owner makes it: six
       ways of being reached at 46px each is wider than a 320px phone, and a
       row that cannot wrap pushes the whole page sideways instead. */
    <div className="mt-[26px] flex flex-wrap gap-2">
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
