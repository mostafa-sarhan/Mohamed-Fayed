import { DASHBOARD_HOME } from "./dashboard-nav";

/**
 * Where to send the owner after they sign in.
 *
 * The guard records what they were reaching for, and this decides whether to
 * honour it. The rule is narrow on purpose: it must start `/admin/`, and it
 * must not be the sign-in page itself.
 *
 * Narrow because a redirect target taken from anywhere but code is an open
 * redirect waiting to happen. `//evil.example` is a protocol-relative URL
 * that browsers treat as another origin, and `/admin/../..` walks out. Both
 * start with a slash and neither belongs here, so this checks the shape it
 * wants rather than listing the shapes it does not.
 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string") return DASHBOARD_HOME;
  if (!value.startsWith("/admin/")) return DASHBOARD_HOME;
  // A second slash at the front is another origin, not a path here.
  if (value.startsWith("//")) return DASHBOARD_HOME;
  if (value.includes("..")) return DASHBOARD_HOME;
  if (value.startsWith("/admin/login") || value.startsWith("/admin/setup")) return DASHBOARD_HOME;

  return value;
}
