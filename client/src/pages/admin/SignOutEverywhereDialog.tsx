import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { postRevokeOtherDevices } from "../../features/admin/admin.api";
import { useAccountAction } from "../../features/admin/useAccountAction";

/**
 * Confirming a sign-out of every other device.
 *
 * No code: the server does not ask for one here, and it is right not to —
 * this ends sessions rather than changing a credential, and the worst it can
 * do to the owner is make them sign in again somewhere. What it does need is
 * a moment's pause, because it is one click from a list of devices and there
 * is nothing to undo it with.
 */
export function SignOutEverywhereDialog({
  count,
  onClose,
  onDone,
}: {
  /** How many other devices there are, so the wording can be specific. */
  count: number;
  onClose: () => void;
  onDone: (signedOut: number) => void;
}) {
  const action = useAccountAction();

  function run(): void {
    void action.run(async () => {
      const { revokedSessions } = await postRevokeOtherDevices();
      onDone(revokedSessions);
    });
  }

  const devices = count === 1 ? "1 other device" : `${String(count)} other devices`;

  return (
    <Dialog
      title="Sign out everywhere else?"
      onClose={onClose}
      footer={
        <>
          <DialogSecondary onClick={onClose}>Cancel</DialogSecondary>
          <DialogPrimary
            tone="danger"
            pending={action.pending}
            pendingLabel="Signing out…"
            onClick={run}
          >
            Sign out everywhere else
          </DialogPrimary>
        </>
      }
    >
      <p className="text-[14px] leading-[1.5] text-muted">
        {devices} will be signed out of the dashboard. This one stays signed in. Anyone using those
        devices will need the password and a code to get back in.
      </p>

      {action.failure ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {action.failure.message}
        </p>
      ) : null}
    </Dialog>
  );
}
