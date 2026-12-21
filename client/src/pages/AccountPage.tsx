import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AUTH_HEADING } from "../components/auth/auth-text";
import { DeviceList } from "../components/auth/DeviceList";
import { Spinner } from "../components/auth/Spinner";
import { useAuth } from "../features/auth/useAuth";
import { usePageTitle } from "../lib/use-page-title";

/**
 * A placeholder for the student area.
 *
 * It exists so there is something behind the sign-in form to land on and test
 * against — who is signed in, and a way to stop being. The real student area
 * replaces it in a later stage.
 */
export function AccountPage() {
  usePageTitle("Account");

  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);

  async function onSignOut(): Promise<void> {
    setLeaving(true);
    await signOut();
    await navigate("/login", { replace: true });
  }

  // RequireAuth does not render this without a session, so `user` is set.
  if (!user) return null;

  return (
    <>
      <h1 className={AUTH_HEADING}>Signed in as {user.name}</h1>

      <dl className="mt-8 rounded-[14px] border border-line bg-surface px-4 py-3.5">
        <dt className="text-[13px] text-muted">Email</dt>
        <dd className="mt-1 text-[15px] text-ink">{user.email}</dd>
      </dl>

      <DeviceList />

      <button
        type="button"
        onClick={() => void onSignOut()}
        disabled={leaving}
        className="mt-8 flex h-[52px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-full border border-field bg-surface text-[15px] font-semibold text-ink transition-colors duration-200 hover:bg-chip disabled:cursor-not-allowed disabled:opacity-40"
      >
        {leaving ? (
          <>
            <Spinner className="h-[18px] w-[18px]" />
            Signing out…
          </>
        ) : (
          "Sign out"
        )}
      </button>
    </>
  );
}
