import { createHash, randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { env } from "../../config/env.js";

/** Short, because a stolen access token cannot be revoked before it expires. */
export const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;

/** Long, because this one can be revoked: it is a row in the database. */
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const signingKey = new TextEncoder().encode(env.JWT_SECRET);

/**
 * Everything the access token carries. Deliberately only these two: role,
 * status and the rest are read from the database on every request, so
 * suspending an account or revoking a session takes effect at once instead of
 * when the token happens to expire.
 */
export type AccessTokenClaims = {
  /** User id. */
  sub: string;
  /** Session id. */
  sid: string;
};

export async function signAccessToken(claims: AccessTokenClaims): Promise<string> {
  return new SignJWT({ sid: claims.sid })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(new Date(Date.now() + ACCESS_TOKEN_TTL_MS))
    .sign(signingKey);
}

/** Null for anything wrong: bad signature, expired, or claims of the wrong shape. */
export async function verifyAccessToken(token: string): Promise<AccessTokenClaims | null> {
  try {
    // Pinning the algorithm is what stops a token that asks to be verified
    // with "none", or with RS256 against a key we never meant as a public one.
    const { payload } = await jwtVerify(token, signingKey, { algorithms: ["HS256"] });
    const { sub, sid } = payload;
    if (typeof sub !== "string" || typeof sid !== "string") return null;
    return { sub, sid };
  } catch {
    return null;
  }
}

export type OpaqueToken = {
  /** Goes to the browser, and is never stored. */
  token: string;
  /** Goes to the database, and never leaves it. */
  hash: string;
};

export type RefreshToken = OpaqueToken;

/**
 * 32 bytes from the CSPRNG. Opaque on purpose — it means nothing without the
 * matching row, so there is nothing in it to tamper with.
 */
export function createOpaqueToken(): OpaqueToken {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashOpaqueToken(token) };
}

/**
 * Plain SHA-256, not argon2: the input is already 32 random bytes, so there is
 * no dictionary to attack and nothing a slow hash would buy. It stops a leaked
 * database from being replayed, which is the point.
 */
export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createRefreshToken(): RefreshToken {
  return createOpaqueToken();
}

export function hashRefreshToken(token: string): string {
  return hashOpaqueToken(token);
}

/* -- the device challenge -------------------------------------------------*/

/**
 * Long enough to read the page and choose; short enough that a token left in
 * a closed tab is no use to anyone later.
 */
export const DEVICE_CHALLENGE_TTL_MS = 5 * 60 * 1000;

/**
 * Marks the token as the one that may resolve a device limit, and nothing
 * else. Without it an access token would be accepted here, which would let
 * anyone already signed in sign another device out.
 */
const DEVICE_CHALLENGE_PURPOSE = "device_challenge";

export type DeviceChallengeClaims = {
  /** User id. */
  sub: string;
  /** The device this challenge was issued to. */
  did: string;
};

/**
 * Proof that someone got as far as the password check on this device.
 *
 * It is not a session: it cannot read anything or act as the user. All it says
 * is "this browser proved it knows the credentials for this account a few
 * minutes ago", which is exactly what choosing a device to sign out requires.
 */
export async function signDeviceChallenge(claims: DeviceChallengeClaims): Promise<string> {
  return new SignJWT({ did: claims.did, purpose: DEVICE_CHALLENGE_PURPOSE })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(new Date(Date.now() + DEVICE_CHALLENGE_TTL_MS))
    .sign(signingKey);
}

/** Null for a bad signature, an expired token, or one meant for another use. */
export async function verifyDeviceChallenge(
  token: string,
): Promise<DeviceChallengeClaims | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey, { algorithms: ["HS256"] });
    const { sub, did, purpose } = payload;
    if (purpose !== DEVICE_CHALLENGE_PURPOSE) return null;
    if (typeof sub !== "string" || typeof did !== "string") return null;
    return { sub, did };
  } catch {
    return null;
  }
}

/* -- the owner's side -----------------------------------------------------*/

/**
 * An admin session's whole life, counted from the sign-in that created it.
 *
 * Absolute, not sliding: a student's session renews as long as they keep
 * using the site, but the dashboard asks for the password and a code again
 * every thirty days whatever happens in between. A session that can be kept
 * alive indefinitely by a background tab is a credential with no expiry.
 */
export const ADMIN_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Long enough to fetch the phone and read a code off it. */
export const ADMIN_CHALLENGE_TTL_MS = 5 * 60 * 1000;

/**
 * Keeps the two kinds of access token apart.
 *
 * The session's `kind` in the database is the check that actually matters, and
 * `requireAdmin` makes it. This claim is the belt to that pair of braces: a
 * student's access token, even one minted a second ago, does not verify here
 * at all, so it never reaches a database lookup to be rejected by.
 */
const ADMIN_ACCESS_PURPOSE = "admin_access";

export async function signAdminAccessToken(claims: AccessTokenClaims): Promise<string> {
  return new SignJWT({ sid: claims.sid, purpose: ADMIN_ACCESS_PURPOSE })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(new Date(Date.now() + ACCESS_TOKEN_TTL_MS))
    .sign(signingKey);
}

/** Null for a bad signature, an expired token, or a student's access token. */
export async function verifyAdminAccessToken(token: string): Promise<AccessTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey, { algorithms: ["HS256"] });
    const { sub, sid, purpose } = payload;
    if (purpose !== ADMIN_ACCESS_PURPOSE) return null;
    if (typeof sub !== "string" || typeof sid !== "string") return null;
    return { sub, sid };
  } catch {
    return null;
  }
}
