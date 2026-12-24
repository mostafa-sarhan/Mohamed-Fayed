/**
 * Everything the owner reads, in English.
 *
 * Its own folder, one file per page, so the dashboard's words and the site's
 * never land in the same file and two people can work on the two at once.
 * The shared dictionary files take it in one line each.
 */
import { account } from "./account";
import { common } from "./common";
import { nav } from "./nav";
import { time } from "./time";
import { students } from "./students";
import { coupons } from "./coupons";
import { settings } from "./settings";
import { course } from "./course";
import { lesson } from "./lesson";
import { home } from "./home";
import { overview } from "./overview";
import { payments } from "./payments";
import { door } from "./door";
import { errors } from "./errors";

export const admin = { common, nav, door, errors, account, time, students, coupons, settings, course, lesson, home, overview, payments };
