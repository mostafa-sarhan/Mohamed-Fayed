/** The user object every auth endpoint returns. Shaped by the server. */
export type User = {
  id: string;
  /**
   * Null for anyone who signed up with an email and a password, which is
   * everyone but a Google account and the owner. No student-facing screen
   * prints it in any case: the account is an icon and an address.
   */
  name: string | null;
  email: string;
  avatarUrl: string | null;
  role: "STUDENT" | "OWNER";
  emailVerified: boolean;
  /** A live enrolment: access to the course right now. */
  isEnrolled: boolean;
};

export type AuthStatus = "loading" | "authenticated" | "anonymous";

export type SignInInput = { email: string; password: string };
/** An email and a password. Signing up asks for nothing else. */
export type SignUpInput = { email: string; password: string };
