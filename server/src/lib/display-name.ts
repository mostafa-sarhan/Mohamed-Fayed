/**
 * What to call somebody who may not have told us their name.
 *
 * Signing up takes an email and a password and nothing else, so most students
 * have no name at all; one arrives only with a Google account, or on the
 * owner's own. Everything that prints a person — the dashboard's list, a
 * student's page, the CSV — needs an answer either way, and the email is the
 * right one: it is the thing the owner would search for, the thing on the
 * payment, and the thing that identifies the account.
 *
 * Not in `modules/admin`, because the dashboard is not the only caller and
 * "how we refer to a person" is not the students page's business.
 */
export function displayName(person: { name: string | null; email: string }): string {
  // Trimmed to *decide*, and returned untouched. Rewriting the value here
  // would be a quiet edit to somebody's name on its way to a CSV — and the
  // CSV's own escaping reads the first character, so a name beginning with a
  // tab would arrive with the thing that has to be escaped already gone.
  const name = person.name ?? "";
  return name.trim() === "" ? person.email : name;
}

/**
 * The name to greet somebody by in an email, or nothing.
 *
 * Deliberately *not* `displayName`. "Hi sara.ali@gmail.com," is worse than no
 * greeting at all — it reads as a machine that scraped a list — so a message
 * to somebody with no name starts with the sentence instead. The templates
 * take `null` and leave the line out rather than printing an empty one.
 */
export function greetingName(person: { name: string | null }): string | null {
  const name = person.name ?? "";
  return name.trim() === "" ? null : name;
}
