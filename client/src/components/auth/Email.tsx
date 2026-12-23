/**
 * An email address inside a sentence.
 *
 * `<bdi>` is what keeps it in one piece. An address is Latin letters, dots
 * and an "@" — all of them neutral or left-to-right — and dropped into an
 * Arabic sentence the bidirectional algorithm pulls the punctuation around
 * it to the wrong side, so "بعتنا لينك على sara@example.com." ends up with
 * its full stop in front of the address. Isolating it stops the sentence
 * reaching inside, and `dir="ltr"` keeps the address itself readable.
 */
export function Email({ children }: { children: string }) {
  return (
    <bdi dir="ltr" className="font-semibold text-ink">
      {children}
    </bdi>
  );
}
