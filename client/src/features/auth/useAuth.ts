import { createContext, useContext } from "react";
import type { AuthStatus, SignInInput, SignUpInput, User } from "./auth.types";

export type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  signIn: (input: SignInInput) => Promise<User>;
  signUp: (input: SignUpInput) => Promise<User>;
  /** Exchanges a Google ID token for a session. */
  signInWithGoogle: (credential: string) => Promise<User>;
  /** Signs the chosen device out and takes its place. */
  resolveDevice: (sessionId: string) => Promise<User>;
  signOut: () => Promise<void>;
  /** Re-reads the session from the server. Resolves to null when there is none. */
  refresh: () => Promise<User | null>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}
