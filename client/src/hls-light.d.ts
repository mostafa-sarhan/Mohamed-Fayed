/**
 * Types for hls.js's light entry point.
 *
 * The package ships one set of declarations and an exports map that names
 * types for `hls.js` but not for `hls.js/light`, so importing the light build
 * gives `any` — which in this codebase would quietly undo the error handling
 * in `features/learn/use-hls.ts`, where the whole point is that hls.js's
 * error kinds are compared against its enum rather than against strings.
 *
 * The light build's API is the full one minus the features it leaves out, so
 * the full declarations describe it correctly for everything this site uses.
 *
 * **The gap, stated plainly:** these types will also happily accept the parts
 * the light build does not have — `subtitleTracks`, `audioTracks`, EME and
 * CMCD config, interstitials. Nothing here touches any of them, and nothing
 * should: the encoder writes H.264 and AAC, there is no <track> and no second
 * audio track anywhere, and the encryption is AES-128 clear-key, which hls.js
 * decrypts itself. If one of those is ever wanted, the import goes back to
 * "hls.js" and this file goes away — it will not fail the typecheck first.
 */
declare module "hls.js/light" {
  export * from "hls.js";
  export { default } from "hls.js";
}
