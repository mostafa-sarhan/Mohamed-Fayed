import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { postRevokeOtherDevices } from "../../features/admin/admin.api";
import { useAccountAction } from "../../features/admin/useAccountAction";
import { useI18n } from "../../i18n/useAdminI18n";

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
  const { t } = useI18n();
  const words = t.admin.account.signOutEverywhere;

  const action = useAccountAction();

  function run(): void {
    void action.run(async () => {
      const { revokedSessions } = await postRevokeOtherDevices();
      onDone(revokedSessions);
    });
  }

  return (
    <Dialog
      title={words.title}
      onClose={onClose}
      footer={
        <>
          <DialogSecondary onClick={onClose}>{t.admin.common.cancel}</DialogSecondary>
          <DialogPrimary
            tone="danger"
            pending={action.pending}
            pendingLabel={words.pending}
            onClick={run}
          >
            {words.submit}
          </DialogPrimary>
        </>
      }
    >
      <p className="text-[14px] leading-[1.5] text-muted">{words.body(words.devices(count))}</p>

      {action.failure ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {action.failure.message}
        </p>
      ) : null}
    </Dialog>
  );
}
