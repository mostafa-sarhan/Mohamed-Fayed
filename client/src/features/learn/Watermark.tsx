import { useEffect, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";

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
export function Watermark({ email }: { email: string }) {
  const [place, setPlace] = useState(0);

  useEffect(() => {
    // It still moves under reduced motion — it is not an animation, it is
    // where a thing is — but it does so without the fade between places.
    const timer = window.setInterval(() => {
      setPlace((index) => (index + 1) % PLACES.length);
    }, EVERY_MS);
    return () => window.clearInterval(timer);
  }, []);

  const at = PLACES[place]!;

  return (
    <span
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
