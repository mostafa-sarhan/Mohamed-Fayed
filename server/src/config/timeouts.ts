/**
 * How long a request may take, in one place.
 *
 * Exported as named constants rather than written into `server.ts` so the
 * tests can stand a real server up with the same shape and far smaller
 * numbers: a test that waits an hour to prove an hour-long timeout works is
 * a test nobody runs.
 */

/** A whole request, body included. Sized for a lesson video, not an API call. */
export const VIDEO_REQUEST_TIMEOUT_MS = 60 * 60 * 1000;

/** Headers only. A browser sends them at once; anything slower is not one. */
export const HEADERS_TIMEOUT_MS = 60 * 1000;

/** No bytes in either direction for this long and the socket goes. */
export const SOCKET_IDLE_TIMEOUT_MS = 2 * 60 * 1000;

/**
 * How long an idle keep-alive connection is held open.
 *
 * Shorter than the idle timeout on purpose: a connection between requests is
 * cheap to re-establish and expensive to leak.
 */
export const KEEP_ALIVE_TIMEOUT_MS = 65 * 1000;
