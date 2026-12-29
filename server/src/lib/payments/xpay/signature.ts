/**
 * Proving a webhook delivery really came from XPay.
 *
 * This is the only thing standing between the public internet and a function
 * that opens the course. `POST /api/webhooks/xpay` has no session, no cookie
 * and no origin check — it cannot have any of them, because the caller is a
 * server in another country — so the signature *is* the authentication. If
 * this file is wrong, anybody who can reach the endpoint can enrol themselves.
 *
 * Written from XPay's own documentation, read on 2026-12-24:
 *
 *   XPay-Signature: t=<unix seconds>,v1=<hex>
 *   v1 = HMAC-SHA256(endpoint secret, `${t}.${raw body}`)
 *
 * Four things matter, and each is a way this has been got wrong before:
 *
 * 1. **The raw bytes.** The body is signed as XPay sent it. Parsing it and
 *    re-serialising changes key order and spacing, and the signature then
 *    never matches — or, worse, matches something the parser produced rather
 *    than what arrived. The route mounts a raw body parser for this reason.
 * 2. **Constant time.** A plain `===` on the digest leaks, byte by byte,
 *    how much of a guess was right, which is enough to forge a signature
 *    given enough tries. `timingSafeEqual` does not.
 * 3. **The age.** A signature stays valid forever without it, so a delivery
 *    captured once could be replayed any time after. The docs give a
 *    five-minute window, and compare it in *both* directions: a timestamp
 *    far in the future is refused too, which is what stops somebody buying
 *    themselves an indefinite window by sending one dated next year.
 * 4. **Nothing is logged.** Not the secret, not the signature, not the body.
 *    A refusal says which rule failed and no more.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

/** The window the docs give, in seconds, applied in both directions. */
export const TOLERANCE_SECONDS = 300;

export type SignatureRefusal =
  /** No XPay-Signature header at all. */
  | "missing"
  /** There is a header but it is not `t=…,v1=…`. */
  | "malformed"
  /** Outside the five minutes, in either direction. */
  | "stale"
  /** Well-formed, correctly dated, and not signed with our secret. */
  | "mismatch";

export type SignatureCheck = { ok: true } | { ok: false; refusal: SignatureRefusal };

/**
 * Pulls `t` and `v1` out of the header.
 *
 * Tolerant of order and of extra parts, because a provider adding a `v2`
 * alongside `v1` is a normal thing to do and must not break a working
 * endpoint. Intolerant of anything else: a missing part, a `t` that is not a
 * number, or a `v1` that is not hex is malformed, not a mismatch, and saying
 * which is the difference between "your secret is wrong" and "that is not a
 * signature" when somebody is debugging at two in the morning.
 */
function parseHeader(header: string): { t: number; v1: string } | null {
  let t: number | null = null;
  let v1: string | null = null;

  for (const part of header.split(",")) {
    const at = part.indexOf("=");
    if (at === -1) continue;
    const key = part.slice(0, at).trim();
    const value = part.slice(at + 1).trim();

    if (key === "t") {
      // Seconds, not milliseconds, and not "1730000000abc": a loose parse
      // here would accept a timestamp that is partly rubbish and date it by
      // whatever prefix happened to be numeric.
      if (!/^\d+$/.test(value)) return null;
      t = Number(value);
    } else if (key === "v1") {
      if (!/^[0-9a-f]+$/i.test(value)) return null;
      v1 = value.toLowerCase();
    }
  }

  if (t === null || v1 === null) return null;
  return { t, v1 };
}

export type SignatureInput = {
  /** The header exactly as it arrived, or undefined if it did not. */
  header: string | undefined;
  /** The body as bytes. Never a parsed object, never a re-serialised string. */
  body: Buffer;
  /** The endpoint's whsec_ secret. */
  secret: string;
  /** Now, in milliseconds. A parameter so the window itself can be tested. */
  nowMs?: number;
};

export function verifySignature(input: SignatureInput): SignatureCheck {
  if (input.header === undefined || input.header.trim() === "") {
    return { ok: false, refusal: "missing" };
  }

  const parsed = parseHeader(input.header);
  if (parsed === null) return { ok: false, refusal: "malformed" };

  /*
   * The age, before the maths.
   *
   * Cheaper, and it means a flood of old captured deliveries costs an
   * integer comparison each rather than an HMAC each.
   */
  const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - parsed.t) > TOLERANCE_SECONDS) {
    return { ok: false, refusal: "stale" };
  }

  const expected = createHmac("sha256", input.secret)
    .update(`${parsed.t}.`)
    .update(input.body)
    .digest();

  let given: Buffer;
  try {
    given = Buffer.from(parsed.v1, "hex");
  } catch {
    return { ok: false, refusal: "malformed" };
  }

  // `timingSafeEqual` throws on a length mismatch, which would itself be a
  // way to tell one kind of wrong answer from another. Checked first, and a
  // wrong length is simply a mismatch.
  if (given.length !== expected.length) return { ok: false, refusal: "mismatch" };
  if (!timingSafeEqual(given, expected)) return { ok: false, refusal: "mismatch" };

  return { ok: true };
}

/**
 * Signs a body the way XPay would.
 *
 * Here rather than in the tests because the tests must not carry their own
 * idea of the scheme: a bug that made `verifySignature` check something other
 * than `{t}.{body}` would be invisible if the test signed it the same wrong
 * way. One implementation, used by both, so the test proves the real rule.
 *
 * XPay ships no CLI that can trigger or sign an event — their local
 * development page documents tunnels and nothing else — so this is also how a
 * delivery is proved locally without one.
 */
export function signBody(body: Buffer, secret: string, atMs: number = Date.now()): string {
  const t = Math.floor(atMs / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.`).update(body).digest("hex");
  return `t=${t},v1=${v1}`;
}
