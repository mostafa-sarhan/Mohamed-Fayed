import { useRef, useState, type FormEvent } from "react";
import { CodeField } from "../../components/admin/CodeField";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { RecoveryCodes } from "../../components/admin/RecoveryCodes";
import { InfoNote } from "../../components/auth/InfoNote";
import { postNewRecoveryCodes } from "../../features/admin/admin.api";
import { useAccountAction } from "../../features/admin/useAccountAction";

/**
 * Making a new set of recovery codes.
 *
 * Two views in one dialog: ask, then show. The second one is the reason this
 * is not just another form — it holds ten strings that exist nowhere else in
 * the world once this dialog closes, so until the box is ticked the dialog
 * refuses to close at all. No Escape, no click on the dark area, no X. The
 * one way out says what it is agreeing to.
 */
export function NewRecoveryCodesDialog({
  onClose,
  onMade,
}: {
  onClose: () => void;
  /** Called when the codes are made, so the count on the page can catch up. */
  onMade: () => void;
}) {
  const [code, setCode] = useState("");
  const [usingRecovery, setUsingRecovery] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);

  const codeField = useRef<HTMLInputElement>(null);

  const action = useAccountAction(() => {
    setCode("");
    codeField.current?.focus();
  });

  const ready = usingRecovery ? code.trim().length >= 9 : code.length === 6;

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!ready) return;

    void action.run(async () => {
      const { recoveryCodes } = await postNewRecoveryCodes(code.trim());
      setCodes(recoveryCodes);
      onMade();
    });
  }

  function finish(): void {
    setCodes(null);
    onClose();
  }

  if (codes) {
    return (
      <Dialog
        title="Your new recovery codes"
        // Not dismissable until they are saved: a stray tap outside is how
        // someone loses the only copy of ten codes that cannot be fetched
        // again. The footer button is the way out, and it says why.
        dismissable={false}
        onClose={finish}
        footer={
          <DialogPrimary disabled={!saved} onClick={finish}>
            Done
          </DialogPrimary>
        }
      >
        <p className="text-[14px] leading-[1.5] text-muted">
          Your old codes no longer work. Each of these signs you in once if you lose your phone.
        </p>

        <RecoveryCodes codes={codes} saved={saved} onSavedChange={setSaved} compact />
      </Dialog>
    );
  }

  return (
    <Dialog
      title="Make new codes"
      onClose={onClose}
      initialFocus={codeField}
      footer={
        <>
          <DialogSecondary onClick={onClose}>Cancel</DialogSecondary>
          <DialogPrimary
            form="new-recovery-codes"
            pending={action.pending}
            pendingLabel="Making…"
            disabled={!ready}
          >
            Make new codes
          </DialogPrimary>
        </>
      }
    >
      <form id="new-recovery-codes" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <InfoNote flush>
          Your current recovery codes will stop working, including any you have written down.
        </InfoNote>

        <CodeField
          id="new-codes-code"
          ref={codeField}
          label="Code from your authenticator app"
          value={code}
          onChange={setCode}
          error={action.failure?.message ?? null}
          recovery={{
            using: usingRecovery,
            onToggle: () => {
              setUsingRecovery((on) => !on);
              setCode("");
              action.clearFailure();
            },
          }}
        />
      </form>
    </Dialog>
  );
}
