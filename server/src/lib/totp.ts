import { generateSecret, generateSync, generateURI, verifySync } from "otplib";
import QRCode from "qrcode";

/**
 * The six digits from the owner's authenticator app.
 *
 * Plain RFC 6238 with the parameters every app assumes: SHA-1, six digits, a
 * thirty-second step. They are spelled out on every call rather than set
 * globally, because a mismatch between what the QR code says and what the
 * server checks is invisible until someone cannot sign in.
 *
 * SHA-1 is not a judgement about SHA-1. TOTP uses it inside HMAC, where its
 * collision weakness does not apply, and Google Authenticator ignores the
 * `algorithm` parameter anyway: picking anything else produces a QR code that
 * scans and then never works.
 */

/** Shown as the account name in the app's list. */
const ISSUER = "Mohamed Fayed";

const PARAMETERS = {
  strategy: "totp",
  algorithm: "sha1",
  digits: 6,
  period: 30,
} as const;

/**
 * One step either side, as the brief asks and as RFC 6238 recommends: phone
 * clocks drift, and a code typed at the twenty-ninth second arrives in the
 * next window.
 *
 * The library takes this in seconds, so one step is 30.
 */
const TOLERANCE_SECONDS = 30;

/** A fresh base32 secret, 20 bytes as the RFC suggests. */
export function createTotpSecret(): string {
  return generateSecret();
}

/** The `otpauth://` URI an authenticator app scans. */
export function otpauthUrl(email: string, secret: string): string {
  return generateURI({ ...PARAMETERS, issuer: ISSUER, label: email, secret });
}

/**
 * The same URI as a PNG data URL.
 *
 * Drawn here rather than in the browser so the secret is never handed to a
 * third-party script, and so the page showing it needs no QR library of its
 * own.
 */
export function qrDataUrl(otpauth: string): Promise<string> {
  return QRCode.toDataURL(otpauth, { margin: 1, width: 240, errorCorrectionLevel: "M" });
}

export type TotpCheck =
  | { valid: true; timeStep: number }
  | { valid: false };

/**
 * Checks a code, refusing any step at or before `afterStep`.
 *
 * That last part is what makes a code single-use. Without it, a code shoulder-
 * surfed or read off a screen stays good for the rest of its thirty seconds
 * and the ±1 window either side — which is ample for someone watching.
 *
 * The caller is expected to store the returned `timeStep` and pass it back as
 * `afterStep` next time.
 */
export function checkTotp(secret: string, code: string, afterStep: number | null): TotpCheck {
  let result;

  try {
    result = verifySync({
      ...PARAMETERS,
      secret,
      token: code,
      epochTolerance: TOLERANCE_SECONDS,
      ...(afterStep === null ? {} : { afterTimeStep: afterStep }),
    });
  } catch {
    // The library throws rather than returning false for a token that is not
    // six digits — an empty string, five digits, a word. Those are wrong
    // codes, not broken servers, and they get the same answer as a wrong code
    // that is the right length. Without this they would be a 500, and a 500
    // is itself an answer: it would say "that was not even the right shape".
    return { valid: false };
  }

  // The library's one `verifySync` covers both TOTP and HOTP, and only the
  // TOTP half of that union carries a time step. We always ask for TOTP, so
  // the narrowing is a formality — but it is the formality that keeps this
  // honest if the strategy above is ever changed.
  if (!result.valid || !("timeStep" in result)) return { valid: false };
  return { valid: true, timeStep: result.timeStep };
}

/** The code the app would be showing now. Used by the tests, not by the app. */
export function currentTotpCode(secret: string, epochSeconds?: number): string {
  return generateSync({
    ...PARAMETERS,
    secret,
    ...(epochSeconds === undefined ? {} : { epoch: epochSeconds }),
  });
}
