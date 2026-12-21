declare module "express-serve-static-core" {
  interface Request {
    /**
     * Who or what a rate limiter should count this request against: a session
     * id on /auth/refresh, a user id on /auth/devices/resolve.
     *
     * Set by a small middleware in front of the limiter rather than by the
     * limiter's own key function, so the lookup happens once per request and
     * so the cheap per-IP flood guard can run before it.
     */
    rateSubject?: string;
  }
}

export {};
