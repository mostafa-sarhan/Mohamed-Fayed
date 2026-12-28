import { Link } from "react-router-dom";
import { LEGAL_LINKS } from "../../config/site";
import { useAuth } from "../../features/auth/useAuth";
import {
  useContactDetails,
  useFooterDescription,
  useSocialLinks,
} from "../../features/home/use-site-settings";
import { useI18n } from "../../i18n/useI18n";
import type { Dictionary } from "../../i18n/types";
import { prefersReducedMotion } from "../../lib/motion";
import type { PageKey } from "../../routes/paths";
import { useLinks } from "../../routes/use-links";
import { useBarHeight } from "./use-bar-height";
import { UpArrowIcon } from "./nav-icons";
import { SOCIAL_ICONS } from "./social-icons";
import { SiteThemeToggle } from "./SiteThemeToggle";

/** The underline that draws itself in on hover, from both edges in turn. */
const DRAW_LINK =
  "block w-fit py-[7px] font-medium bg-[linear-gradient(currentColor,currentColor)] bg-[length:0_1px] bg-no-repeat bg-[position:0_calc(100%-6px)] rtl:bg-[position:100%_calc(100%-6px)] [transition:background-size_.35s_var(--ease-out)] hover:bg-[length:100%_1px]";

const CHIP =
  "grid h-[46px] w-[46px] place-items-center rounded-full bg-chip text-ink [transition:translate_.3s_var(--ease-out),background-color_.2s,color_.2s] hover:-translate-y-1 hover:bg-ink hover:text-surface";

/**
 * The side padding every band's content keeps.
 *
 * The bands themselves run edge to edge — their backgrounds and their rules
 * cross the whole screen — and only what is inside them is inset. That is the
 * one rule that makes the four bands read as bands rather than as four boxes.
 */
const INSET = "px-[clamp(16px,5.55vw,96px)]";

/** A 44px round icon button: the theme switch and back-to-top are a pair. */
const ICON_BUTTON =
  "grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-chip text-ink transition-colors duration-200 hover:bg-line motion-reduce:transition-none";

function scrollToTop(): void {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/**
 * One entry: `to` for a page of the site, `href` for somewhere else.
 *
 * "Contact us" is the only one that can be either — WhatsApp when Settings
 * has a number, the questions when it does not — and it sits second in the
 * Help column, where the approved order puts it. Building it as an entry
 * rather than appending it after the loop is what keeps it there.
 */
type Entry = { key: string; label: string; to?: string; href?: string };
type Column = { title: string; links: Entry[] };

/**
 * The foot of every page of the site: four bands.
 *
 * `aboveBar` says the phone's buy bar is sitting over the bottom of the
 * screen. The space that keeps the last band clear of it is measured from
 * the bar itself rather than written down, because the strip has to end
 * exactly where the bar begins — see `useBarHeight`.
 */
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
  const { address, whatsappHref } = useContactDetails();
  // What he typed in the dashboard. The dictionary's line only stands in
  // while the answer is on its way.
  const saidByHim = useFooterDescription();
  const description = saidByHim ?? f.description;
  const barHeight = useBarHeight();

  // Only the policies that exist: no link to a page that is not there.
  const legal = LEGAL_LINKS.filter(
    (link): link is { key: typeof link.key; page: PageKey } => link.page !== null,
  );
  const policy = (key: "privacy" | "terms" | "refund"): string | null => {
    const found = legal.find((link) => link.key === key);
    return found === undefined ? null : to(found.page);
  };

  const refund = policy("refund");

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
        // WhatsApp when there is a number to open, and otherwise the
        // questions — which is where this went either way before, and where
        // somebody with a question is best served anyway.
        whatsappHref === null
          ? { key: "contact", label: f.help.contact, to: section("faq") }
          : { key: "contact", label: f.help.contact, href: whatsappHref },
        ...(refund === null ? [] : [{ key: "refund", label: f.legal.refund, to: refund }]),
        // Nothing in its place once signed in: the account menu is in the bar.
        ...(signedIn ? [] : [{ key: "signIn", label: f.help.signIn, to: to("login") }]),
      ],
    },
  ];

  return (
    <footer className="bg-surface [transition:background-color_.4s,border-color_.35s]">
      {/* -- band one: who he is, and on a computer the links beside it ---- */}
      <div className="border-t border-rule-strong">
        <div className={`${INSET} grid pt-10 nav:grid-cols-2 nav:gap-6 nav:pb-[26px] nav:pt-[76px]`}>
          <div className="pb-[26px] nav:pb-0">
            <Link
              to={to("home")}
              className="block text-[clamp(26px,3vw,34px)] font-semibold leading-[1.15] tracking-[-0.025em] rtl:tracking-normal"
            >
              {t.common.brand}
            </Link>
            {description !== "" && (
              <p className="mt-3 max-w-[38ch] text-base leading-[1.5] text-muted">{description}</p>
            )}
            {/* `bdi`: it may read left to right inside an Arabic line. */}
            {address !== null && (
              <address className="mt-2.5 max-w-[38ch] text-base not-italic leading-[1.5] text-muted">
                <bdi>{address}</bdi>
              </address>
            )}
            <Socials dict={t} />
          </div>

          {/*
            Band two on a phone, and the right-hand half of band one on a
            computer — the same markup either way.
            Rendered once and moved by CSS rather than drawn twice and hidden
            by turns: two copies means two `navigation` landmarks with the
            same name, and a screen reader reads out both sets of links.
            On a phone the negative margin lets its top rule reach both edges
            of the screen while the padding puts the links back on the site's
            own inset, which is what makes it read as a band of its own.
          */}
          <div className="-mx-[clamp(16px,5.55vw,96px)] grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line px-[clamp(16px,5.55vw,96px)] py-6 nav:mx-0 nav:grid-cols-[auto_auto] nav:justify-end nav:gap-x-[clamp(48px,7vw,120px)] nav:gap-y-6 nav:border-0 nav:px-0 nav:py-0">
            <Columns columns={columns} />
          </div>
        </div>
      </div>

      {/* -- band three: the small print and the two buttons ---------------- */}
      <div className="border-t border-line">
        <div
          className={`${INSET} flex flex-col gap-3 py-4 text-sm text-muted min-[560px]:flex-row min-[560px]:items-center min-[560px]:justify-between`}
        >
          <div className="flex flex-col gap-x-5 gap-y-1 min-[560px]:flex-row min-[560px]:items-center">
            <span>{f.copyright(year, t.common.brand)}</span>
            {/* Privacy and terms live here, small, and only if they exist. */}
            {(policy("privacy") !== null || policy("terms") !== null) && (
              <nav aria-label={f.columns.legal} className="flex flex-wrap items-center gap-x-5">
                {policy("privacy") !== null && (
                  <Link to={policy("privacy")!} className="hover:text-ink">
                    {f.legal.privacy}
                  </Link>
                )}
                {policy("terms") !== null && (
                  <Link to={policy("terms")!} className="hover:text-ink">
                    {f.legal.terms}
                  </Link>
                )}
              </nav>
            )}
          </div>

          {/* Stacked on a narrow phone, and still on the other side of the
              row from the copyright rather than under the start of it. */}
          <div className="flex items-center gap-2 self-end min-[560px]:self-auto">
            <SiteThemeToggle className={ICON_BUTTON} />
            <button
              type="button"
              onClick={scrollToTop}
              aria-label={t.common.backToTop}
              title={t.common.backToTop}
              className={ICON_BUTTON}
            >
              <UpArrowIcon size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* -- band four: who built it --------------------------------------- */}
      <CreditStrip />

      {/*
        The gap the phone's buy bar fills.
        Below the strip rather than inside the footer's padding, so the strip
        ends exactly where the bar begins and the space it leaves is hidden
        behind the bar rather than showing as a band of empty page.
      */}
      {aboveBar && barHeight > 0 && (
        <div aria-hidden="true" style={{ height: `${String(barHeight)}px` }} />
      )}
    </footer>
  );
}

/** The two link columns, drawn the same way in band one and in band two. */
function Columns({ columns }: { columns: Column[] }) {
  return (
    <>
      {columns.map((column) => (
        <nav key={column.title} aria-label={column.title}>
          <small className="mb-1 block text-sm text-muted nav:mb-2">{column.title}</small>
          {column.links.map((link) =>
            // An anchor, not a Link, for the one that leaves the site: a
            // router Link would try to route wa.me as a page of the site.
            link.href === undefined ? (
              <Link key={link.key} to={link.to ?? "#"} className={DRAW_LINK}>
                {link.label}
              </Link>
            ) : (
              <a
                key={link.key}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={DRAW_LINK}
              >
                {link.label}
              </a>
            ),
          )}
        </nav>
      ))}
    </>
  );
}

/**
 * Who built the site, across the foot of every page.
 *
 * The site's green with its own light text, slim, edge to edge. It reads in
 * both themes because `--on-accent` is chosen against `--accent` in each of
 * them, which is the whole reason those two are a pair.
 *
 * No underline, ever — the arrow moves instead, and not for anybody who asked
 * for less motion. The focus ring is drawn in the strip's own light, since a
 * dark ring on dark green is not a ring.
 */
function CreditStrip() {
  const { t, lang } = useI18n();
  const words = t.nav.footer.credit;

  return (
    <div className="bg-accent text-on-accent">
      <div
        className={`${INSET} flex items-center justify-between gap-4 py-2.5 text-[13px] leading-[1.5]`}
      >
        <span>{words.label}</span>
        <a
          // The English pages go to the English page. Both exist.
          href={`https://sarhantech.mostafasarhan.tech/${lang}`}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center gap-1.5 font-semibold no-underline hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-on-accent"
        >
          {words.studio}
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
            // Up and to the right in both scripts, because that is where it
            // points: an arrow that moved left in Arabic would be moving away
            // from its own head.
            className="transition-transform duration-200 group-hover:-translate-y-px group-hover:translate-x-px motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
          >
            <path
              d="M3 9 9 3M4.2 3H9v4.8"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </a>
      </div>
    </div>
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
