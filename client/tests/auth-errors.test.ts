import { describe, expect, it } from "vitest";
import { describeAuthError } from "../src/features/auth/auth-errors";
import { en } from "../src/i18n/en";
import { ApiError } from "../src/lib/api";

/* The wording lives in the dictionary now, so the expectations read from the
   same place the code does — these tests are about which message is chosen
   for which code, not about how any one of them is spelled. */
const GENERIC = en.errors.generic;
const EMAIL_TAKEN_MESSAGE = en.errors.emailTaken;

const from = (status: number, code: string, issues?: { path: string; message: string }[]) =>
  describeAuthError(new ApiError(status, code, "server wording that must not be shown", issues), en);

describe("describeAuthError", () => {
  it("maps 401 to the banner and marks both credential fields", () => {
    const result = from(401, "INVALID_CREDENTIALS");

    expect(result.banner).toBe("Invalid email or password. Check them and try again.");
    // Both painted, neither blamed.
    expect(result.fields).toEqual({ email: "", password: "" });
    expect(result.offerSignIn).toBe(false);
  });

  it("maps 409 to a message under the email field, with a way out", () => {
    const result = from(409, "EMAIL_TAKEN");

    expect(result.fields.email).toBe(EMAIL_TAKEN_MESSAGE);
    expect(result.offerSignIn).toBe(true);
    expect(result.banner).toBeNull();
  });

  it("maps a refused Google credential to its own banner", () => {
    const result = from(401, "GOOGLE_TOKEN_INVALID");

    expect(result.banner).toBe("Google sign-in didn't work. Try again or use your email.");
    // No field is blamed: nothing the person typed was wrong.
    expect(result.fields).toEqual({});
    expect(result.offerSignIn).toBe(false);
  });

  it("maps the banner-only codes", () => {
    expect(from(403, "REGISTRATION_CLOSED").banner).toBe("Sign-up is closed right now.");
    expect(from(403, "ACCOUNT_SUSPENDED").banner).toBe(
      "This account is suspended. Contact us on WhatsApp.",
    );
    expect(from(429, "RATE_LIMITED").banner).toBe("Too many attempts. Try again in a few minutes.");

    for (const code of ["REGISTRATION_CLOSED", "ACCOUNT_SUSPENDED", "RATE_LIMITED"]) {
      expect(from(403, code).fields).toEqual({});
    }
  });

  it("maps 422 issues onto the fields they name", () => {
    const result = from(422, "VALIDATION_FAILED", [
      { path: "email", message: "Enter a valid email address." },
      { path: "password", message: "Use at least 8 characters." },
    ]);

    expect(Object.keys(result.fields).sort()).toEqual(["email", "password"]);
    expect(result.banner).toBeNull();
  });

  it("shows its own wording for a 422, not the server's", () => {
    const result = from(422, "VALIDATION_FAILED", [
      { path: "name", message: "String must contain at least 2 character(s)" },
    ]);

    expect(result.fields.name).toBe("Use between 2 and 80 characters.");
    expect(result.fields.name).not.toContain("String must contain");
  });

  it("falls back to the banner for a 422 naming nothing the form shows", () => {
    // What a rejected unknown key looks like.
    const result = from(422, "VALIDATION_FAILED", [{ path: "role", message: "Unrecognized key" }]);

    expect(result.banner).toBe(GENERIC);
    expect(result.fields).toEqual({});
  });

  it("falls back to the banner for everything else", () => {
    expect(from(403, "ORIGIN_NOT_ALLOWED").banner).toBe(GENERIC);
    expect(from(500, "INTERNAL_ERROR").banner).toBe(GENERIC);
    expect(from(0, "NETWORK_ERROR").banner).toBe(GENERIC);
    expect(from(418, "SOMETHING_NEW").banner).toBe(GENERIC);
    expect(describeAuthError(new Error("a bug in our own code"), en).banner).toBe(GENERIC);
    expect(describeAuthError("not even an error", en).banner).toBe(GENERIC);
  });

  it("never puts a server message or code on screen", () => {
    const codes = [
      "INVALID_CREDENTIALS",
      "EMAIL_TAKEN",
      "REGISTRATION_CLOSED",
      "ACCOUNT_SUSPENDED",
      "RATE_LIMITED",
      "GOOGLE_TOKEN_INVALID",
      "VALIDATION_FAILED",
      "ORIGIN_NOT_ALLOWED",
      "INTERNAL_ERROR",
    ];

    for (const code of codes) {
      const result = from(400, code, [{ path: "email", message: "server wording" }]);
      const shown = [result.banner ?? "", ...Object.values(result.fields)].join(" ");

      expect(shown).not.toContain("server wording");
      expect(shown).not.toContain(code);
    }
  });
});

describe("failures that are not about the fields", () => {
  /**
   * The same rule the owner's door follows: a red box on the email field
   * says "this address is wrong". When the server is down, or the request
   * never left, nothing is known about the address — so the banner speaks
   * and the fields are left alone.
   */
  it("marks no field when the server fails", () => {
    const result = describeAuthError(new ApiError(500, "INTERNAL", "boom"), en);

    expect(result.banner).toBeTruthy();
    expect(result.fields).toEqual({});
  });

  it("marks no field when the request never leaves", () => {
    const result = describeAuthError(new ApiError(0, "NETWORK", "offline"), en);

    expect(result.banner).toBeTruthy();
    expect(result.fields).toEqual({});
  });

  it("marks no field for something it has never heard of", () => {
    const result = describeAuthError(new ApiError(403, "ORIGIN_REFUSED", "no"), en);

    expect(result.banner).toBeTruthy();
    expect(result.fields).toEqual({});
  });

  it("still marks both when the credentials really were refused", () => {
    const result = describeAuthError(new ApiError(401, "INVALID_CREDENTIALS", "no"), en);

    expect(result.fields).toEqual({ email: "", password: "" });
  });
});
