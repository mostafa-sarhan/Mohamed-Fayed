/**
 * Breaks a base32 key into groups of four for reading.
 *
 * Only for display. What goes on the clipboard is the key as the server sent
 * it: most authenticator apps strip spaces, some do not, and an app that does
 * not will reject a key with three spaces in it while giving no clue why.
 */
const GROUP = 4;

export function keyGroups(secret: string): string[] {
  return secret.match(new RegExp(`.{1,${GROUP}}`, "g")) ?? [secret];
}

export function groupKey(secret: string): string {
  return keyGroups(secret).join(" ");
}
