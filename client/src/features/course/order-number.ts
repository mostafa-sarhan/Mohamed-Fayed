/**
 * An order number, written the one way it is ever written.
 *
 * Plainly, with no thousands separator and no local digits. Its own function
 * for the same reason the server has one in `lib/mail/mail-format.ts`: an
 * order number is an **identifier**, not a quantity, and `formatNumber` would
 * make it look like one.
 *
 * It matters because the number lives in three places at once — the page, the
 * WhatsApp message the student sends, and the owner's search box — and they
 * have to be the same string. Order 1000 shown as "1,000" is a number the
 * owner cannot find by typing what the student read out, and in Arabic it
 * could be rendered in Arabic-Indic digits that match nothing in the
 * database at all.
 */
export function orderNumber(value: number): string {
  return String(value);
}
