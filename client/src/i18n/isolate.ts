/**
 * Wraps a name so a sentence around it cannot reorder it.
 *
 * The bug this exists for: a lesson called "01-GETTING CLIENTS" appeared on
 * the Arabic page as "GETTING CLIENTS-01". Nothing was wrong with the string.
 * In a right-to-left paragraph the bidirectional algorithm reads the digits
 * and the hyphen as neutral characters taking their direction from what
 * surrounds them, so the leading "01-" was pulled to the other end of the
 * Latin run — correct behaviour over a sentence, wrong over a name that is
 * not part of the sentence's language at all.
 *
 * U+2068 FIRST STRONG ISOLATE opens a run whose direction is decided by its
 * own first strong character and which the text around it cannot reach into;
 * U+2069 POP DIRECTIONAL ISOLATE closes it. The effect is `<bdi>`, in a
 * string — which is what is needed here, because the sentences these names go
 * into are built by the dictionaries as strings, and an element cannot be put
 * in the middle of one.
 *
 * Two characters of nothing: invisible, zero width, ignored by screen
 * readers, and they survive `trim`. Use it wherever a course, module, lesson
 * or file name from the dashboard is dropped into a sentence. For a name that
 * stands on its own in an element, `dir="auto"` on that element is enough,
 * and is what the rest of the code does.
 */
export function isolate(name: string): string {
  return `\u2068${name}\u2069`;
}
