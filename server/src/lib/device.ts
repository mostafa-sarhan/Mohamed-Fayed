import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { DEVICE_COOKIE, readCookie, setDeviceCookie } from "./cookies.js";

export type Device = {
  /** Stable for this browser, so a second sign-in reuses the same identity. */
  id: string;
  /** What the user will read in their device list. */
  label: string;
};

/** Enough to be unique; it is an identifier, not a secret. */
function newDeviceId(): string {
  return randomBytes(16).toString("base64url");
}

const BROWSERS: [RegExp, string][] = [
  // Order matters: every one of these also says "Chrome" or "Safari".
  [/\bEdg(?:e|A|iOS)?\//, "Edge"],
  [/\bOPR\/|\bOpera\//, "Opera"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\bFirefox\/|\bFxiOS\//, "Firefox"],
  [/\bCriOS\//, "Chrome"],
  [/\bChrome\//, "Chrome"],
  [/\bSafari\//, "Safari"],
];

const SYSTEMS: [RegExp, string][] = [
  [/\biPhone\b/, "iPhone"],
  [/\biPad\b/, "iPad"],
  [/\bAndroid\b/, "Android"],
  [/\bMac OS X\b|\bMacintosh\b/, "macOS"],
  [/\bWindows\b/, "Windows"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bLinux\b/, "Linux"],
];

function match(table: [RegExp, string][], userAgent: string): string | undefined {
  for (const [pattern, name] of table) {
    if (pattern.test(userAgent)) return name;
  }
  return undefined;
}

/**
 * A readable label such as "Chrome on macOS".
 *
 * Deliberately a handful of regexes rather than a user-agent library: this
 * text is only ever shown back to the person who signed in, so being wrong
 * about an unusual browser costs nothing, and a parser that runs on an
 * attacker-controlled string is a dependency worth not having.
 */
export function describeDevice(userAgent: string | undefined): string {
  if (!userAgent) return "Unknown device";

  const browser = match(BROWSERS, userAgent);
  const system = match(SYSTEMS, userAgent);

  if (browser && system) return `${browser} on ${system}`;
  if (browser) return browser;
  if (system) return system;
  return "Unknown device";
}

/**
 * The device this request came from, minting an id the first time we see it.
 * The caller writes the cookie back, because only a successful sign-in should
 * leave one behind.
 */
export function identifyDevice(req: Request): Device {
  return {
    id: readCookie(req.cookies, DEVICE_COOKIE) ?? newDeviceId(),
    label: describeDevice(req.get("user-agent")),
  };
}

export function rememberDevice(res: Response, device: Device): void {
  setDeviceCookie(res, device.id);
}
