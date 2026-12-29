import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { onSignedOut } from "../../lib/api";
import { getMe, postGoogle, postLogin, postLogout, postRegister } from "./auth.api";
import { postResolveDevice } from "./devices.api";
import type { AuthStatus, SignInInput, SignUpInput, User } from "./auth.types";
import { AuthContext, type AuthContextValue } from "./useAuth";
import { oweSpamNotice } from "./spam-notice";

/**
 * Who is signed in, for the whole app.
 *
 * There is no token to keep: the session lives in httpOnly cookies, so the
 * only way to know who you are is to ask the server. That happens once on
 * start, and the answer is cached here. GET /auth/me goes through the usual
 * request path, so an access token that lapsed while the tab was closed is
 * refreshed silently and the person stays signed in.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<User | null>(null);

  const adopt = useCallback((next: User): User => {
    setUser(next);
    setStatus("authenticated");
    return next;
  }, []);

  const forget = useCallback((): void => {
    setUser(null);
    setStatus("anonymous");
  }, []);

  const refresh = useCallback(async (): Promise<User | null> => {
    try {
      return adopt(await getMe());
    } catch {
      // Any failure here means "not signed in as far as this app is
      // concerned". A network outage reads the same as a dead session, and
      // showing the signed-out view is the honest answer either way.
      forget();
      return null;
    }
  }, [adopt, forget]);

  // The API layer decides a session is gone — a refresh that failed, or a
  // retry refused with a fresh token — so state follows without every caller
  // having to notice.
  useEffect(() => onSignedOut(forget), [forget]);

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const me = await getMe();
        if (active) adopt(me);
      } catch {
        if (active) forget();
      }
    })();

    return () => {
      active = false;
    };
  }, [adopt, forget]);

  const signIn = useCallback(
    async (input: SignInInput) => adopt(await postLogin(input)),
    [adopt],
  );

  /*
   * Registering sends a confirmation email, so it owes the spam notice.
   *
   * Noted here rather than in the two pages that sign people up — the
   * account page and the join page — because it is a fact about what the
   * server just did, not about which form asked it to, and a third sign-up
   * form added later would otherwise go without.
   */
  const signUp = useCallback(
    async (input: SignUpInput) => {
      const user = adopt(await postRegister(input));
      oweSpamNotice(input.email.trim());
      return user;
    },
    [adopt],
  );

  const signInWithGoogle = useCallback(
    async (credential: string) => adopt(await postGoogle(credential)),
    [adopt],
  );

  const resolveDevice = useCallback(
    async (sessionId: string) => adopt(await postResolveDevice(sessionId)),
    [adopt],
  );

  const signOut = useCallback(async (): Promise<void> => {
    try {
      await postLogout();
    } catch {
      // The server may already have ended it, or be unreachable. Either way
      // this browser is signing out: clearing state regardless is what stops
      // someone being stuck looking at a signed-in page they cannot leave.
    } finally {
      forget();
    }
  }, [forget]);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, signIn, signUp, signInWithGoogle, resolveDevice, signOut, refresh }),
    [status, user, signIn, signUp, signInWithGoogle, resolveDevice, signOut, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
