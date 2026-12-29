import { Link } from "react-router-dom";
import { ArrowIcon } from "../../components/layout/nav-icons";
import { useI18n } from "../../i18n/useI18n";
import { usePageMeta } from "../../lib/use-page-meta";
import { useRobotsNoindex } from "../../lib/use-robots-noindex";
import { useLinks } from "../../routes/use-links";
import { useFilm } from "../home/use-film";
import "../home/home.css";
import "./not-found.css";

/**
 * The film behind the numerals.
 *
 * One already in the project rather than a new asset, and the same one the
 * design picked. It is seen only through three holes, so what matters is that
 * it moves and catches light — not what it shows.
 */
const FILM = "/home/work-6.mp4";
const POSTER = "/home/work-6.jpg";

/**
 * "404", cut out of the page.
 *
 * One path, filled with the page's own background and punched through with
 * `fill-rule: evenodd`, laid over the film. The film is never seen except
 * through the numerals, the numerals are never drawn in a colour of their
 * own, and switching to the dark theme recolours the whole thing by changing
 * one variable. `preserveAspectRatio="none"` so the mask stretches with the
 * box exactly as the plate behind it does.
 */
function CutOut() {
  return (
    <svg viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M-5 -5h1010v410h-1010zM190 20h70v210h42v62h-42v88h-72v-88h-168v-58zM188 230v-122l-86 122zM500 14c98 0 158 70 158 186s-60 186-158 186-158-70-158-186 60-186 158-186zM500 80c-54 0-84 42-84 120s30 120 84 120 84-42 84-120-30-120-84-120zM866 20h70v210h42v62h-42v88h-72v-88h-168v-58zM864 230v-122l-86 122z"
      />
    </svg>
  );
}

/**
 * The address that is not a page.
 *
 * It is shown *at* the address that was typed rather than redirecting home,
 * which is the whole point of it: a link in somebody's notes that has
 * rotted, a path with a typo in it and a page that was renamed all look
 * identical from the home page, and the one thing that tells them apart is
 * still in the address bar. It also means the back button works and the
 * address can be corrected in place.
 *
 * `noindex`, because an address that is not a page should not become one in
 * a search result. It carries no status code — a static host answers 200 for
 * every path in a single-page app, and that is the host's to set, not this
 * component's.
 *
 * The dashboard has its own; this is the site's.
 */
export function NotFound() {
  const { t } = useI18n();
  const { to } = useLinks();

  /* No `page`, on purpose: this one asks not to be indexed, and a page that
     is not in the index has no canonical address to name. */
  usePageMeta({ title: t.notFound.title, description: t.notFound.lead, brand: true });
  useRobotsNoindex();

  /*
   * The film plays when it is on screen and motion is allowed, and otherwise
   * the poster stays — which is what `useFilm` already decides for every
   * other film on this site. Under `prefers-reduced-motion` it never loads
   * and the poster is the finished picture, not a fallback.
   */
  const film = useFilm({ wanted: true });

  return (
    <div className="nf">
      <div className="nf-figure" role="img" aria-label={t.notFound.figure}>
        {/*
         * `poster` is doing two jobs: it is what shows before the film has
         * decoded a frame, and it is what stays if the file never arrives at
         * all. So a failed load needs no handler and no state — the picture
         * underneath was already the picture.
         */}
        <video
          ref={film.ref}
          preload={film.preload}
          poster={POSTER}
          muted
          loop
          playsInline
          aria-hidden="true"
        >
          <source src={FILM} type="video/mp4" />
        </video>
        <CutOut />
      </div>

      <div>
        <div>
          <h1>{t.notFound.title}</h1>
          <p>{t.notFound.lead}</p>
        </div>

        <div className="nf-buttons">
          <Link to={to("home")} className="hm-join">
            <span>{t.notFound.home}</span>
            <i aria-hidden="true">
              <ArrowIcon size={18} />
            </i>
          </Link>
          {/*
           * The course's own page, not the home page's price section.
           *
           * Somebody is here because the address they followed does not
           * exist. The second way back should be the one page that answers
           * "what is this course and what does it cost" in full, and that is
           * now a page of its own rather than an anchor two thirds of the
           * way down the home page.
           */}
          <Link to={to("content")} className="hm-outline">
            <span>{t.notFound.course}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
