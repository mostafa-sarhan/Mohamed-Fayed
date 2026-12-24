import {
  AssetKind,
  AssetStatus,
  EmailTokenPurpose,
  EnrollmentSource,
  Role,
  SessionKind,
  type User,
  UserStatus,
} from "@prisma/client";
import request from "supertest";
import { app } from "../../src/app.js";
import { replaceRecoveryCodes } from "../../src/lib/auth/recovery-codes.js";
import { seal } from "../../src/lib/secret-box.js";
import { createTotpSecret, currentTotpCode } from "../../src/lib/auth/totp.js";
import type { Response } from "supertest";
import { prisma } from "../../src/config/prisma.js";
import {
  type GoogleIdentity,
  type GoogleVerifier,
  googleTokenInvalid,
} from "../../src/lib/auth/google.js";
import { hashPassword } from "../../src/lib/auth/password.js";
import { SignJWT } from "jose";
import { env } from "../../src/config/env.js";
import { afterResponseIdle } from "../../src/lib/after-response.js";
import { type MailMessage, setMailer } from "../../src/lib/mail/mailer.js";

/**
 * Empties every table between tests.
 *
 * Truncate rather than delete, so the order of the foreign keys does not
 * matter and each test starts from genuinely nothing. The migrations table is
 * left alone — dropping it would mean re-running every migration.
 *
 * It waits for `afterResponse` work first. Sign-up answers before it has
 * written its confirmation token, so without this the previous test's token
 * write and this test's TRUNCATE reach the database together — which Postgres
 * resolves by picking one of them to kill, and the error lands on whichever
 * test was unlucky.
 */
export async function resetDatabase(): Promise<void> {
  await afterResponseIdle();

  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `;

  if (tables.length === 0) return;

  const list = tables.map((table) => `"${table.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export const VALID_PASSWORD = "correct horse battery staple";

type UserOverrides = {
  email?: string;
  name?: string | null;
  password?: string | null;
  role?: Role;
  status?: UserStatus;
  googleSub?: string;
  avatarUrl?: string;
  /** Whether the address has been proven. Unverified is the pre-hijack shape. */
  emailVerified?: boolean;
};

/** A user straight in the database, skipping the endpoints. */
export async function createUser(overrides: UserOverrides = {}): Promise<User> {
  const password = overrides.password === undefined ? VALID_PASSWORD : overrides.password;

  return prisma.user.create({
    data: {
      email: overrides.email ?? `student-${Date.now()}-${Math.random()}@example.com`,
      // `name: null` is a real case now — it is what every email sign-up
      // leaves behind — so it is passed through rather than defaulted away.
      name: overrides.name === undefined ? "Test Student" : overrides.name,
      ...(password === null ? {} : { passwordHash: await hashPassword(password) }),
      ...(overrides.role === undefined ? {} : { role: overrides.role }),
      status: overrides.status ?? UserStatus.ACTIVE,
      ...(overrides.googleSub === undefined ? {} : { googleSub: overrides.googleSub }),
      ...(overrides.avatarUrl === undefined ? {} : { avatarUrl: overrides.avatarUrl }),
      ...(overrides.emailVerified ? { emailVerifiedAt: new Date() } : {}),
    },
  });
}

/**
 * A stand-in for Google's verifier.
 *
 * The real one needs Google's live signing keys and a token signed by them,
 * which no test can produce. Everything worth testing about this endpoint
 * happens after verification, so the tests say what Google would have said and
 * exercise the rest.
 */
export function fakeGoogleVerifier(
  identity: Partial<GoogleIdentity> & { email: string; sub: string },
): GoogleVerifier {
  return {
    verify: (credential) => {
      // Lets a test make verification fail without mocking anything else.
      if (credential === "invalid") return Promise.reject(googleTokenInvalid());
      return Promise.resolve({
        name: null,
        picture: null,
        ...identity,
      });
    },
  };
}

/** The site settings row, for the tests that care whether sign-ups are open. */
export async function setRegistrationOpen(isOpen: boolean): Promise<void> {
  await prisma.siteSettings.upsert({
    where: { id: "site" },
    update: { isRegistrationOpen: isOpen },
    create: { id: "site", brandName: "Test Brand", isRegistrationOpen: isOpen },
  });
}

/** Set-Cookie as a list, whatever shape the header arrived in. */
function setCookieHeaders(res: Response): string[] {
  const header: unknown = res.headers["set-cookie"];
  if (Array.isArray(header)) return header as string[];
  if (typeof header === "string") return [header];
  return [];
}

/** The value of one cookie from a response, or undefined if it was not set. */
export function cookieValue(res: Response, name: string): string | undefined {
  for (const header of setCookieHeaders(res)) {
    const [pair] = header.split(";");
    const separator = pair?.indexOf("=") ?? -1;
    if (!pair || separator < 0) continue;
    if (pair.slice(0, separator) === name) {
      const value = pair.slice(separator + 1);
      return value.length > 0 ? value : undefined;
    }
  }
  return undefined;
}

/** The attributes of one cookie, lowercased, for asserting on flags. */
export function cookieAttributes(res: Response, name: string): string[] {
  for (const header of setCookieHeaders(res)) {
    const parts = header.split(";").map((part) => part.trim());
    if (parts[0]?.startsWith(`${name}=`)) {
      return parts.slice(1).map((part) => part.toLowerCase());
    }
  }
  return [];
}

/** A Cookie header built from name/value pairs, skipping the empty ones. */
export function cookieHeader(pairs: Record<string, string | undefined>): string {
  return Object.entries(pairs)
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

/**
 * Supertest types `res.body` as `any`, which would spread through every
 * assertion. These give the two shapes this API answers with a name, so the
 * tests read the same way the client will and keep type checking honest.
 */
export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    issues?: { path: string; message: string }[];
  };
};

export type PublicUserBody = {
  id: string;
  /** Null for everyone who signed up with an email and a password. */
  name: string | null;
  email: string;
  avatarUrl: string | null;
  role: string;
  emailVerified: boolean;
  /** A live enrolment behind the account: see `lib/enrolment.ts`. */
  isEnrolled: boolean;
};

export function errorOf(res: Response): ApiErrorBody["error"] {
  return (res.body as ApiErrorBody).error;
}

export function userOf(res: Response): PublicUserBody {
  return res.body as PublicUserBody;
}

/** The `path` of every validation issue, for asserting which fields failed. */
export function issuePaths(res: Response): string[] {
  return (errorOf(res).issues ?? []).map((issue) => issue.path);
}

/**
 * A device challenge with whatever claims the test needs, including the ones
 * the real signer would never produce: an expiry in the past, another
 * device's id, a different secret. That is the point — these are the tokens
 * an attacker would bring.
 */
export async function deviceChallenge(options: {
  sub: string;
  did: string;
  purpose?: string;
  expiresInMs?: number;
  secret?: string;
}): Promise<string> {
  const key = new TextEncoder().encode(options.secret ?? env.JWT_SECRET);
  return new SignJWT({ did: options.did, purpose: options.purpose ?? "device_challenge" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(options.sub)
    .setIssuedAt()
    .setExpirationTime(new Date(Date.now() + (options.expiresInMs ?? 5 * 60 * 1000)))
    .sign(key);
}

/** An active session straight in the database, for a given device. */
export async function createSession(
  userId: string,
  deviceId: string,
  overrides: { label?: string; lastSeenAt?: Date } = {},
) {
  return prisma.session.create({
    data: {
      userId,
      deviceId,
      deviceLabel: overrides.label ?? `Device ${deviceId}`,
      refreshTokenHash: `hash-${deviceId}-${Math.random()}`,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      ...(overrides.lastSeenAt ? { lastSeenAt: overrides.lastSeenAt } : {}),
    },
  });
}

/** How many devices this account is signed in on right now. */
export function activeSessionCount(userId: string): Promise<number> {
  return prisma.session.count({
    where: {
      userId,
      kind: SessionKind.STUDENT,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
}

/** The same, for the dashboard. */
export function activeAdminSessionCount(userId: string): Promise<number> {
  return prisma.session.count({
    where: {
      userId,
      kind: SessionKind.ADMIN,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
}

/* -- email ---------------------------------------------------------------- */

/**
 * A mailer that keeps what it was given instead of sending it.
 *
 * The suite's default mailer discards silently (see src/lib/mail/mailer.ts), which
 * is the safety rail — the test .env has working credentials. This is the
 * opposite: a test that wants to read the subject, the recipient or the link
 * installs one of these and gets the messages back.
 */
export type FakeMailer = {
  sent: MailMessage[];
  /** The last message, or undefined if nothing was sent. */
  last(): MailMessage | undefined;
  /** Every message sent to one address. */
  to(address: string): MailMessage[];
  /** The first link in the text part of the last message. */
  link(): string;
  /** The token in that link. */
  token(): string;
};

export function useFakeMailer(options: { failWith?: string } = {}): FakeMailer {
  const sent: MailMessage[] = [];

  setMailer({
    send(message) {
      // Recorded before the failure, because a send that got as far as the
      // server and then failed is still a send that happened.
      sent.push(message);
      return options.failWith === undefined
        ? Promise.resolve()
        : Promise.reject(new Error(options.failWith));
    },
  });

  const last = (): MailMessage | undefined => sent.at(-1);

  const link = (): string => {
    const text = last()?.text ?? "";
    const found = /https?:\/\/\S+/.exec(text)?.[0];
    if (!found) throw new Error("The last email has no link in its text part.");
    return found;
  };

  return {
    sent,
    last,
    to: (address) => sent.filter((message) => message.to === address),
    link,
    token: () => new URL(link()).searchParams.get("token") ?? "",
  };
}

/** Puts the real mailer back. Call it in afterEach alongside resetDatabase. */
export function clearFakeMailer(): void {
  setMailer(null);
}

/**
 * Waits for the work the endpoints deliberately do after answering.
 *
 * Issuing a token and sending the message both happen behind
 * `afterResponse`, so the 200 arrives first on purpose. A test that asserts
 * on either has to wait for it; one that asserts on *timing* must not.
 */
export async function settleEmail(): Promise<void> {
  await afterResponseIdle();
}

/**
 * Waits until something is true, or gives up and says what it was waiting for.
 *
 * For the work a controller does *after* `res.json` without going through
 * `afterResponse` — deleting the bytes a deleted lesson's files used to be,
 * for one — which supertest cannot wait for, because the response it resolves
 * on is the thing that happened first.
 *
 * A fixed sleep is the wrong tool for that and is wrong in both directions:
 * short enough to be quick is short enough to fail on a loaded machine, and
 * long enough to be safe adds that long to every run. This returns the moment
 * the condition holds and fails with a sentence rather than an assertion on a
 * value that was simply read too early.
 */
export async function waitFor(
  what: string,
  condition: () => Promise<boolean> | boolean,
  timeoutMs = 10_000,
): Promise<void> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    if (await condition()) return;
    if (Date.now() > until) {
      throw new Error(`waited ${String(timeoutMs)}ms for ${what}, and it never happened`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** How many unused tokens of one purpose an account has. */
export function liveTokenCount(userId: string, purpose: EmailTokenPurpose) {
  return prisma.emailToken.count({ where: { userId, purpose, usedAt: null } });
}

/* -- the owner ------------------------------------------------------------ */

/** Long enough for the dashboard's twelve-character minimum. */
export const ADMIN_PASSWORD = "a dashboard password worth keeping";

/**
 * An owner account set up exactly as the setup flow would leave it: a
 * password, a confirmed authenticator app, and ten recovery codes.
 *
 * Written straight to the database rather than driven through the four setup
 * endpoints, so that a test about signing in is not also a test about setting
 * up. The setup tests drive the endpoints.
 */
export type OwnerAccount = {
  user: User;
  /** The base32 secret, for generating codes. */
  secret: string;
  recoveryCodes: string[];
};

export async function createOwner(
  overrides: { email?: string; password?: string | null; status?: UserStatus } = {},
): Promise<User> {
  return createUser({
    email: overrides.email ?? env.OWNER_EMAIL,
    name: "Mohamed Fayed",
    role: Role.OWNER,
    emailVerified: true,
    ...(overrides.password === undefined ? {} : { password: overrides.password }),
    ...(overrides.status === undefined ? {} : { status: overrides.status }),
  });
}

export async function setUpOwner(
  overrides: { email?: string; password?: string } = {},
): Promise<OwnerAccount> {
  const user = await createOwner({
    ...(overrides.email === undefined ? {} : { email: overrides.email }),
    password: overrides.password ?? ADMIN_PASSWORD,
  });

  const secret = createTotpSecret();

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordChangedAt: new Date() },
  });

  await prisma.adminTwoFactor.create({
    data: { userId: user.id, secretEncrypted: seal(secret), enabledAt: new Date() },
  });

  const recoveryCodes = await prisma.$transaction((tx) => replaceRecoveryCodes(tx, user.id));

  return { user, secret, recoveryCodes };
}

/** The six digits the owner's app would be showing. */
export function totpCode(secret: string, atMs?: number): string {
  return atMs === undefined
    ? currentTotpCode(secret)
    : currentTotpCode(secret, Math.floor(atMs / 1000));
}

/* -- cookies between requests --------------------------------------------- */

export type Jar = Record<string, string>;

/**
 * What a browser would be holding after a response.
 *
 * Supertest has no cookie jar, and the admin flow is two requests that have
 * to share one: the challenge is set by the first and read by the second.
 * A cookie set to an empty value is a deletion, and is dropped.
 */
export function updateJar(jar: Jar, res: Response): Jar {
  const next = { ...jar };

  for (const header of setCookieHeaders(res)) {
    const [pair] = header.split(";");
    const separator = pair?.indexOf("=") ?? -1;
    if (!pair || separator < 0) continue;

    const name = pair.slice(0, separator);
    const value = pair.slice(separator + 1);
    if (value.length > 0) next[name] = value;
    else delete next[name];
  }

  return next;
}

export function jarHeader(jar: Jar): string {
  return Object.entries(jar)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

/**
 * Both steps of the owner's sign-in, ending with a jar that holds the admin
 * cookies.
 */
export async function signInAdmin(owner: OwnerAccount, options: { code?: string } = {}) {
  const login = await request(app)
    .post("/api/admin/auth/login")
    .send({ email: owner.user.email, password: ADMIN_PASSWORD });

  const afterLogin = updateJar({}, login);

  const verify = await request(app)
    .post("/api/admin/auth/verify")
    .set("Cookie", jarHeader(afterLogin))
    .send({ code: options.code ?? totpCode(owner.secret) });

  return { login, verify, jar: updateJar(afterLogin, verify) };
}

/** A signed-in owner, as a Cookie header ready to send. */
export async function adminCookies(owner: OwnerAccount): Promise<string> {
  const { verify, jar } = await signInAdmin(owner);
  if (verify.status !== 200) {
    throw new Error(`Admin sign-in failed: ${verify.status} ${JSON.stringify(verify.body)}`);
  }
  return jarHeader(jar);
}

/* -- enrolment ------------------------------------------------------------ */

/** Gives a student live access to a course, as a hand-written grant would. */
export async function enrol(userId: string, courseId: string) {
  return prisma.enrollment.create({
    data: { userId, courseId, source: EnrollmentSource.MANUAL },
  });
}

/** Takes it away again, the way the dashboard does: revoked, never deleted. */
export async function revokeEnrolment(id: string) {
  return prisma.enrollment.update({
    where: { id },
    data: { revokedAt: new Date(), revokeReason: "test" },
  });
}

/* -- the course ----------------------------------------------------------- */

/**
 * A course with nothing in it, as `db:seed` would leave one.
 *
 * Content is never seeded here: these tests are about what the endpoints do
 * to a course, so each one builds the shape it needs and nothing arrives by
 * surprise.
 */
export async function createCourse(overrides: { isPublished?: boolean } = {}) {
  return prisma.course.create({
    data: {
      slug: `course-${Math.random().toString(36).slice(2, 10)}`,
      title: "AI Commercials",
      priceCents: 250_000,
      ...(overrides.isPublished === undefined ? {} : { isPublished: overrides.isPublished }),
    },
  });
}

export async function createModule(courseId: string, title: string, position: number) {
  return prisma.module.create({ data: { courseId, title, position } });
}

export async function createLesson(
  moduleId: string,
  title: string,
  position: number,
  overrides: { isPublished?: boolean; isPreview?: boolean } = {},
) {
  return prisma.lesson.create({
    data: {
      moduleId,
      title,
      position,
      ...(overrides.isPublished === undefined ? {} : { isPublished: overrides.isPublished }),
      ...(overrides.isPreview === undefined ? {} : { isPreview: overrides.isPreview }),
    },
  });
}

/** A ready video on a lesson, for the rule that both halves have to hold. */
export async function giveLessonVideo(
  lessonId: string,
  uploadedById: string,
  status: AssetStatus = AssetStatus.READY,
) {
  const asset = await prisma.asset.create({
    data: {
      kind: AssetKind.VIDEO,
      storageKey: `videos/${Math.random().toString(36).slice(2)}`,
      originalName: "lesson.mp4",
      mimeType: "video/mp4",
      sizeBytes: BigInt(1024),
      status,
      uploadedById,
    },
  });

  await prisma.lesson.update({
    where: { id: lessonId },
    data: { videoAssetId: asset.id, durationSec: 742 },
  });

  return asset;
}

/**
 * A signed-in student, through the real front door.
 *
 * Through `/api/auth/login` rather than by writing a session row, because
 * what these tests exercise is a guard that reads the session and the user
 * from the database on every request — and a hand-written row is the one
 * thing that can pass a guard the real sign-in would not.
 */
export async function signInStudent(user: { email: string }): Promise<string> {
  const res = await request(app)
    .post("/api/auth/login")
    .send({ email: user.email, password: VALID_PASSWORD });

  const access = cookieValue(res, "at");
  if (access === undefined) {
    throw new Error(`Could not sign in ${user.email}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return cookieHeader({ at: access });
}
