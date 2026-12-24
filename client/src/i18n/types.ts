/**
 * The shape of a dictionary, taken from the English one.
 *
 * English is the source of truth: these types are `typeof` the files in
 * ./en, and every file in ./ar closes with `satisfies` the matching type.
 * That is what makes the two languages impossible to drift apart — a key
 * added to English and forgotten in Arabic is a missing property, a key left
 * behind in Arabic after English dropped it is an excess one, and both stop
 * `npm run typecheck` rather than reaching a reader as a blank or as English
 * on an Arabic page.
 */
import type { common } from "./en/common";
import type { nav } from "./en/nav";
import type { auth } from "./en/auth";
import type { account } from "./en/account";
import type { devices } from "./en/devices";
import type { errors } from "./en/errors";
import type { learn } from "./en/learn";
import type { policies } from "./en/policies";
import type { notFound } from "./en/notFound";

export type CommonDict = typeof common;
export type NavDict = typeof nav;
export type AuthDict = typeof auth;
export type AccountDict = typeof account;
export type DevicesDict = typeof devices;
export type ErrorsDict = typeof errors;
export type LearnDict = typeof learn;
export type PoliciesDict = typeof policies;
export type NotFoundDict = typeof notFound;

export type Dictionary = {
  common: CommonDict;
  nav: NavDict;
  auth: AuthDict;
  account: AccountDict;
  devices: DevicesDict;
  errors: ErrorsDict;
  learn: LearnDict;
  policies: PoliciesDict;
  notFound: NotFoundDict;
};
