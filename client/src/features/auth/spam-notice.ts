/**
 * The one confirmation email we owe somebody an explanation for.
 *
 * Our mail is cold mail: a new address, a transactional message nobody has
 * ever marked as wanted, and a link in it. Gmail and Outlook both put the
 * first one in Spam often enough that "it never arrived" is the commonest
 * reason an account sits unconfirmed — and an unconfirmed address is one a
 * password reset may never reach. Saying "check Spam" *before* he goes
 * looking is worth a box in the way; saying it afterwards, on a page he only
 * reaches by giving up, is not.
 *
 * ## Why this is not component state
 *
 * Because of where the notice is owed from and where it has to be paid.
 * Signing up on the join page is followed immediately by paying, and paying
 * leaves the site altogether for XPay's pages: the whole application is torn
 * down and built again when the browser comes back to `/payment/<session>`.
 * React state does not survive that, and neither does anything in memory.
 *
 * `sessionStorage` does, and it is also the right lifetime by accident of
 * meaning: this is about a message sent in *this* sitting, so it should not
 * outlive the tab. A notice that reappeared next week would be about an email
 * nobody remembers.
 *
 * ## Why the address is stored and not a flag
 *
 * The notice names the address the link went to, and a correction sends a
 * second email to a different one. Keeping the address means the second
 * notice is a new notice rather than a repeat of the first, and that the box
 * can never name an address the message did not go to — which would send
 * somebody to search the wrong inbox.
 *
 * Reads and writes are wrapped, because `sessionStorage` throws rather than
 * returning null in a browser where storage is denied — Safari's private mode
 * historically, an embedded web view, or a strict cookie policy. Losing the
 * notice there is a small loss; a sign-up that fails with a thrown exception
 * on the last line is not.
 */

const KEY = "spam-notice";

/**
 * Note that a confirmation email has just gone to this address, raised by
 * whatever happens to be on screen when it is safe to show it.
 */
export function oweSpamNotice(email: string): void {
  try {
    sessionStorage.setItem(KEY, email);
  } catch {
    /* Storage denied. The notice is skipped, nothing else is. */
  }
}

/** The address a notice is owed for, or null if none is. */
export function spamNoticeOwed(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * Paid, once shown. Called when the box is closed and not when it is opened:
 * a reload with the box on screen has not told anybody anything yet.
 */
export function clearSpamNotice(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* Nothing was stored, so nothing has to be removed. */
  }
}
