import type { RequestHandler } from "express";
import type { ZodType } from "zod";

type Schemas = {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
};

/**
 * Validates request parts against Zod schemas and replaces them with the
 * parsed result, so controllers read trusted, coerced values.
 * A failure answers 422 with every issue (see error-handler).
 */
export function validate(schemas: Schemas): RequestHandler {
  return (req, _res, next) => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body);
      if (schemas.params) {
        Object.defineProperty(req, "params", {
          value: schemas.params.parse(req.params),
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
      if (schemas.query) {
        // req.query is a lazy getter in Express 5; shadow it with an own property.
        Object.defineProperty(req, "query", {
          value: schemas.query.parse(req.query),
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
