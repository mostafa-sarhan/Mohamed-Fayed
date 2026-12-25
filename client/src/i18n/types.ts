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
import type { devices } from "./en/devices";
import type { errors } from "./en/errors";
import type { join } from "./en/join";
import type { content } from "./en/content";
import type { payment } from "./en/payment";
import type { learn } from "./en/learn";
import type { policies } from "./en/policies";
import type { notFound } from "./en/notFound";
import type { admin } from "./en/admin";
import type { common as adminCommon } from "./en/admin/common";
import type { nav as adminNav } from "./en/admin/nav";
import type { door as adminDoor } from "./en/admin/door";
import type { errors as adminErrors } from "./en/admin/errors";
import type { account as adminAccount } from "./en/admin/account";
import type { time as adminTime } from "./en/admin/time";
import type { students as adminStudents } from "./en/admin/students";
import type { coupons as adminCoupons } from "./en/admin/coupons";
import type { settings as adminSettings } from "./en/admin/settings";
import type { course as adminCourse } from "./en/admin/course";
import type { lesson as adminLesson } from "./en/admin/lesson";
import type { home as adminHome } from "./en/admin/home";
import type { overview as adminOverview } from "./en/admin/overview";
import type { payments as adminPayments } from "./en/admin/payments";

export type CommonDict = typeof common;
export type NavDict = typeof nav;
export type AuthDict = typeof auth;
export type DevicesDict = typeof devices;
export type ErrorsDict = typeof errors;
export type JoinDict = typeof join;
export type ContentDict = typeof content;
export type PaymentDict = typeof payment;
export type LearnDict = typeof learn;
export type PoliciesDict = typeof policies;
export type NotFoundDict = typeof notFound;

/**
 * The dashboard's own, one type per file so each Arabic file can close with
 * `satisfies` the matching one and fail at the file that is wrong.
 */
export type AdminDict = typeof admin;

/**
 * The dictionary as the dashboard sees it: the site's, with `admin` on it.
 *
 * `Dictionary` itself no longer carries `admin` — the dashboard's words are
 * 27 KB gzipped and travel in the dashboard's own chunk, not in every
 * visitor's. A helper that is handed a dictionary and reads `t.admin`
 * annotates it with this instead.
 */
export type AdminDictionary = Dictionary & { admin: AdminDict };
export type AdminCommonDict = typeof adminCommon;
export type AdminNavDict = typeof adminNav;
export type AdminDoorDict = typeof adminDoor;
export type AdminErrorsDict = typeof adminErrors;
export type AdminAccountDict = typeof adminAccount;
export type AdminTimeDict = typeof adminTime;
export type AdminStudentsDict = typeof adminStudents;
export type AdminCouponsDict = typeof adminCoupons;
export type AdminSettingsDict = typeof adminSettings;
export type AdminCourseDict = typeof adminCourse;
export type AdminLessonDict = typeof adminLesson;
export type AdminHomeDict = typeof adminHome;
export type AdminOverviewDict = typeof adminOverview;
export type AdminPaymentsDict = typeof adminPayments;

export type Dictionary = {
  common: CommonDict;
  nav: NavDict;
  auth: AuthDict;
  devices: DevicesDict;
  errors: ErrorsDict;
  join: JoinDict;
  content: ContentDict;
  payment: PaymentDict;
  learn: LearnDict;
  policies: PoliciesDict;
  notFound: NotFoundDict;
};
