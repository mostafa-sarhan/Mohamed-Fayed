/** Everything the owner reads, in Arabic. See ../../en/admin/index.ts. */
import type { AdminDict } from "../../types";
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

export const admin: AdminDict = { common, nav, door, errors, account, time, students, coupons, settings, course, lesson, home, overview, payments };
