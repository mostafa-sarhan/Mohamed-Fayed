/**
 * Where to go after signing in.
 *
 * The `next` parameter comes from the URL, so it is attacker-controlled: a
 * link to /login?next=https://evil.example would turn our own sign-in form
 * into a redirect to someone else's page, with our name on it. Only a path
 * inside this site is allowed through, and anything else falls back to "/".
 */

/** Where people land when `next` is missing or not ours to follow. */
export const DEFAULT_NEXT = "/";

export function safeNextPath(next: string | null | undefined): string {
  if (!next) return DEFAULT_NEXT;

  // Must be absolute-within-site: no "evil.example", no "../".
  if (!next.startsWith("/")) return DEFAULT_NEXT;

  // "//evil.example" and "/\evil.example" are both read as protocol-relative
  // URLs by browsers, which would leave the site entirely.
  if (next.startsWith("//") || next.startsWith("/\\")) return DEFAULT_NEXT;

  // A backslash anywhere in the authority position is normalised to "/" by
  // some browsers, so refuse the character outright rather than reason about
  // where it sits.
  if (next.includes("\\")) return DEFAULT_NEXT;

  // Control characters can be stripped during parsing, so "/\tevil" or
  // "/\nevil.example" may not mean what it looks like.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(next)) return DEFAULT_NEXT;

  return next;
}
