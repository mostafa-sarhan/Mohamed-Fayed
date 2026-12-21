import { createHash, randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { env } from "../config/env.js";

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

export type RefreshToken = {
  /** Goes to the browser, and is never stored. */
  token: string;
  /** Goes to the database, and never leaves it. */
  hash: string;
};

/**
 * 32 bytes from the CSPRNG. Opaque on purpose — it means nothing without the
 * matching row, so there is nothing in it to tamper with.
 */
export function createRefreshToken(): RefreshToken {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashRefreshToken(token) };
}

/**
 * Plain SHA-256, not argon2: the input is already 32 random bytes, so there is
 * no dictionary to attack and nothing a slow hash would buy. It stops a leaked
 * database from being replayed, which is the point.
 */
export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
