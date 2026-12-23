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

    /**
     * Set when the `did` cookie names a device this admin account has signed
     * in from before. The sign-in limiter gives such a device a bucket of
     * its own, so that filling the account's shared bucket cannot keep the
     * owner out of their own dashboard.
     *
     * The hash, not the id: it is only ever used as part of a key, and there
     * is no reason for the raw cookie to travel any further than the lookup.
     */
    knownAdminDeviceHash?: string;
  }
}

export {};
