import { useRef, useState, type FormEvent } from "react";
import { QrImage, SecretKeyChip } from "../../components/admin/AuthenticatorKey";
import { ExpiredQrNotice } from "../../components/admin/ExpiredQrNotice";
import { CodeField } from "../../components/admin/CodeField";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { InfoNote } from "../../components/auth/InfoNote";
import { PasswordField } from "../../components/auth/PasswordField";
import {
  postRotationConfirm,
  postRotationStart,
  type TotpEnrolment,
} from "../../features/admin/admin.api";
import { MAX_PASSWORD_LENGTH } from "../../features/admin/password-rules";
import { useAccountAction } from "../../features/admin/useAccountAction";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * Moving the authenticator to a new phone.
 *
 * Two steps, and the gap between them is the whole design. Step one proves
 * who is asking — password and a code from the phone they still have. Step
 * two shows a new secret and waits for a code from the *new* app, which is
 * the only thing that can prove the new phone received it.
 *
 * Nothing changes until that second code arrives. The old phone keeps
 * working the entire time, so closing this halfway — losing the new phone
 * between scanning and confirming, changing your mind, a dropped connection
 * — costs nothing at all. The dialog says so, because the fear that it is
 * not true is what makes people put this off.
 *
 * The new secret lives in this component's state and nowhere else. No
 * storage, no URL. A reload loses it, which only means starting over.
 */
export function NewPhoneDialog({
  onClose,
  onMoved,
}: {
  onClose: () => void;
  onMoved: (revokedSessions: number) => void;
}) {
  const { t } = useI18n();
  const words = t.admin.account.newPhone;

  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [usingRecovery, setUsingRecovery] = useState(false);
  const [enrolment, setEnrolment] = useState<TotpEnrolment | null>(null);
  const [newCode, setNewCode] = useState("");
  /** True once a pending secret has been replaced, so the dialog can say so. */
  const [rescan, setRescan] = useState(false);

  const passwordField = useRef<HTMLInputElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const newCodeField = useRef<HTMLInputElement>(null);

  const start = useAccountAction(() => {
    setCode("");
    codeField.current?.focus();
  });

  const confirm = useAccountAction((failure) => {
    setNewCode("");

    // The secret is gone or has gone stale. Leaving the owner looking at a QR
    // code that no longer means anything, typing codes from an app that was
    // never enrolled, is the one outcome worth a special case: send them back
    // to the start, where the button mints a new one.
    if (failure?.restart) {
      // Flagged, not just reset: the next QR code looks exactly like the one
      // that stopped working, and the entry the app is already holding is the
      // reason the codes were refused. See ExpiredQrNotice.
      setRescan(true);
      setEnrolment(null);
      return;
    }

    newCodeField.current?.focus();
  });

  /* -- step two: the new app proves it has the secret -------------------- */

  if (enrolment) {
    const submitNew = (event: FormEvent): void => {
      event.preventDefault();
      if (newCode.length < 6) return;

      void confirm.run(async () => {
        const { revokedSessions } = await postRotationConfirm(newCode);
        onMoved(revokedSessions);
      });
    };

    return (
      <Dialog
        title={words.scanTitle}
        onClose={onClose}
        footer={
          <>
            <DialogSecondary onClick={onClose}>{t.admin.common.cancel}</DialogSecondary>
            <DialogPrimary
              form="new-phone-confirm"
              pending={confirm.pending}
              pendingLabel={t.admin.door.login.checking}
              disabled={newCode.length < 6}
            >
              {words.finish}
            </DialogPrimary>
          </>
        }
      >
        {rescan ? (
          <div className="mb-5">
            <ExpiredQrNotice>{t.admin.door.setup.authenticator.expiredQr}</ExpiredQrNotice>
          </div>
        ) : null}

        <div className="flex justify-center">
          <QrImage src={enrolment.qrDataUrl} />
        </div>

        <p className="mt-4 text-[13px] text-muted">{words.cantScan}</p>
        <div className="mt-2">
          <SecretKeyChip secret={enrolment.secret} />
        </div>

        <form id="new-phone-confirm" onSubmit={submitNew} noValidate className="mt-4">
          <CodeField
            id="new-phone-code"
            ref={newCodeField}
            label={words.newCode}
            value={newCode}
            onChange={setNewCode}
            onComplete={() => {
              /* Submitted by the button: this one changes which phone can
                 sign in, and firing it the instant a sixth digit lands gives
                 nobody a chance to notice they mistyped. */
            }}
            error={confirm.failure?.message ?? null}
            // No recovery code here. This step asks the new phone to prove it
            // has the secret, and a recovery code proves nothing about a
            // phone — accepting one would let anyone holding a list move the
            // authenticator to a device of their own.
            recovery={null}
          />

          <InfoNote flush>{words.confirmNote}</InfoNote>
        </form>
      </Dialog>
    );
  }

  /* -- step one: prove who is asking ------------------------------------- */

  const ready = password.length > 0 && (usingRecovery ? code.trim().length >= 9 : code.length === 6);

  const submitStart = (event: FormEvent): void => {
    event.preventDefault();
    if (!ready) return;

    void start.run(async () => {
      setEnrolment(await postRotationStart({ password, code: code.trim() }));
      setPassword("");
      setCode("");
    });
  };

  return (
    <Dialog
      title={words.startTitle}
      onClose={onClose}
      initialFocus={passwordField}
      footer={
        <>
          <DialogSecondary onClick={onClose}>{t.admin.common.cancel}</DialogSecondary>
          <DialogPrimary
            form="new-phone-start"
            pending={start.pending}
            pendingLabel={t.admin.door.login.checking}
            disabled={!ready}
          >
            {t.admin.door.login.continue}
          </DialogPrimary>
        </>
      }
    >
      <form id="new-phone-start" onSubmit={submitStart} noValidate className="flex flex-col gap-4">
        <PasswordField
          id="new-phone-password"
          ref={passwordField}
          label={words.password}
          autoComplete="current-password"
          maxLength={MAX_PASSWORD_LENGTH}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={start.failure?.badPassword ? "" : undefined}
        />

        <CodeField
          id="new-phone-old-code"
          ref={codeField}
          label={words.code}
          value={code}
          onChange={setCode}
          error={start.failure?.message ?? null}
          recovery={{
            using: usingRecovery,
            onToggle: () => {
              setUsingRecovery((on) => !on);
              setCode("");
              start.clearFailure();
            },
          }}
        />

        <InfoNote flush>{words.startNote}</InfoNote>
      </form>
    </Dialog>
  );
}
