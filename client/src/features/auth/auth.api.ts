import { apiRequest } from "../../lib/api";
import type { SignInInput, SignUpInput, User } from "./auth.types";

/**
 * The auth endpoints, one function each. Nothing here handles errors: an
 * ApiError travels up to the form, which is the only place that knows what to
 * say about it.
 */

export function postRegister(input: SignUpInput): Promise<User> {
  return apiRequest<User>("/auth/register", { method: "POST", body: input });
}

export function postLogin(input: SignInInput): Promise<User> {
  return apiRequest<User>("/auth/login", { method: "POST", body: input });
}

/**
 * Hands Google's ID token to the server, which is the only side that can
 * check it. The browser never decides who the token says you are.
 */
export function postGoogle(credential: string): Promise<User> {
  return apiRequest<User>("/auth/google", { method: "POST", body: { credential } });
}

export function postLogout(): Promise<void> {
  return apiRequest<void>("/auth/logout", { method: "POST" });
}

export function postRefresh(): Promise<User> {
  return apiRequest<User>("/auth/refresh", { method: "POST" });
}

export function getMe(): Promise<User> {
  return apiRequest<User>("/auth/me");
}
