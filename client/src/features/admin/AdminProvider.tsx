import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Outlet } from "react-router-dom";
import { ApiError } from "../../lib/http";
import {
  getAdminAccount,
  onAdminSignedOut,
  postAdminLogout,
  type AdminAccount,
} from "./admin.api";
import { AdminSessionContext, type AdminSessionValue, type AdminStatus } from "./useAdminSession";

/**
 * Whether the owner is signed in, for the pages behind the door.
 *
 * A layout route rather than a wrapper in main.tsx, which is the point: the
 * students' `AuthProvider` sits over their own branch of the router and this
 * one sits over this branch, so neither mounts on the other's pages and
 * nothing asks `/auth/me` who is reading the dashboard.
 *
 * Like the students' provider it has no token to keep — the session is in
 * httpOnly cookies — so the only way to know is to ask. `GET /admin/account`
 * goes through the admin client, which refreshes a lapsed access token
 * underneath without the page noticing.
 */
export function AdminProvider() {
  const [status, setStatus] = useState<AdminStatus>("loading");
  const [owner, setOwner] = useState<AdminAccount | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<number | null>(null);
  const [signOutNotice, setSignOutNotice] = useState<string | null>(null);

  // Stops a reply that arrives after the page has gone from writing state.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const forget = useCallback((): void => {
    if (!mounted.current) return;
    setOwner(null);
    setStatus("anonymous");
    setRecoveryNotice(null);
  }, []);

  /** The same, with something to say about it on the way out. */
  const endSession = useCallback(
    (notice: string): void => {
      forget();
      setSignOutNotice(notice);
    },
    [forget],
  );

  const dismissSignOutNotice = useCallback((): void => {
    setSignOutNotice(null);
  }, []);

  const noteRecoveryCodesLeft = useCallback((left: number): void => {
    setRecoveryNotice(left);
  }, []);

  const dismissRecoveryNotice = useCallback((): void => {
    setRecoveryNotice(null);
  }, []);

  const read = useCallback(async (): Promise<void> => {
    try {
      const account = await getAdminAccount();
      if (!mounted.current) return;
      setOwner(account);
      setStatus("authenticated");
    } catch (error) {
      if (!mounted.current) return;

      // A request that never arrived, or a server that broke, is not an
      // answer about the session. Saying "signed out" here would be a guess,
      // and the wrong one makes the dashboard unusable on a bad connection.
      if (error instanceof ApiError && error.isUnreachable) {
        setOwner(null);
        setStatus("unreachable");
        return;
      }

      forget();
    }
  }, [forget]);

  // The client decides a session is gone — a refresh that failed, or a retry
  // refused with a fresh token — so state follows without every caller
  // having to notice.
  useEffect(() => onAdminSignedOut(forget), [forget]);

  useEffect(() => {
    void read();
  }, [read]);

  const signOut = useCallback(async (): Promise<void> => {
    try {
      await postAdminLogout();
    } catch {
      // The server may already have ended it, or be unreachable. Either way
      // this browser is signing out: clearing state regardless is what stops
      // someone being stuck looking at a signed-in page they cannot leave.
    } finally {
      forget();
    }
  }, [forget]);

  const value = useMemo<AdminSessionValue>(
    () => ({
      status,
      owner,
      reload: read,
      signOut,
      recoveryNotice,
      noteRecoveryCodesLeft,
      dismissRecoveryNotice,
      signOutNotice,
      endSession,
      dismissSignOutNotice,
    }),
    [
      status,
      owner,
      read,
      signOut,
      recoveryNotice,
      noteRecoveryCodesLeft,
      dismissRecoveryNotice,
      signOutNotice,
      endSession,
      dismissSignOutNotice,
    ],
  );

  return (
    <AdminSessionContext.Provider value={value}>
      <Outlet />
    </AdminSessionContext.Provider>
  );
}
