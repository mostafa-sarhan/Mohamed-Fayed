/** The shared type styles of the auth pages, from designs/auth. */

/** 40px desktop, 32px on phones, as the design's media query has it. */
export const AUTH_HEADING =
  "m-0 text-[32px] nav:text-[40px] font-medium leading-[1.05] tracking-[-0.045em] text-ink";

/**
 * A step down for the one heading long enough to need it, as the design has
 * it: "You're signed in on two devices" at 40px takes three lines in a 400px
 * column.
 */
export const AUTH_HEADING_SMALL =
  "m-0 text-[32px] nav:text-[36px] font-medium leading-[1.05] tracking-[-0.045em] text-ink";

export const AUTH_SUBHEADING = "mt-3 text-[15px] leading-[1.5] text-muted";

/** The underlined link in "New here? Create an account". */
export const AUTH_INLINE_LINK =
  "text-ink font-semibold pb-px bg-[linear-gradient(currentColor,currentColor)] bg-[length:100%_1px] bg-[position:0_100%] bg-no-repeat";

export const AUTH_ALT_LINE = "text-center text-[14px] text-muted";
