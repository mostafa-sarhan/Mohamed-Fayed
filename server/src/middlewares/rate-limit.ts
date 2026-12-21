import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, MemoryStore, rateLimit } from "express-rate-limit";
import { AppError } from "../utils/app-error.js";

const WINDOW_MS = 15 * 60 * 1000;

/** Kept so the test run can empty them between cases. */
const stores: MemoryStore[] = [];

type LimiterOptions = {
  limit: number;
  keyGenerator: (req: Request) => string;
};

function makeLimiter({ limit, keyGenerator }: LimiterOptions): RequestHandler {
  const store = new MemoryStore();
  stores.push(store);

  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    store,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator,
    // Through the central error handler, so a 429 has the same body shape as
    // every other failure.
    handler: (_req, _res, next) => {
      next(new AppError(429, "RATE_LIMITED", "Too many attempts. Please try again later."));
    },
  });
}

/**
 * `ipKeyGenerator` masks an IPv6 address down to its /56 block. One address is
 * meaningless on IPv6 — a single machine is routinely handed trillions of them
 * — so counting per address would be no limit at all.
 */
function ipKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? "unknown");
}

/**
 * The email as the body carries it, before validation has run. Normalised the
 * same way the schema will, so "A@b.com" and "a@b.com " share a bucket rather
 * than being two free sets of attempts.
 */
function emailKey(req: Request): string {
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) {
    const email = (body as Record<string, unknown>).email;
    if (typeof email === "string") return email.trim().toLowerCase().slice(0, 254);
  }
  return "";
}

/** New accounts are rare, and this is the expensive one: it writes a user. */
export const registerLimiter = makeLimiter({ limit: 5, keyGenerator: ipKey });

/**
 * Per IP *and* email, so guessing one account's password is capped at five
 * tries however the attacker varies the rest.
 */
export const loginEmailLimiter = makeLimiter({
  limit: 5,
  keyGenerator: (req) => `${ipKey(req)}:${emailKey(req)}`,
});

/**
 * Per IP as well, or the limit above would be sidestepped by spraying one
 * guess across many accounts.
 */
export const loginIpLimiter = makeLimiter({ limit: 20, keyGenerator: ipKey });

/**
 * Google sign-in. Each attempt costs Google a token mint and us a verification
 * against their keys, and nobody presses that button ten times in a quarter of
 * an hour by accident.
 */
export const googleLimiter = makeLimiter({ limit: 10, keyGenerator: ipKey });

/**
 * Looser: a legitimate tab refreshes every fifteen minutes, and several tabs
 * or a reconnecting client can bunch up.
 */
export const refreshLimiter = makeLimiter({ limit: 30, keyGenerator: ipKey });

/**
 * Empties every bucket. For tests only — each case needs to start from a clean
 * count, and they all come from the same loopback address.
 */
export async function resetRateLimits(): Promise<void> {
  await Promise.all(stores.map((store) => store.resetAll()));
}
