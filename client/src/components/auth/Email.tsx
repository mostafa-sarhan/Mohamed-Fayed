/**
 * An email address inside a sentence.
 *
 * `<bdi>` is what keeps it in one piece. An address is Latin letters, dots
 * and an "@" — all of them neutral or left-to-right — and dropped into an
 * Arabic sentence the bidirectional algorithm pulls the punctuation around
 * it to the wrong side, so "بعتنا لينك على sara@example.com." ends up with
 * its full stop in front of the address. Isolating it stops the sentence
 * reaching inside, and `dir="ltr"` keeps the address itself readable.
 *
 * It also has to be allowed to break. An address has no spaces in it, so at
 * 320px a long one is a single unbreakable word wider than the screen, and
 * the page scrolls sideways — on every screen that names an address, which is
 * most of the ones in here. `break-all` rather than `break-words`: the latter
 * only breaks a word that is alone on its line, which is not the case when
 * the address sits at the end of a sentence.
 */
export function Email({ children }: { children: string }) {
  return (
    <bdi dir="ltr" className="break-all font-semibold text-ink">
      {children}
    </bdi>
  );
}
