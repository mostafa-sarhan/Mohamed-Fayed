/** Opens the owner's WhatsApp with the message already written. */
export function openWhatsApp(href: string, message: string): void {
  const address = `${href}?text=${encodeURIComponent(message)}`;

  /*
   * A new tab, falling back to this one.
   *
   * The press that started this was a real click, but a `window.open` after
   * an `await` is far enough from it that some browsers count it as
   * unprompted and refuse. A refusal navigates this tab instead, rather than
   * leaving somebody looking at a button that did nothing.
   *
   * `noopener` is not passed in the third argument: with it the answer is
   * null whether or not the tab opened, and this page would go to WhatsApp
   * as well. The link back is cut by hand instead.
   */
  const opened = window.open(address, "_blank");
  if (opened === null) window.location.href = address;
  else opened.opener = null;
}
