import type { RequestHandler } from "express";
import { requireAuth } from "./require-auth.js";

/**
 * Who is calling, if anybody — and no refusal if nobody is.
 *
 * For the handful of routes that answer the same thing to everyone but still
 * want to know: the coupon quote, which a visitor may now ask for before they
 * have an account, and which is counted per student when there is one and per
 * address when there is not.
 *
 * It is `requireAuth` with its refusal swallowed, rather than a second copy of
 * the same checks. That matters more than the few lines it saves: the real
 * work in `requireAuth` is not reading the token but everything after it —
 * the session must be live, it must be a *student* session and not the
 * owner's, the account must not be suspended. A hand-rolled "optional" version
 * is where one of those quietly goes missing, and the way it goes missing is
 * silent, because the route works perfectly either way.
 *
 * Anything `requireAuth` objects to — no cookie, a stale token, a revoked
 * session, a suspended account — simply means "nobody", which is a state this
 * route already handles.
 */
export const optionalAuth: RequestHandler = (req, res, next) => {
  /*
   * `delete` rather than assigning undefined: `exactOptionalPropertyTypes` is
   * on, and it is right to be. A request carrying `auth: undefined` and one
   * carrying no `auth` at all read the same to every `if` in the codebase but
   * are different objects, and the compiler refusing to blur them is what
   * keeps "there is no session" one state rather than two.
   */
  const carryOn = (error?: unknown): void => {
    if (error !== undefined && error !== null) delete req.auth;
    next();
  };

  // `requireAuth` is async; a database failure rejects rather than calling
  // next, so the catch is what stops the request hanging. It cannot double up
  // on `next`: every path inside returns the moment it has called it.
  void Promise.resolve(requireAuth(req, res, carryOn)).catch(() => {
    delete req.auth;
    next();
  });
};
