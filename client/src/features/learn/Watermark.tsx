import { useCallback, useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";
import { type MarkTrouble, readMark, repairMark, sightOf } from "./watermark-watch";

/** How often it moves. Long enough to ignore, short enough to defeat a crop. */
const EVERY_MS = 6000;

/**
 * Nine places for it to be, as percentages of the picture.
 *
 * Inset from the edges so it is never half off the screen, and never dead
 * centre, where it would sit on top of whatever the lesson is showing. The
 * order is deliberately not a sweep: a mark that walks the corners in order
 * is a mark a recording can be cropped around once you have watched it twice.
 */
const PLACES = [
  { top: "76%", left: "68%" },
  { top: "12%", left: "14%" },
  { top: "84%", left: "16%" },
  { top: "8%", left: "62%" },
  { top: "46%", left: "76%" },
  { top: "22%", left: "38%" },
  { top: "88%", left: "44%" },
  { top: "58%", left: "10%" },
  { top: "34%", left: "58%" },
] as const;

/**
 * The student's own address, floating over the picture.
 *
 * Not a security measure and not sold as one — anybody determined enough will
 * get a copy of anything they can watch. It is a deterrent against the casual
 * kind of sharing, which is most of it: a screen recording passed to a friend
 * carries the address of the account that made it, and knowing that is what
 * stops most people.
 *
 * Low contrast on purpose. It has to be legible in a recording and must not
 * compete with the lesson, so it is white at 38% over whatever is behind it —
 * and `mix-blend-difference` keeps it visible over a white frame as well as a
 * black one, which a plain opacity cannot do.
 *
 * `aria-hidden`: a screen reader announcing the student's own email address
 * every six seconds is noise, and the address is already on the account page.
 */
export function Watermark({
  email,
  player,
  onTampered,
}: {
  email: string;
  /**
   * The player the mark belongs to, so "still on the picture" is a question
   * that can be asked. Null before the player has rendered, which is when
   * there is nothing to check yet.
   */
  player: HTMLElement | null;
  /** Called when the mark was taken away and put back. The film pauses. */
  onTampered: (trouble: MarkTrouble) => void;
}) {
  const [place, setPlace] = useState(0);
  const mark = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    // It still moves under reduced motion — it is not an animation, it is
    // where a thing is — but it does so without the fade between places.
    const timer = window.setInterval(() => {
      setPlace((index) => (index + 1) % PLACES.length);
    }, EVERY_MS);
    return () => window.clearInterval(timer);
  }, []);

  /*
   * Watching it.
   *
   * Three things conspire here, and each covers a gap in the others.
   *
   * A MutationObserver catches the quick ones — the node deleted, the style
   * attribute rewritten, the text replaced — within a frame of them
   * happening. On the player rather than on the mark, and with `subtree`,
   * because an observer attached to a node keeps reporting after that node
   * has been removed and tells you nothing about what replaced it.
   *
   * A slow poll catches what no observer ever sees: one CSS rule in an
   * injected stylesheet, or any devtools edit of a *rule* rather than of the
   * element, hides the mark without touching it. Every half second, one
   * computed style and two rectangles: nothing that shows up beside a video
   * decoder.
   *
   * And every suspicion is confirmed a moment later before anything happens.
   * Entering full screen, rotating a phone and re-laying out the page all
   * pass through a frame where the mark has no box yet, and a student whose
   * lesson paused because he turned his phone sideways would be right to be
   * furious. Trouble has to still be there on the second look.
   */
  const check = useCallback(
    (confirming: boolean): void => {
      const node = mark.current;
      if (node === null || player === null) return;

      const trouble = readMark(sightOf(node, player), email);
      if (trouble === null) return;

      if (!confirming) {
        // Look again in a moment. One frame is not enough — a rotation
        // settles over a few — so this waits long enough to be sure and
        // stays far below the time it takes to record anything.
        window.setTimeout(() => {
          check(true);
        }, 250);
        return;
      }

      // Still wrong on the second look. Put it back first, so the picture is
      // never without it for longer than it has to be, then say so.
      repairMark(node, player, email);
      onTampered(trouble);
    },
    [email, player, onTampered],
  );

  useEffect(() => {
    if (player === null) return;

    const observer = new MutationObserver(() => {
      check(false);
    });
    observer.observe(player, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class", "hidden"],
      characterData: true,
    });

    const poll = window.setInterval(() => {
      check(false);
    }, 500);

    return () => {
      observer.disconnect();
      window.clearInterval(poll);
    };
  }, [player, check]);

  const at = PLACES[place]!;

  return (
    <span
      ref={mark}
      aria-hidden="true"
      style={{ top: at.top, left: at.left }}
      className={`pointer-events-none absolute z-10 select-none text-[12px] tracking-[0.02em] text-white/[0.38] mix-blend-difference ${
        prefersReducedMotion() ? "" : "transition-[top,left] duration-[1200ms] ease-in-out"
      }`}
    >
      {email}
    </span>
  );
}
