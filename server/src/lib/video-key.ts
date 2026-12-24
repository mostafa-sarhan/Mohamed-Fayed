import { env } from "../config/env.js";
import { openUnder, sealUnder } from "./secret-box.js";

/**
 * A lesson video's own AES key, sealed for the database — under
 * VIDEO_ENC_KEY, which is the key that exists for exactly this.
 *
 * Every segment of a lesson is encrypted with a random AES-128 key of its
 * own, and that key is the one value the server must be able to read back,
 * so it is sealed rather than hashed. Which key seals it matters more than
 * it looks. The two secrets protect different things for different lengths
 * of time: TOTP_ENC_KEY can be rotated in an afternoon by re-enrolling one
 * authenticator app, while this one is the only thing between a database
 * dump and every video on the site. Sealing videos with the TOTP key — which
 * is what was happening — means the cheap rotation can never be done without
 * the expensive one, and the expensive one had silently never been used at
 * all.
 *
 * The marker in front says which key opened a row, so the two can be told
 * apart by looking:
 *
 * - **`vk1`** — sealed with VIDEO_ENC_KEY. Every video from now on.
 * - **`v1`** — sealed with TOTP_ENC_KEY, before this file existed. These
 *   still open, because a video that stopped playing would be a worse bug
 *   than the one being fixed. `npm run video:reseal` moves them across.
 *
 * Neither key is ever written to the database, logged, or sent anywhere.
 */

/** Sealed with VIDEO_ENC_KEY. */
export const VIDEO_SEAL_VERSION = "vk1";

/** Sealed with TOTP_ENC_KEY, before the two were told apart. */
export const LEGACY_SEAL_VERSION = "v1";

function videoKey(): Buffer {
  return Buffer.from(env.VIDEO_ENC_KEY, "base64");
}

function legacyKey(): Buffer {
  return Buffer.from(env.TOTP_ENC_KEY, "base64");
}

/** True for a row written before VIDEO_ENC_KEY was used — see `openVideoKey`. */
export function isLegacySealedVideoKey(sealed: string): boolean {
  return sealed.startsWith(`${LEGACY_SEAL_VERSION}.`);
}

/** Seals a video's key for storage. Always `vk1`: nothing new is written `v1`. */
export function sealVideoKey(plainBase64: string): string {
  return sealUnder(videoKey(), VIDEO_SEAL_VERSION, plainBase64);
}

/**
 * Opens a video's key, whichever of the two it was sealed with.
 *
 * The marker chooses the key rather than both being tried in turn: trying
 * the other one after a failure would turn "this row was edited" into "this
 * row is old", and those are not the same answer.
 */
export function openVideoKey(sealed: string): string {
  return isLegacySealedVideoKey(sealed)
    ? openUnder(legacyKey(), LEGACY_SEAL_VERSION, sealed)
    : openUnder(videoKey(), VIDEO_SEAL_VERSION, sealed);
}
