import { env } from "./env.js";

/**
 * Warns when `trust proxy` and the deployment disagree.
 *
 * Both ways of getting this wrong are quiet, and both break the rate limits:
 *
 * - **Trusting nothing behind a proxy.** `req.ip` becomes the proxy's own
 *   address, so every student in the country lands in one bucket and the
 *   first few hundred requests use up everybody's allowance.
 * - **Trusting everything.** `X-Forwarded-For` is a header the client writes.
 *   Believe it unconditionally and anyone can put a new address on every
 *   request, which makes every per-IP number here decoration.
 *
 * The right value is the number of proxies that actually sit in front, so
 * Express counts back from the right-hand end of the header and lands on the
 * address the nearest trusted proxy observed.
 */
export function warnAboutProxyTrust(log: Pick<Console, "warn"> = console): void {
  if (env.NODE_ENV !== "production") return;

  if (env.TRUST_PROXY === false) {
    log.warn(
      "TRUST_PROXY is false in production. If anything sits in front of this " +
        "process, req.ip is that proxy and every client shares one rate-limit " +
        "bucket. Set it to the number of proxies in front, e.g. TRUST_PROXY=1.",
    );
    return;
  }

  if (env.TRUST_PROXY === true) {
    log.warn(
      "TRUST_PROXY is true, which trusts X-Forwarded-For from anyone: a client " +
        "can claim any address and walk around every rate limit. Set it to the " +
        "number of proxies in front, e.g. TRUST_PROXY=1.",
    );
  }
}
