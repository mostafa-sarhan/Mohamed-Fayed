/**
 * The little that survives a reload on the owner's door, and nothing more.
 *
 * Setup and sign-in both send someone to another app mid-flow: the
 * authenticator is a separate app, and a phone that switches to it will often
 * reload this page on the way back. Without somewhere to put two facts, the
 * owner returns with a code in hand to a form that has forgotten what it was
 * doing.
 *
 * `sessionStorage`, never `localStorage`: this is scoped to the one tab doing
 * the setting up and it goes when that tab does. `localStorage` would leave a
 * setup token and a TOTP secret on the disk of a shared machine until
 * something got round to clearing it.
 *
 * What is deliberately *not* here: the owner's email, their password, and the
 * recovery codes. The first two are never worth storing, and the codes are
 * shown once and held in memory only.
 */
import type { TotpEnrolment } from "./admin.api";

const SETUP_KEY = "admin-setup";
const SIGN_IN_KEY = "admin-sign-in";

/** As long as the server keeps the sign-in challenge alive. */
const SIGN_IN_TTL_MS = 5 * 60 * 1000;

/**
 * The setup link and, once it has been asked for, the secret it enrolled.
 *
 * The enrolment is kept because `/setup/totp/start` mints a *new* pending
 * secret every time it is called. Asking again after a reload would leave the
 * owner holding a QR code for a secret the server has already replaced, and
 * every code their app produced would be refused.
 */
export type StoredSetup = { token: string; enrolment?: TotpEnrolment };

function readJson<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    // Storage blocked, or something else wrote nonsense under our key. Either
    // way the flow still works, it just cannot survive a reload.
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* nothing we can do; the step still works in this page's lifetime */
  }
}

function remove(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* already unreachable */
  }
}

export function readSetup(): StoredSetup | null {
  const stored = readJson<StoredSetup>(SETUP_KEY);
  return stored && typeof stored.token === "string" ? stored : null;
}

export function writeSetup(value: StoredSetup): void {
  writeJson(SETUP_KEY, value);
}

export function clearSetup(): void {
  remove(SETUP_KEY);
}

/**
 * Remembers that the password step is done and a code is expected.
 *
 * Only a timestamp: the challenge itself is an httpOnly cookie the server set,
 * so there is nothing here worth stealing and nothing here that can sign
 * anyone in. If this says "code step" and the cookie has gone, the verify call
 * simply fails and the page goes back to the password.
 */
export function markCodeStep(now: number = Date.now()): void {
  writeJson(SIGN_IN_KEY, { startedAt: now });
}

/** True while a code step started within the challenge's five minutes. */
export function codeStepIsLive(now: number = Date.now()): boolean {
  const stored = readJson<{ startedAt: unknown }>(SIGN_IN_KEY);
  if (!stored || typeof stored.startedAt !== "number") return false;

  if (now - stored.startedAt >= SIGN_IN_TTL_MS) {
    clearCodeStep();
    return false;
  }

  return true;
}

export function clearCodeStep(): void {
  remove(SIGN_IN_KEY);
}
