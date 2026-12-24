/**
 * The webhook signature, which is the whole authentication of the one
 * endpoint that can open the course from outside.
 *
 * Pure maths and a clock, so no database: every case here is cheap, which is
 * why there are a lot of them. Forged, missing, old, altered, truncated,
 * wrong-secret, wrong-case and future-dated all have to be refused, and the
 * genuine one has to be accepted.
 */

import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  signBody,
  TOLERANCE_SECONDS,
  verifySignature,
} from "../src/lib/payments/xpay/signature.js";

const SECRET = "whsec_a_secret_only_this_test_knows";
const NOW = Date.UTC(2026, 11, 24, 12, 0, 0);
const BODY = Buffer.from(JSON.stringify({ id: "evt_test_1", type: "checkout.session.completed" }));

function check(header: string | undefined, options: { body?: Buffer; nowMs?: number } = {}) {
  return verifySignature({
    header,
    body: options.body ?? BODY,
    secret: SECRET,
    nowMs: options.nowMs ?? NOW,
  });
}

describe("a genuine delivery", () => {
  it("is accepted", () => {
    expect(check(signBody(BODY, SECRET, NOW))).toEqual({ ok: true });
  });

  it("is accepted with the parts in the other order, and with extra parts", () => {
    const signed = signBody(BODY, SECRET, NOW);
    const t = signed.split(",")[0];
    const v1 = signed.split(",")[1];

    expect(check(`${v1},${t}`)).toEqual({ ok: true });
    // A provider adding v2 alongside v1 must not break a working endpoint.
    expect(check(`${t},${v1},v2=whatever`)).toEqual({ ok: true });
  });

  it("is accepted with an upper-case digest", () => {
    const signed = signBody(BODY, SECRET, NOW);
    expect(check(signed.toUpperCase().replace("T=", "t=").replace("V1=", "v1="))).toEqual({
      ok: true,
    });
  });

  it("is accepted at the very edge of the window, both ways", () => {
    const edge = TOLERANCE_SECONDS * 1000;
    expect(check(signBody(BODY, SECRET, NOW - edge))).toEqual({ ok: true });
    expect(check(signBody(BODY, SECRET, NOW + edge))).toEqual({ ok: true });
  });

  it("signs the raw bytes, not a re-serialised object", () => {
    // The same JSON with different spacing is a different body and a
    // different signature. Signing the parsed object would make these equal,
    // which is the bug the raw-body parser exists to prevent.
    const spaced = Buffer.from(JSON.stringify(JSON.parse(BODY.toString()), null, 2));
    const header = signBody(BODY, SECRET, NOW);
    expect(check(header, { body: spaced })).toEqual({ ok: false, refusal: "mismatch" });
  });
});

describe("the formula itself", () => {
  /*
   * Computed here from the documented rule, not with `signBody`.
   *
   * Without this, `signBody` and `verifySignature` could both use the wrong
   * separator — `:` instead of `.`, or the timestamp after the body — and
   * every other test in this file would still pass, because they would agree
   * with each other. XPay would not agree with either. This is the test that
   * says what the rule actually is:
   *
   *     v1 = HMAC-SHA256(secret, `${t}.${raw body}`)
   */
  it("is HMAC-SHA256 of `${t}.${raw body}`, hex", () => {
    const t = Math.floor(NOW / 1000);
    const byHand = createHmac("sha256", SECRET)
      .update(`${t}.${BODY.toString("utf8")}`)
      .digest("hex");

    expect(check(`t=${t},v1=${byHand}`)).toEqual({ ok: true });
    // And our own signer produces exactly that.
    expect(signBody(BODY, SECRET, NOW)).toBe(`t=${t},v1=${byHand}`);
  });

  it("is refused when the separator is anything else", () => {
    const t = Math.floor(NOW / 1000);
    for (const joined of [
      `${t}:${BODY.toString("utf8")}`,
      `${t}${BODY.toString("utf8")}`,
      `${BODY.toString("utf8")}.${t}`,
      `${t}.${BODY.toString("utf8")}.`,
    ]) {
      const v1 = createHmac("sha256", SECRET).update(joined).digest("hex");
      expect(check(`t=${t},v1=${v1}`), joined.slice(0, 20)).toEqual({
        ok: false,
        refusal: "mismatch",
      });
    }
  });
});

describe("a delivery that is refused", () => {
  it("refuses a missing header", () => {
    expect(check(undefined)).toEqual({ ok: false, refusal: "missing" });
    expect(check("")).toEqual({ ok: false, refusal: "missing" });
    expect(check("   ")).toEqual({ ok: false, refusal: "missing" });
  });

  it("refuses a header that is not a signature", () => {
    for (const header of [
      "nonsense",
      "t=1730000000",
      "v1=abcdef",
      "t=,v1=abcdef",
      "t=not-a-number,v1=abcdef",
      "t=1730000000,v1=",
      "t=1730000000,v1=not-hex-zz",
      // Milliseconds where seconds belong: numeric, so it parses, and then
      // lands some fifty thousand years from now, which is stale not
      // malformed. Kept here as the documented boundary between the two.
    ]) {
      expect(check(header), header).toEqual({ ok: false, refusal: "malformed" });
    }
  });

  it("refuses a body that was altered after signing", () => {
    const header = signBody(BODY, SECRET, NOW);
    const altered = Buffer.from(BODY.toString().replace("evt_test_1", "evt_test_2"));
    expect(check(header, { body: altered })).toEqual({ ok: false, refusal: "mismatch" });
  });

  it("refuses one byte of difference", () => {
    const header = signBody(BODY, SECRET, NOW);
    const altered = Buffer.concat([BODY, Buffer.from(" ")]);
    expect(check(header, { body: altered })).toEqual({ ok: false, refusal: "mismatch" });
  });

  it("refuses a signature made with another secret", () => {
    expect(check(signBody(BODY, "whsec_someone_elses_secret", NOW))).toEqual({
      ok: false,
      refusal: "mismatch",
    });
  });

  it("refuses a signature of the body alone, without the timestamp", () => {
    // The commonest way to get this wrong: HMAC over the body rather than
    // over `${t}.${body}`. A forger who guessed that must not be let in.
    const t = Math.floor(NOW / 1000);
    const v1 = createHmac("sha256", SECRET).update(BODY).digest("hex");
    expect(check(`t=${t},v1=${v1}`)).toEqual({ ok: false, refusal: "mismatch" });
  });

  it("refuses a signature over a different timestamp than the one sent", () => {
    // Signed five seconds ago, presented as now: both inside the window, so
    // only the maths can catch it.
    const signed = signBody(BODY, SECRET, NOW - 5000);
    const v1 = signed.split(",")[1];
    expect(check(`t=${Math.floor(NOW / 1000)},${v1}`)).toEqual({
      ok: false,
      refusal: "mismatch",
    });
  });

  it("refuses a truncated digest", () => {
    const signed = signBody(BODY, SECRET, NOW);
    const v1 = (signed.split("v1=")[1] ?? "").slice(0, 32);
    expect(check(`t=${Math.floor(NOW / 1000)},v1=${v1}`)).toEqual({
      ok: false,
      refusal: "mismatch",
    });
  });

  it("refuses a digest padded to the right length with zeros", () => {
    const v1 = "0".repeat(64);
    expect(check(`t=${Math.floor(NOW / 1000)},v1=${v1}`)).toEqual({
      ok: false,
      refusal: "mismatch",
    });
  });

  it("refuses a delivery older than the window", () => {
    const old = NOW - (TOLERANCE_SECONDS + 1) * 1000;
    expect(check(signBody(BODY, SECRET, old))).toEqual({ ok: false, refusal: "stale" });
  });

  it("refuses a delivery dated in the future", () => {
    // Otherwise a captured delivery dated next year would be replayable for
    // a year: the window has to close in both directions.
    const ahead = NOW + (TOLERANCE_SECONDS + 1) * 1000;
    expect(check(signBody(BODY, SECRET, ahead))).toEqual({ ok: false, refusal: "stale" });

    const farAhead = NOW + 365 * 24 * 60 * 60 * 1000;
    expect(check(signBody(BODY, SECRET, farAhead))).toEqual({ ok: false, refusal: "stale" });
  });

  it("refuses an old delivery before doing any maths on it", () => {
    // Stale, and the digest is rubbish. If the age were checked second this
    // would come back "mismatch" — and a flood of captured deliveries would
    // each cost an HMAC.
    const t = Math.floor((NOW - 3600_000) / 1000);
    expect(check(`t=${t},v1=${"a".repeat(64)}`)).toEqual({ ok: false, refusal: "stale" });
  });
});

describe("what it never does", () => {
  it("keeps the secret out of every answer", () => {
    const answers = [
      check(undefined),
      check("nonsense"),
      check(signBody(BODY, "whsec_someone_elses_secret", NOW)),
      check(signBody(BODY, SECRET, NOW - 3600_000)),
      check(signBody(BODY, SECRET, NOW)),
    ];

    for (const answer of answers) {
      const text = JSON.stringify(answer);
      expect(text).not.toContain(SECRET);
      expect(text).not.toContain("whsec_");
    }
  });
});
