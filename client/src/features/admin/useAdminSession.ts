import { createContext, useContext } from "react";
import type { AdminAccount } from "./admin.api";

/**
 * `unreachable` is the state the students' side has no equivalent of.
 *
 * There, a failed `GET /auth/me` means "show the signed-out view", and being
 * wrong about it costs a visitor one sign-in. Here it would throw the owner
 * out of their own dashboard because a train went into a tunnel. A request
 * that never arrived says nothing about whether the session is still good, so
 * it gets its own state and a way to ask again.
 */
export type AdminStatus = "loading" | "authenticated" | "anonymous" | "unreachable";

export type AdminSessionValue = {
  status: AdminStatus;
  owner: AdminAccount | null;
  /** Re-reads the session. Used by "Try again" and after signing in. */
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
  /**
   * How many recovery codes are left, when the sign-in just now spent one.
   *
   * In memory and nowhere else, which is exactly the lifetime wanted: the
   * dashboard mentions it on arrival and a reload of that page is a new
   * visit with nothing to say. Passing it through the URL or through
   * `sessionStorage` would both outlive the moment it is about.
   */
  recoveryNotice: number | null;
  noteRecoveryCodesLeft: (left: number) => void;
  dismissRecoveryNotice: () => void;
  /**
   * Why the owner is suddenly back at the door, when there is a reason worth
   * telling them.
   *
   * Five wrong codes ends the session on the server, so the next thing the
   * owner sees is the sign-in page with no explanation at all — which reads
   * as the site having lost their session rather than as the thing they just
   * did. In memory and shown once, like the recovery notice: a reload is a
   * new visit and has nothing to say.
   */
  signOutNotice: string | null;
  /** Drops the session and leaves a line for the sign-in page. */
  endSession: (notice: string) => void;
  dismissSignOutNotice: () => void;
};

export const AdminSessionContext = createContext<AdminSessionValue | null>(null);

export function useAdminSession(): AdminSessionValue {
  const value = useContext(AdminSessionContext);
  if (!value) throw new Error("useAdminSession must be used inside <AdminProvider>");
  return value;
}
