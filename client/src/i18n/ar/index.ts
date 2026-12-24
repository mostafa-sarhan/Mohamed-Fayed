import type { Dictionary } from "../types";
import { common } from "./common";
import { nav } from "./nav";
import { auth } from "./auth";
import { devices } from "./devices";
import { errors } from "./errors";
import { course } from "./course";
import { content } from "./content";
import { payment } from "./payment";
import { learn } from "./learn";
import { policies } from "./policies";
import { notFound } from "./notFound";
import { admin } from "./admin";

export const ar: Dictionary = {
  common,
  nav,
  auth,
  devices,
  errors,
  course,
  content,
  payment,
  learn,
  policies,
  notFound,
  admin,
};
