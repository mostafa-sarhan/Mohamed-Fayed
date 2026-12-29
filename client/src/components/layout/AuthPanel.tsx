import { useI18n } from "../../i18n/useI18n";
import { prefersReducedMotion } from "../../lib/motion";

/**
 * The film beside the form: a product shot, dimmed, with the course's promise
 * over it.
 *
 * It carries the whole of the design's argument on these pages — somebody is
 * three fields away from a course about making commercials, and this is one.
 * So it is decoration in the strict sense: the words over it are real text,
 * the picture behind them says nothing a reader needs, and it is hidden from
 * assistive technology except for those words.
 *
 * **The poster is the page; the film is an improvement on it.** The `<img>`
 * is what loads, at the size it is drawn, and the `<video>` is laid over it
 * only when motion is allowed. That is three things at once: the reduced
 * motion setting honoured rather than worked around, a sign-in form that does
 * not wait on two and a half megabytes to become usable, and nothing to go
 * wrong on a connection where the film never arrives.
 *
 * On a phone it becomes a band across the top, which is where the design puts
 * it — the form has to be the first thing under the thumb.
 *
 * **The film is the home page's first showcase reel, and the same file.** It
 * used to be shipped a second time under its own name in `public/auth/`, byte
 * for byte the same 2.6 MB, with its poster duplicated beside it. Pointing at
 * the one copy takes 2.7 MB out of what is deployed and lets a visitor who
 * sees the home page and then signs in fetch it once rather than twice. The
 * cost is that these files are now shared: `work-1` is a built-in that ships
 * with the site, so it is there to be pointed at, but anyone removing it has
 * this page to think about too.
 */
export function AuthPanel() {
  const { t } = useI18n();
  const still = prefersReducedMotion();

  return (
    <aside className="relative order-first h-[34svh] min-h-[230px] overflow-clip bg-black text-white nav:order-none nav:sticky nav:top-0 nav:h-dvh nav:min-h-0">
      <img
        src="/home/work-1.jpg"
        alt={t.auth.panel.alt}
        // The real size of the file, which is a tall film: 480x854. It was
        // declared 1280x720, a landscape shape this picture has never had.
        // Nothing moved on the page over it — the element is positioned and
        // sized entirely by CSS — but a wrong intrinsic size is a wrong
        // answer to anything that later asks for one.
        width={480}
        height={854}
        className="absolute inset-0 h-full w-full object-cover object-[50%_74%] nav:object-center"
      />

      {!still && (
        <video
          // Decoration over decoration: the <img> already carries the alt
          // text, and announcing the same picture twice is worse than once.
          aria-hidden="true"
          src="/home/work-1.mp4"
          poster="/home/work-1.jpg"
          muted
          loop
          playsInline
          autoPlay
          // Not until the form and its fonts are in: nobody is kept waiting
          // for the thing behind the thing they came for.
          preload="none"
          className="absolute inset-0 h-full w-full object-cover object-[50%_74%] nav:object-center"
        />
      )}

      {/* The dimmer. Fixed, not a hover or a transition: the words on top of
          it have to clear contrast at every moment of the film, not on
          average. */}
      <div aria-hidden="true" className="absolute inset-0 bg-black/[0.52]" />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 top-[35%] bg-gradient-to-b from-transparent to-black/75 nav:inset-[0_0_55%] nav:bg-gradient-to-b nav:from-black/65 nav:to-transparent"
      />

      <div className="absolute inset-x-4 bottom-[18px] z-[2] nav:inset-[clamp(28px,7vh,72px)_clamp(20px,3.4vw,56px)_auto]">
        <h2 className="text-balance text-[26px] font-medium leading-[1.3] nav:text-[clamp(28px,3.3vw,56px)] ltr:nav:leading-[1.05] ltr:nav:tracking-[-0.04em]">
          {t.auth.panel.heading}
        </h2>
        <p className="mt-1 text-[15px] text-white/[0.79] nav:mt-3 nav:text-[17px]">
          {t.auth.panel.lead}
        </p>
      </div>
    </aside>
  );
}
