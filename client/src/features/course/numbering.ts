/**
 * How a module is numbered, on every page that lists them.
 *
 * **From 00, in the owner's order.** The first module he wrote is 00, the
 * second 01, and a tenth is 10 — two figures throughout, so a column of them
 * is a column and not a ragged edge, and so the jump from 9 to 10 does not
 * change the shape of the heading beside it.
 *
 * **Western digits in both languages.** The figure is an index, not a
 * quantity: it labels a module the way a chapter number labels a chapter.
 * `Intl` would render ٠٠ in Arabic, which is correct Arabic and wrong here,
 * because the owner and his students read these as "module zero-one" beside
 * a Latin-script course about Claude and ChatGPT, and because the design
 * draws Latin figures on both sides.
 *
 * It is one function rather than a line of JSX in each place that numbers
 * modules, so they cannot drift: a student who learns the modules as 00–07 on
 * the home page should find 00–07 on the content page and inside the course.
 */
export function moduleNumber(index: number): string {
  return index < 10 ? `0${String(index)}` : String(index);
}

/** "m3" — where a module sits on the content page, for a link to point at. */
export function moduleHash(index: number): string {
  return `m${String(index)}`;
}
