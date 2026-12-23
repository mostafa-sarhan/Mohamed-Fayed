import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

type ErrorBody = {
  error: { code: string; message: string; issues?: { path: string; message: string }[] };
};

/**
 * The shape body-parser throws: an http-errors object carrying the status it
 * wants and a `type` naming what went wrong. Worth recognising, because a
 * request body that is too large or not JSON is the client's mistake, not a
 * bug here, and answering 500 with a stack trace for it would be wrong twice.
 */
type HttpishError = { status?: unknown; statusCode?: unknown; type?: unknown };

function clientErrorFrom(err: unknown): { status: number; code: string; message: string } | null {
  if (typeof err !== "object" || err === null) return null;

  const { status, statusCode, type } = err as HttpishError;
  const resolved = typeof status === "number" ? status : typeof statusCode === "number" ? statusCode : undefined;
  if (resolved === undefined || resolved < 400 || resolved >= 500) return null;

  if (type === "entity.too.large") {
    return { status: 413, code: "PAYLOAD_TOO_LARGE", message: "That request body is too large." };
  }
  if (type === "entity.parse.failed") {
    return { status: 400, code: "MALFORMED_JSON", message: "The request body is not valid JSON." };
  }
  return { status: resolved, code: "BAD_REQUEST", message: "That request could not be processed." };
}

/** The single place that shapes an error response. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  /*
   * Nothing can be said once the answer has started.
   *
   * A streamed response — the students CSV is the one that exists today —
   * has sent its status line and some of its body before anything can go
   * wrong. Calling `res.json` then throws ERR_HTTP_HEADERS_SENT, burying the
   * real failure under a second one, and leaves the client holding what
   * looks like a complete file. Handing the error to Express instead lets
   * its final handler destroy the connection, which is how a half-written
   * download is supposed to announce itself.
   */
  if (res.headersSent) {
    console.error("Unhandled error after the response began:", err);
    next(err);
    return;
  }

  if (err instanceof ZodError) {
    const body: ErrorBody = {
      error: {
        code: "VALIDATION_FAILED",
        message: "Some fields need attention.",
        issues: err.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    };
    res.status(422).json(body);
    return;
  }

  if (err instanceof AppError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message, ...err.details },
    });
    return;
  }

  const clientError = clientErrorFrom(err);
  if (clientError) {
    res
      .status(clientError.status)
      .json({ error: { code: clientError.code, message: clientError.message } });
    return;
  }

  // Anything else is a bug: log it in full, tell the client nothing.
  console.error("Unhandled error:", err);
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message:
        env.NODE_ENV === "production"
          ? "Something went wrong. Please try again."
          : err instanceof Error
            ? err.message
            : "Unknown error",
    },
  });
};
