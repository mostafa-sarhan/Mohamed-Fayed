import { type Role, type User, UserStatus } from "@prisma/client";
import type { Response } from "supertest";
import { prisma } from "../../src/config/prisma.js";
import {
  type GoogleIdentity,
  type GoogleVerifier,
  googleTokenInvalid,
} from "../../src/lib/google.js";
import { hashPassword } from "../../src/lib/password.js";
import { SignJWT } from "jose";
import { env } from "../../src/config/env.js";
import { afterResponseIdle } from "../../src/lib/after-response.js";
import { type MailMessage, setMailer } from "../../src/lib/mailer.js";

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
  name?: string;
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
      name: overrides.name ?? "Test Student",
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
  name: string;
  email: string;
  avatarUrl: string | null;
  role: string;
  emailVerified: boolean;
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
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
  });
}

/* -- email ---------------------------------------------------------------- */

/**
 * A mailer that keeps what it was given instead of sending it.
 *
 * The suite's default mailer discards silently (see src/lib/mailer.ts), which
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

/** How many unused tokens of one purpose an account has. */
export function liveTokenCount(userId: string, purpose: "VERIFY_EMAIL" | "RESET_PASSWORD") {
  return prisma.emailToken.count({ where: { userId, purpose, usedAt: null } });
}
