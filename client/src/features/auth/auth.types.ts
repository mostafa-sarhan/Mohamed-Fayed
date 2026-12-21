/** The user object every auth endpoint returns. Shaped by the server. */
export type User = {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: "STUDENT" | "OWNER";
  emailVerified: boolean;
};

export type AuthStatus = "loading" | "authenticated" | "anonymous";

export type SignInInput = { email: string; password: string };
export type SignUpInput = { name: string; email: string; password: string };
