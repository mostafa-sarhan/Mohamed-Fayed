import type { Dictionary } from "../types";
import { common } from "./common";
import { nav } from "./nav";
import { auth } from "./auth";
import { account } from "./account";
import { devices } from "./devices";
import { errors } from "./errors";
import { learn } from "./learn";
import { admin } from "./admin";

export const ar: Dictionary = { common, nav, auth, account, devices, errors, learn, admin };
