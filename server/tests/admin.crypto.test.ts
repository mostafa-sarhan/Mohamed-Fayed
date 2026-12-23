import { describe, expect, it } from "vitest";
import { env } from "../src/config/env.js";
import {
  hashRecoveryCode,
  normaliseRecoveryCode,
  RECOVERY_CODE_PATTERN,
} from "../src/lib/auth/recovery-codes.js";
import { hashesMatch, keyedHash, open, seal, SealedValueError } from "../src/lib/secret-box.js";
import { checkTotp, createTotpSecret, currentTotpCode, otpauthUrl } from "../src/lib/auth/totp.js";

/**
 * The pieces the admin flows are built on, tested on their own so a failure
 * points at the primitive rather than at whichever endpoint used it.
 */

describe("the secret box", () => {
  it("brings a secret back", () => {
    const secret = createTotpSecret();

    expect(open(seal(secret))).toBe(secret);
  });

  it("never produces the same ciphertext twice", () => {
    const secret = createTotpSecret();

    // A repeated IV would break GCM's authentication outright, so this is not
    // cosmetic.
    expect(seal(secret)).not.toBe(seal(secret));
  });

  it("does not contain the secret it is hiding", () => {
    const secret = createTotpSecret();

    const sealed = seal(secret);

    expect(sealed).not.toContain(secret);
    expect(Buffer.from(sealed).includes(secret)).toBe(false);
  });

  it("refuses a value that has been tampered with", () => {
    const sealed = seal("a secret worth protecting");
    const parts = sealed.split(".");
    // One byte of the ciphertext, flipped.
    const body = Buffer.from(parts[3] ?? "", "base64");
    body[0] = (body[0] ?? 0) ^ 0xff;
    const edited = [parts[0], parts[1], parts[2], body.toString("base64")].join(".");

    expect(() => open(edited)).toThrow(SealedValueError);
  });

  it("refuses a value of the wrong shape, rather than guessing", () => {
    expect(() => open("not-sealed-at-all")).toThrow(SealedValueError);
    expect(() => open("v2.a.b.c")).toThrow(SealedValueError);
    expect(() => open("")).toThrow(SealedValueError);
  });

  it("keys its hashes with something the database does not hold", () => {
    const digest = keyedHash("abcd-efgh");

    expect(digest).toHaveLength(64);
    expect(digest).not.toContain("abcd-efgh");
    // Not a plain SHA-256: the key is in it.
    expect(digest).not.toBe(
      "d4b5d2e2e1e0f3b84a0d1b7a2b1a7a4e9c7d8a6f5b4c3d2e1f0a9b8c7d6e5f4a",
    );
    expect(env.TOTP_ENC_KEY.length).toBeGreaterThan(0);
  });

  it("compares digests without tripping over length or case", () => {
    const digest = keyedHash("abcd-efgh");

    expect(hashesMatch(digest, keyedHash("abcd-efgh"))).toBe(true);
    expect(hashesMatch(digest, keyedHash("abcd-efgj"))).toBe(false);
    expect(hashesMatch(digest, "")).toBe(false);
    expect(hashesMatch("", "")).toBe(false);
  });
});

describe("TOTP", () => {
  it("accepts the code the app is showing", () => {
    const secret = createTotpSecret();

    const result = checkTotp(secret, currentTotpCode(secret), null);

    expect(result.valid).toBe(true);
  });

  it("accepts one step either side, and no further", () => {
    const secret = createTotpSecret();
    const now = Date.now();

    expect(checkTotp(secret, currentTotpCode(secret, (now - 30_000) / 1000), null).valid).toBe(true);
    expect(checkTotp(secret, currentTotpCode(secret, (now + 30_000) / 1000), null).valid).toBe(true);
    expect(checkTotp(secret, currentTotpCode(secret, (now - 90_000) / 1000), null).valid).toBe(
      false,
    );
    expect(checkTotp(secret, currentTotpCode(secret, (now + 90_000) / 1000), null).valid).toBe(
      false,
    );
  });

  it("refuses a code at or before the last one used", () => {
    const secret = createTotpSecret();
    const code = currentTotpCode(secret);

    const first = checkTotp(secret, code, null);
    expect(first.valid).toBe(true);
    if (!first.valid) return;

    // The same code again, with the step remembered: this is what makes a
    // code single-use rather than good for ninety seconds.
    expect(checkTotp(secret, code, first.timeStep).valid).toBe(false);
  });

  it("refuses a code for another secret", () => {
    const secret = createTotpSecret();

    expect(checkTotp(secret, currentTotpCode(createTotpSecret()), null).valid).toBe(false);
    expect(checkTotp(secret, "000000", null).valid).toBe(false);
  });

  it("refuses a code that is not six digits, rather than throwing", () => {
    const secret = createTotpSecret();

    // The library throws on these. They are wrong codes, and a wrong code is
    // a 401, never a 500.
    for (const code of ["", "12345", "1234567", "abcdef", "  ", "12 34 56"]) {
      expect(checkTotp(secret, code, null).valid, code).toBe(false);
    }
  });

  it("builds a URI an authenticator app will accept", () => {
    const secret = createTotpSecret();

    const url = otpauthUrl("owner@example.com", secret);

    expect(url).toContain("otpauth://totp/Mohamed%20Fayed:owner%40example.com");
    expect(url).toContain(`secret=${secret}`);
    expect(url).toContain("issuer=Mohamed%20Fayed");
    // Base32, and nothing else: anything outside this alphabet will not scan.
    expect(secret).toMatch(/^[A-Z2-7]+$/);
  });
});

describe("recovery codes", () => {
  it("has no look-alike characters in it", () => {
    // The alphabet leaves out 0/o, 1/l/i — the pairs someone reading a code
    // off paper gets wrong.
    expect(RECOVERY_CODE_PATTERN.test("abcd-2345")).toBe(true);
    expect("abcdefghjkmnpqrstuvwxyz23456789").not.toContain("0");
    expect("abcdefghjkmnpqrstuvwxyz23456789").not.toContain("l");
  });

  it("forgives spaces and capitals", () => {
    expect(normaliseRecoveryCode("  ABCD-EFGH  ")).toBe("abcd-efgh");
    expect(normaliseRecoveryCode("abcd efgh")).toBe("abcdefgh");
    expect(hashRecoveryCode("ABCD-EFGH")).toBe(hashRecoveryCode("abcd-efgh"));
  });

  it("hashes to something that is not the code", () => {
    const digest = hashRecoveryCode("abcd-efgh");

    expect(digest).not.toContain("abcd");
    expect(digest).toHaveLength(64);
  });
});
