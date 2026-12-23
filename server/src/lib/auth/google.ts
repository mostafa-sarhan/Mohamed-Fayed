import { OAuth2Client } from "google-auth-library";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/app-error.js";

/**
 * What the server is willing to believe about someone after Google has
 * vouched for them. Deliberately small: a claim not listed here is not read,
 * so a change at Google's end cannot quietly widen what we trust.
 */
export type GoogleIdentity = {
  /** Google's stable per-account id. The only safe key to link on. */
  sub: string;
  email: string;
  name: string | null;
  picture: string | null;
};

/**
 * The seam the tests replace.
 *
 * Verification needs Google's live signing keys and a token signed by them,
 * which no test can produce. Everything interesting about this endpoint —
 * linking, takeover, suspension, registration rules — happens *after*
 * verification, so the tests swap this out and exercise all of it.
 */
export type GoogleVerifier = {
  verify(credential: string): Promise<GoogleIdentity>;
};

/**
 * One answer for every way a credential can be unacceptable.
 *
 * Expired, forged, meant for another app, an unverified email, the owner's
 * account: all the same. Anything more specific would say whether a given
 * Google account is known here, and that is not a question this endpoint
 * answers.
 */
export function googleTokenInvalid(): AppError {
  return new AppError(401, "GOOGLE_TOKEN_INVALID", "That Google sign-in could not be used.");
}

/** Google's own issuer values. A token from anywhere else is not Google's. */
const ISSUERS = ["accounts.google.com", "https://accounts.google.com"];

function realVerifier(): GoogleVerifier {
  const client = new OAuth2Client(env.GOOGLE_CLIENT_ID);

  return {
    async verify(credential) {
      // Checks the signature against Google's published keys, that the
      // audience is this app, and that the token has not expired.
      const ticket = await client.verifyIdToken({
        idToken: credential,
        audience: env.GOOGLE_CLIENT_ID,
      });

      const payload = ticket.getPayload();
      if (!payload) throw googleTokenInvalid();

      // The library checks the issuer too; asserting it here means the rule
      // survives a library default changing underneath us.
      if (!ISSUERS.includes(payload.iss)) throw googleTokenInvalid();

      // An unverified address is just a string someone typed. Accepting one
      // would let anybody claim any email they have not proven.
      if (!payload.email || payload.email_verified !== true) throw googleTokenInvalid();

      return {
        sub: payload.sub,
        email: payload.email,
        name: payload.name ?? null,
        picture: payload.picture ?? null,
      };
    },
  };
}

let verifier: GoogleVerifier | null = null;

/** Replaces the verifier. Tests only; pass null to put the real one back. */
export function setGoogleVerifier(next: GoogleVerifier | null): void {
  verifier = next;
}

/**
 * Verifies a credential, turning every failure into the same 401.
 *
 * The credential itself is never logged or attached to an error: it is a
 * bearer token until it expires, and a log line holding one is a credential
 * in a log file.
 */
export async function verifyGoogleCredential(credential: string): Promise<GoogleIdentity> {
  verifier ??= realVerifier();

  try {
    return await verifier.verify(credential);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw googleTokenInvalid();
  }
}
