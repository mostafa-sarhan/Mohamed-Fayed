/** The shared type styles of the auth pages, from designs/auth. */

/**
 * The design's own heading rule: `clamp(34px, 3.7vw, 60px)`.
 *
 * A clamp rather than one size per breakpoint, because that is what the
 * approved design uses and it is the better instrument here: the heading
 * grows with the window instead of jumping at 900px, and the floor and
 * ceiling are the two sizes that actually matter — 34px, below which it stops
 * reading as a heading on a 320px screen, and 60px, above which it outgrows
 * the column.
 *
 * `text-balance` because every one of these is a short sentence that must not
 * break with one word alone on the second line.
 *
 * The line height differs by script and is not a preference: Arabic letters
 * carry marks above and below, so 1.04 collides them, while Latin at 1.3
 * looks loose at this size. The tracking is Latin-only for the same reason —
 * negative tracking on Arabic breaks the joins between letters.
 */
export const AUTH_HEADING =
  "m-0 text-balance text-[clamp(34px,3.7vw,60px)] font-medium leading-[1.3] text-ink ltr:leading-[1.04] ltr:tracking-[-0.045em]";

/**
 * A step down for the one heading long enough to need it: "You're signed in
 * on two devices" at the full size takes three lines.
 */
export const AUTH_HEADING_SMALL =
  "m-0 text-balance text-[clamp(30px,2.9vw,46px)] font-medium leading-[1.3] text-ink ltr:leading-[1.06] ltr:tracking-[-0.04em]";

/** The line under the heading: `.ld` in the design, 18px and muted. */
export const AUTH_SUBHEADING = "mt-3 text-[16px] leading-[1.5] text-muted nav:text-[18px]";

/** The underlined link in "New here? Create an account". */
export const AUTH_INLINE_LINK =
  "text-ink font-semibold pb-px bg-[linear-gradient(currentColor,currentColor)] bg-[length:100%_1px] bg-[position:0_100%] bg-no-repeat";

export const AUTH_ALT_LINE = "text-center text-[14px] text-muted";
