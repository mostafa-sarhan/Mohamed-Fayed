import type { RequestHandler } from "express";
import { AppError } from "../utils/app-error.js";

/** Last route in the stack: nothing matched. */
export const notFound: RequestHandler = (req, _res, next) => {
  next(new AppError(404, "NOT_FOUND", `No route for ${req.method} ${req.originalUrl}`));
};
