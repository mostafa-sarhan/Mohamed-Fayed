import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, MemoryStore, rateLimit } from "express-rate-limit";
import { hashEmailToken } from "../lib/auth/email-tokens.js";
import { AppError } from "../utils/app-error.js";
import "../types/request-subject.js";

const MINUTE = 60 * 1000;
const QUARTER_HOUR = 15 * MINUTE;
const HOUR = 60 * MINUTE;

/**
 * Every rate limit in the application, and why each is keyed the way it is.
 *
 * The thing that shapes all of it: most of our students are on Egyptian mobile
 * networks, which put thousands of subscribers behind a handful of public
 * addresses (CGNAT). An IP is therefore not a person. A limit tight enough to
 * stop one abuser, counted per IP, locks out a whole carrier — so anything
 * tight is keyed on the account, the session or the address being targeted,
 * and the per-IP numbers are set high enough that only a flood reaches them.
 *
 * The rule of thumb for the per-IP guards: "how many of these could a few
 * thousand ordinary people behind one carrier NAT do in this window?", then
 * leave room above it.
 */
export const RATE_LIMITS = {
  /**
   * Per IP. A flood guard only: signing up is rare, but a whole carrier's
   * worth of new students in an hour is perfectly possible after a launch.
   */
  registerPerIp: { limit: 30, windowMs: HOUR },

  /**
   * Starting a payment, per account.
   *
   * Low, because each attempt costs a real request to XPay and takes a
   * launch place for half an hour. Not *too* low: pressing the button again
   * after a failure is the normal thing to do, and the first few presses
   * return the same session rather than making new ones.
   */
  checkoutStartPerUser: { limit: 10, windowMs: HOUR },

  /**
   * The webhook, per address.
   *
   * Its own limit, nothing to do with the student ones: the caller is XPay,
   * and XPay legitimately sends thirteen retries of each event plus every
   * event of every payment. Generous enough never to refuse real traffic,
   * and still a ceiling on somebody firing forged bodies at the endpoint to
   * make the server compute HMACs all day.
   */
  webhookPerIp: { limit: 600, windowMs: 5 * 60 * 1000 },

  /**
   * Per email address, everywhere. This is the one that matters: it caps how
   * often anyone can hammer sign-up for one address, and the address is the
   * thing being attacked, not the network it came from.
   */
  registerPerEmail: { limit: 5, windowMs: HOUR },

  /**
   * Per IP *and* email. Password guessing is per account, so this is the real
   * limit: five tries at one account from one place, however the attacker
   * varies everything else.
   */
  loginPerIpEmail: { limit: 5, windowMs: QUARTER_HOUR },

  /**
   * Per IP. Only stops spraying one guess across many accounts. High, because
   * an ordinary afternoon behind one carrier NAT is plenty of sign-ins and
   * none of them should feel this.
   */
  loginPerIp: { limit: 100, windowMs: QUARTER_HOUR },

  /**
   * Per IP. Each attempt costs a verification against Google's keys, and no
   * one person presses the button often — but a shared address will see many
   * people press it.
   */
  googlePerIp: { limit: 60, windowMs: QUARTER_HOUR },

  /**
   * The video key, per student.
   *
   * This is the one request in the player that hands over a secret, so it is
   * the one worth counting. The number has to clear honest watching by a
   * wide margin: a player fetches the key once per lesson and again after a
   * quality change or a long stall, so a student working through a module —
   * eight lessons, a few re-watches, a couple of reloads — might legitimately
   * ask thirty times in a quarter of an hour. A hundred is far above that and
   * still far below what it would take to harvest a course's keys quickly.
   *
   * Per student rather than per IP, deliberately. A classroom or an office
   * behind one address is many honest students; one account asking from
   * everywhere is one person sharing what they bought.
   */
  videoKeyPerUser: { limit: 100, windowMs: QUARTER_HOUR },

  /**
   * The free lesson's key, per address.
   *
   * Nobody has signed in on the course page, so the address is the only
   * subject there is — and on Egyptian mobile networks an address is a
   * carrier, not a person. The number therefore answers "is something
   * flooding us", not "is this one visitor greedy": three free lessons, a
   * key apiece, a few re-watches and a reload or two is perhaps a dozen
   * requests per visitor, so six hundred leaves room for fifty people
   * watching at once behind one NAT and still stops a script walking the
   * course.
   */
  freeVideoKeyPerIp: { limit: 600, windowMs: QUARTER_HOUR },

  /**
   * Per user. A student checks a coupon a handful of times; thirty in a
   * quarter of an hour is somebody working through a list of guesses. The
   * answer is the same for every code that does not work, so there is
   * nothing to learn from one try — this is what stops ten thousand of them.
   */
  checkoutQuotePerUser: { limit: 30, windowMs: QUARTER_HOUR },

  /**
   * Coupon guesses from somebody with no account.
   *
   * A visitor may now try a code before signing up, which is the right thing
   * for them and a new thing to guard: there is no account to spend, so the
   * per-user limit above never applies. Counted per address instead, and set
   * for a shared one — a carrier NAT carries thousands of people, any number
   * of whom may be typing the code from a story on the same evening. Two
   * hundred in a quarter of an hour is far above that and far below what
   * mapping the coupon table would take, especially as every failure answers
   * exactly the same thing.
   */
  checkoutQuotePerIp: { limit: 200, windowMs: QUARTER_HOUR },

  /**
   * Per session. A tab refreshes about every fifteen minutes; several tabs or
   * a reconnecting client can bunch up, and thirty leaves room for that while
   * still catching a client stuck in a loop.
   *
   * Keyed on the session id rather than the refresh token, because the token
   * rotates on every successful refresh — a token key would hand a runaway
   * client a fresh bucket each time round the loop.
   */
  refreshPerSession: { limit: 30, windowMs: QUARTER_HOUR },

  /**
   * Per IP. Deliberately far above anything real: this is what used to sign
   * students out mid-lesson. One carrier NAT can easily carry hundreds of
   * honest refreshes in a quarter of an hour, so this number only answers
   * "is something flooding us".
   */
  refreshPerIp: { limit: 600, windowMs: QUARTER_HOUR },

  /**
   * Per user, taken from the device challenge. Low on purpose: each success
   * costs that account a seven-day cooldown anyway, so ten is far more than
   * anyone needs and well short of useful grinding.
   */
  deviceResolvePerUser: { limit: 10, windowMs: QUARTER_HOUR },

  /** Per IP. The flood guard behind it; shared addresses are the norm. */
  deviceResolvePerIp: { limit: 60, windowMs: QUARTER_HOUR },

  /**
   * Per email address, for "forgot password". Keyed on the address because
   * that is whose inbox would be flooded — and because the endpoint answers
   * the same whether or not an account exists, so there is nothing else about
   * the request to key on.
   *
   * Five an hour is far more than anyone needs and well short of a nuisance.
   */
  emailSendPerEmail: { limit: 5, windowMs: HOUR },

  /** Per IP. The flood guard behind it; shared addresses are the norm. */
  emailSendPerIp: { limit: 100, windowMs: HOUR },

  /**
   * Per user, for "resend confirmation link". Tighter than the reset limit
   * because the person pressing it is signed in and can see the bar telling
   * them one was already sent: three in an hour covers a message that landed
   * in spam and one honest mistake.
   */
  resendVerificationPerUser: { limit: 3, windowMs: HOUR },

  /**
   * Per user, for correcting an unconfirmed address. It checks a password, so
   * it is as tight as signing in; it also sends a letter to an address the
   * person types, which `emailSendPerEmail` counts beside it.
   */
  changeEmailPerUser: { limit: 5, windowMs: QUARTER_HOUR },

  /**
   * Per IP, for spending a reset token. Not about guessing — a token is 32
   * random bytes and nobody is finding one — but about argon2: every attempt
   * hashes a password, which costs 19 MiB and ~50 ms whatever the token turns
   * out to be. Without this, a few hundred requests with made-up tokens is a
   * memory-exhaustion attack with no account involved at all.
   */
  passwordResetPerIp: { limit: 60, windowMs: HOUR },

  /* -- the owner's two-step sign-in -------------------------------------- */

  /**
   * Per account, and separately per device the account already knows. Five
   * password tries a quarter-hour is the right number for a password nobody
   * should be guessing.
   *
   * Why the second bucket: there is exactly one admin account and its
   * address is on the website, so a limit keyed on the address alone is a
   * lockout tool. Anyone willing to send five wrong passwords every fifteen
   * minutes could keep the owner out of their own dashboard indefinitely —
   * and from any address, so the per-IP limit above does not help.
   *
   * A device the account has signed in from before — a row in
   * `AdminKnownDevice`, written only after a sign-in that succeeded — gets
   * its own bucket of the same size. The `did` cookie is no credential and
   * buys nothing by itself: forging one, or arriving with a fresh one, falls
   * back to the account's shared bucket. So the owner's own laptop keeps
   * working while a stranger's guessing is still counted and still stopped
   * at five.
   *
   * Note what this does *not* key on: the IP. Locking the dashboard to an
   * address would be no protection (an attacker changes address) and real
   * harm (the owner's mobile address changes under them mid-trip).
   */
  adminLoginPerAccount: { limit: 5, windowMs: QUARTER_HOUR },

  /** Per IP. The flood guard, nothing more. */
  adminLoginPerIp: { limit: 60, windowMs: QUARTER_HOUR },

  /**
   * Per account, on top of the five attempts a single challenge allows.
   *
   * The per-challenge count stops one stolen password being used to guess at
   * codes; this stops the same attacker starting a fresh challenge each time
   * to get five more. Ten in a quarter-hour still leaves the owner room to
   * fumble a code, start again, and fumble it once more.
   */
  adminVerifyPerAccount: { limit: 10, windowMs: QUARTER_HOUR },

  /** Per IP, in front of the verify endpoint. A flood guard. */
  adminVerifyPerIp: { limit: 60, windowMs: QUARTER_HOUR },

  /**
   * Per setup token. The link is used several times legitimately — check,
   * password, QR code, confirm, and a retyped code or two — so this is set
   * well above a careful run and only catches something hammering it.
   */
  adminSetupPerToken: { limit: 30, windowMs: HOUR },

  /** Per IP, in front of the setup endpoints. A flood guard. */
  adminSetupPerIp: { limit: 60, windowMs: HOUR },

  // One more limit belongs with these and is deliberately not here: the five
  // wrong codes allowed across the signed-in account routes. It counts
  // failures rather than requests, has to survive a restart, and locks rather
  // than merely refusing, so it lives in the database — see
  // ACCOUNT_CODE_ATTEMPTS in src/modules/admin/services/admin.service.ts.
} as const;

/** Kept so the test run can empty them between cases. */
const stores: MemoryStore[] = [];

type LimitRule = { limit: number; windowMs: number };

/**
 * Builds a limiter from a rule and a key.
 *
 * A key of undefined means "this limiter has nothing to say about this
 * request" and the request passes untouched — a refresh with no recognisable
 * session, say, which the per-IP guard in front is there to catch.
 */
function makeLimiter(rule: LimitRule, key: (req: Request) => string | undefined): RequestHandler {
  const store = new MemoryStore();
  stores.push(store);

  return rateLimit({
    windowMs: rule.windowMs,
    limit: rule.limit,
    store,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (req) => key(req) === undefined,
    keyGenerator: (req) => key(req) ?? "",
    // Through the central error handler, so a 429 has the same body shape as
    // every other failure.
    handler: (_req, _res, next) => {
      next(new AppError(429, "RATE_LIMITED", "Too many attempts. Please try again later."));
    },
  });
}

/* -- the keys ------------------------------------------------------------- */

/**
 * `ipKeyGenerator` masks an IPv6 address down to its /56 block. One address is
 * meaningless on IPv6 — a single machine is routinely handed trillions of them
 * — so counting per address would be no limit at all.
 *
 * What `req.ip` actually is depends on `trust proxy`; see TRUST_PROXY in
 * .env.example. Set that wrongly and every per-IP number here is either
 * forgeable or counts the proxy instead of the client.
 */
function ipKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? "unknown");
}

/**
 * The email as the body carries it, before validation has run. Normalised the
 * same way the schema will, so "A@b.com" and "a@b.com " share a bucket rather
 * than being two free sets of attempts.
 */
function emailOf(req: Request): string | undefined {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null) return undefined;
  const email = (body as Record<string, unknown>).email;
  if (typeof email !== "string") return undefined;
  const normalised = email.trim().toLowerCase().slice(0, 254);
  return normalised.length > 0 ? normalised : undefined;
}

/* -- the limiters --------------------------------------------------------- */

export const registerIpLimiter = makeLimiter(RATE_LIMITS.registerPerIp, ipKey);

export const registerEmailLimiter = makeLimiter(RATE_LIMITS.registerPerEmail, (req) => {
  const email = emailOf(req);
  // No email at all is a malformed body, already counted per IP and about to
  // be answered 422. Nothing to attribute to an address.
  return email === undefined ? undefined : `email:${email}`;
});

export const loginEmailLimiter = makeLimiter(
  RATE_LIMITS.loginPerIpEmail,
  (req) => `${ipKey(req)}:${emailOf(req) ?? ""}`,
);

export const loginIpLimiter = makeLimiter(RATE_LIMITS.loginPerIp, ipKey);

export const googleLimiter = makeLimiter(RATE_LIMITS.googlePerIp, ipKey);

export const refreshIpLimiter = makeLimiter(RATE_LIMITS.refreshPerIp, ipKey);

/**
 * Counts per session, using the id `identifyRefreshSession` looked up. A
 * request whose token matches no session is left to the per-IP guard: giving
 * it a bucket of its own would mean a signed-out visitor — whose client calls
 * refresh once on load — shared one with everybody else behind their carrier.
 */
export const refreshSessionLimiter = makeLimiter(RATE_LIMITS.refreshPerSession, (req) =>
  req.rateSubject === undefined ? undefined : `session:${req.rateSubject}`,
);

export const deviceResolveIpLimiter = makeLimiter(RATE_LIMITS.deviceResolvePerIp, ipKey);

/** Counts per user, from the challenge `identifyChallengeUser` verified. */
export const deviceResolveUserLimiter = makeLimiter(RATE_LIMITS.deviceResolvePerUser, (req) =>
  req.rateSubject === undefined ? undefined : `user:${req.rateSubject}`,
);

/**
 * The student's video key, counted per student.
 *
 * `identifyAuthUser` sets the subject from the session, so this must be
 * mounted after `requireAuth`. Nothing about the key itself is in the bucket
 * name — a limiter's key lives in memory and in nothing's log, but the habit
 * of never writing the lesson id next to the word "key" is worth keeping.
 */
export const videoKeyLimiter = makeLimiter(RATE_LIMITS.videoKeyPerUser, (req) =>
  req.rateSubject === undefined ? undefined : `videokey:${req.rateSubject}`,
);

/**
 * The free lesson's key, counted per address.
 *
 * No `rateSubject` and no guard in front: there is nobody to identify. As
 * with the student's limiter, nothing about the lesson goes into the bucket
 * name — a limiter's key lives in memory and in nothing's log, but the habit
 * of never writing a lesson id next to the word "key" is worth keeping.
 */
export const freeVideoKeyLimiter = makeLimiter(RATE_LIMITS.freeVideoKeyPerIp, (req) =>
  `freekey:${ipKey(req)}`,
);

/**
 * Coupon guesses, counted per student.
 *
 * `identifyAuthUser` sets the subject, so this is mounted after `requireAuth`.
 * Per user rather than per IP on purpose: a classroom or an office behind one
 * address should not lock each other out, and an account is what a guesser
 * has to spend.
 */
export const checkoutQuoteLimiter = makeLimiter(RATE_LIMITS.checkoutQuotePerUser, (req) =>
  req.rateSubject === undefined ? undefined : `quote:${req.rateSubject}`,
);

/**
 * The same route, counted per address, for the visitor who has no account.
 *
 * Both limiters are mounted, and each skips what the other counts: a signed-in
 * student is counted per account by the one above and would otherwise share a
 * carrier's bucket with thousands of strangers, while a visitor has no account
 * to be counted by. `identifyOptionalAuthUser` is what sets them apart, and it
 * is why this one asks for the subject to be *absent*.
 */
export const checkoutQuoteIpLimiter = makeLimiter(RATE_LIMITS.checkoutQuotePerIp, (req) =>
  req.rateSubject === undefined ? `quote:${ipKey(req)}` : undefined,
);

/* -- the email limiters --------------------------------------------------- */

/** Per IP, in front of every endpoint that can cause a message to be sent. */
export const emailSendIpLimiter = makeLimiter(RATE_LIMITS.emailSendPerIp, ipKey);

/**
 * Per address, for "forgot password". The same normalisation as everywhere
 * else, so "A@b.com" and "a@b.com " do not get two sets of attempts.
 */
export const emailSendEmailLimiter = makeLimiter(RATE_LIMITS.emailSendPerEmail, (req) => {
  const email = emailOf(req);
  return email === undefined ? undefined : `email:${email}`;
});

/** Counts per signed-in user, from `identifyAuthUser` behind `requireAuth`. */
export const resendVerificationLimiter = makeLimiter(
  RATE_LIMITS.resendVerificationPerUser,
  (req) => (req.rateSubject === undefined ? undefined : `user:${req.rateSubject}`),
);

/** Counts per signed-in user, like the one above. */
export const changeEmailLimiter = makeLimiter(RATE_LIMITS.changeEmailPerUser, (req) =>
  req.rateSubject === undefined ? undefined : `user:${req.rateSubject}`,
);

export const passwordResetIpLimiter = makeLimiter(RATE_LIMITS.passwordResetPerIp, ipKey);

/* -- the owner's limiters ------------------------------------------------- */

/**
 * The setup token as the body carries it, hashed before it becomes a bucket
 * key.
 *
 * Hashed because the in-memory store keeps its keys as plain strings: a raw
 * setup link sitting in a map is a copy of a credential in a second place, and
 * one that a heap dump or a debugger would hand over. The hash counts exactly
 * as well.
 */
function setupTokenKey(req: Request): string | undefined {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null) return undefined;
  const token = (body as Record<string, unknown>).token;
  if (typeof token !== "string" || token.length === 0) return undefined;
  return `setup:${hashEmailToken(token)}`;
}

export const adminSetupIpLimiter = makeLimiter(RATE_LIMITS.adminSetupPerIp, ipKey);
export const adminSetupTokenLimiter = makeLimiter(RATE_LIMITS.adminSetupPerToken, setupTokenKey);

export const adminLoginIpLimiter = makeLimiter(RATE_LIMITS.adminLoginPerIp, ipKey);

/**
 * Per account, by the address on the form — and per device, when the account
 * knows the device.
 *
 * Keyed on the address alone this is a lockout tool: the owner's email is on
 * their own website, and five wrong passwords a quarter of an hour from
 * anywhere would keep them out of their dashboard for as long as somebody
 * cared to keep typing. A device the account has signed in from before gets
 * its own bucket of the same size, so the owner's own machine still works
 * while a stranger's guesses are still counted and still stopped.
 *
 * `identifyKnownAdminDevice` does the lookup, in front of this.
 */
export const adminLoginAccountLimiter = makeLimiter(RATE_LIMITS.adminLoginPerAccount, (req) => {
  const email = emailOf(req);
  if (email === undefined) return undefined;

  const device = req.knownAdminDeviceHash;
  return device === undefined ? `admin:${email}` : `admin:${email}:${device}`;
});

export const adminVerifyIpLimiter = makeLimiter(RATE_LIMITS.adminVerifyPerIp, ipKey);

/**
 * Per account, from the challenge `identifyAdminChallenge` looked up.
 *
 * Keyed on the account rather than the challenge so that abandoning a
 * challenge and starting another does not reset the count — which is the
 * whole thing this limit is here to prevent.
 */
export const adminVerifyAccountLimiter = makeLimiter(RATE_LIMITS.adminVerifyPerAccount, (req) =>
  req.rateSubject === undefined ? undefined : `admin:${req.rateSubject}`,
);

/**
 * Empties every bucket. For tests only — each case needs to start from a clean
 * count, and they all come from the same loopback address.
 */
export async function resetRateLimits(): Promise<void> {
  await Promise.all(stores.map((store) => store.resetAll()));
}

/* -- paying ---------------------------------------------------------------- */

/** Starting a card or InstaPay payment. Per account; see the limit's note. */
export const checkoutStartLimiter = makeLimiter(RATE_LIMITS.checkoutStartPerUser, (req) =>
  req.auth === undefined ? undefined : `checkout:${req.auth.userId}`,
);

/**
 * The webhook endpoint.
 *
 * Keyed on the address alone, because a webhook has no account and no
 * session. Deliberately *not* one of the student limiters: those are tuned
 * for people with browsers, and applying them here would throttle XPay's
 * perfectly ordinary retry storm into a disabled endpoint.
 */
export const webhookLimiter = makeLimiter(RATE_LIMITS.webhookPerIp, (req) =>
  `webhook:${ipKey(req)}`,
);
