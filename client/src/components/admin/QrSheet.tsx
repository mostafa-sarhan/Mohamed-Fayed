import { SubmitButton } from "../auth/SubmitButton";
import { useI18n } from "../../i18n/useAdminI18n";
import { QrImage, SecretKeyLines } from "./AuthenticatorKey";
import { Dialog } from "./Dialog";

/**
 * The QR code, for a phone.
 *
 * It exists because of a problem the desktop page does not have: you cannot
 * scan a code with the phone that is showing it. On a phone the setup page
 * leads with "Open authenticator app", and this is the way out for someone
 * whose authenticator lives on a second phone or a tablet.
 *
 * The modal behaviour — focus in, Tab trapped, Escape, focus back, the page
 * behind held still — is all `Dialog`'s, which is where it belongs now that
 * the Account page needs the same four times over.
 */
export function QrSheet({
  qrDataUrl,
  secret,
  onClose,
}: {
  qrDataUrl: string;
  secret: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const words = t.admin.door.setup.authenticator;

  return (
    <Dialog
      title={words.sheetTitle}
      onClose={onClose}
      footer={
        <SubmitButton type="button" pending={false} pendingLabel="" onClick={onClose}>
          {t.admin.common.done}
        </SubmitButton>
      }
    >
      <div className="flex justify-center pt-2">
        <QrImage src={qrDataUrl} size={240} />
      </div>

      <p className="mt-5 text-center text-[13px] text-muted">{words.sheetKeyLead}</p>
      <div className="mt-1.5">
        <SecretKeyLines secret={secret} />
      </div>
    </Dialog>
  );
}
