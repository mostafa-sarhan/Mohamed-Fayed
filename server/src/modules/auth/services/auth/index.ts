/**
 * What the rest of the server may use from the auth service.
 *
 * Exactly what is imported elsewhere, and nothing more: the controllers, the
 * device service, the admin module and the tests. Anything not listed here is
 * a detail of one of the files beside it, and a new import of one should be a
 * deliberate addition to this list rather than a reach into a folder.
 */
export {
  CONCURRENT_REFRESH_GRACE_MS,
  createSessionRow,
  currentUser,
  endSessionByRefreshToken,
  logout,
  otherActiveSessions,
  refresh,
  rotateRefreshToken,
  sessionEnded,
  startSession,
} from "./sessions.js";
export type { AuthContext, AuthResult, RefreshResult } from "./sessions.js";
export { register } from "./registration.js";
export { login } from "./sign-in.js";
export { signInWithGoogle } from "./google.js";
