/**
 * First letters of the first two words, for an avatar.
 *
 * Spread into characters rather than indexed, because `word[0]` on an Arabic
 * or emoji name can return half a character: a string is indexed by UTF-16
 * code unit, and plenty of letters take two of them.
 */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0]?.toUpperCase() ?? "")
    .join("");
}
