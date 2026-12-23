import { useEffect, useState } from "react";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { InfoNote } from "../../components/auth/InfoNote";
import { Spinner } from "../../components/auth/Spinner";
import { useAdminSession } from "../../features/admin/useAdminSession";
import { usePageTitle } from "../../lib/use-page-title";

/**
 * A placeholder for the dashboard.
 *
 * It exists so there is something behind the owner's door to land on and test
 * against — who is signed in, and a way to stop being. The sidebar and the
 * sections that belong here come in a later stage; this page is deliberately
 * the smallest thing that proves the sign-in works end to end.
 */
export function AdminHomePage() {
  usePageTitle("Dashboard");

  const { owner, signOut, recoveryNotice, dismissRecoveryNotice } = useAdminSession();
  const [leaving, setLeaving] = useState(false);

  // Read once and then taken off the session, so it is said on arrival and
  // not again — not on a second visit to this page, and not after a reload.
  const [notice] = useState(recoveryNotice);
  useEffect(() => {
    if (notice !== null) dismissRecoveryNotice();
  }, [notice, dismissRecoveryNotice]);

  // RequireAdmin does not render this without a session, so `owner` is set.
  if (!owner) return null;

  return (
    <>
      <h1 className={AUTH_HEADING}>Dashboard</h1>
      <p className={AUTH_SUBHEADING}>
        Signed in as <span className="font-semibold text-ink">{owner.name}</span>.
      </p>

      {notice === null ? null : (
        <InfoNote>
          You signed in with a recovery code.{" "}
          {notice === 1 ? "You have 1 left." : `You have ${String(notice)} left.`} Each one works
          once.
        </InfoNote>
      )}

      <dl className="mt-8 rounded-[14px] border border-line bg-surface px-4 py-3.5">
        <dt className="text-[13px] text-muted">Email</dt>
        <dd className="mt-1 text-[15px] text-ink">{owner.email}</dd>
      </dl>

      <button
        type="button"
        onClick={() => {
          setLeaving(true);
          void signOut();
        }}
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
