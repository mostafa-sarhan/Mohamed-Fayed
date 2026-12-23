/**
 * Copying and saving, with the fallbacks that make them actually work.
 *
 * `navigator.clipboard` is missing on an insecure origin and refused by some
 * browsers outside a user gesture, and the owner's recovery codes are the one
 * thing on this site where "the button did nothing" is a real loss: they are
 * shown once. So a failure here is reported, never swallowed.
 */

/** Puts text on the clipboard. False when the browser would not. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* blocked, or no permission; fall through to the old way */
  }

  // The deprecated path, kept because it is the one that works on a page
  // served over plain http — which is every local run of this app.
  try {
    const area = document.createElement("textarea");
    area.value = text;
    // Off-screen rather than hidden: a `display: none` element cannot be
    // selected, and selecting it is the whole mechanism.
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

/** Saves text as a file, through a link the page clicks for itself. */
export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Not immediately: Safari has not started reading the blob when click()
  // returns, and revoking it there produces an empty file.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
