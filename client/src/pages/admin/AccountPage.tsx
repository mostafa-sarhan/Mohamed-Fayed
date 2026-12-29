import { useRef, useState } from "react";
import { formatDay } from "../../features/admin/format-date";
import { useAdminSession } from "../../features/admin/useAdminSession";
import { useI18n } from "../../i18n/useAdminI18n";
import { Card, CardButton, ReadOnlyValue, SettingRow } from "./AccountCards";
import { ChangePasswordDialog } from "./ChangePasswordDialog";
import { DevicesCard } from "./DevicesCard";
import { NewPhoneDialog } from "./NewPhoneDialog";
import { NewRecoveryCodesDialog } from "./NewRecoveryCodesDialog";

type OpenDialog = "password" | "codes" | "phone" | null;

/** The server mints ten at a time, which is the "of 10" in the note. */
const TOTAL_RECOVERY_CODES = 10;

/**
 * The owner's sign-in and security, and for now the whole dashboard.
 *
 * Three cards and four dialogs. The page owns two small things on their
 * behalf: one live region, so a success announced by any of them is read out
 * once from a consistent place, and a counter the device list watches, so
 * changing a password refreshes the list without the list being lifted up
 * here.
 */
export function AccountPage() {
  const { t, locale } = useI18n();
  const words = t.admin.account;
  const numbers = new Intl.NumberFormat(locale);

  const { owner, reload } = useAdminSession();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [devicesKey, setDevicesKey] = useState(0);

  const heading = useRef<HTMLHeadingElement>(null);

  if (!owner) return null;

  const changed = formatDay(owner.passwordChangedAt, locale);
  const connected = formatDay(owner.totpEnabledAt, locale);

  function announce(text: string): void {
    setMessage(text);
  }

  function refreshDevices(): void {
    setDevicesKey((key) => key + 1);
  }

  return (
    <>
      <div className="pt-4 nav:pt-5">
        <h1
          ref={heading}
          tabIndex={-1}
          className="m-0 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none"
        >
          {words.title}
        </h1>
        <p className="mt-2 text-[14px] text-muted">{words.subtitle}</p>
      </div>

      {/* One live region for the page. Every dialog and the device list speak
          through it, so a screen reader hears successes from the same place
          and nothing has to steal focus to be heard. */}
      <p role="status" aria-live="polite" className="sr-only">
        {message}
      </p>

      {message !== null && (
        <div
          className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-ok-bg px-4 py-3 text-[13.5px] leading-[1.45] text-ok"
          // Already announced by the region above; this is the same words
          // for everyone else.
          aria-hidden="true"
        >
          <span className="mt-1.5 h-1.5 w-1.5 flex-none rounded-full bg-current" />
          <span className="flex-1">{message}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            aria-hidden="true"
            tabIndex={-1}
            className="-my-1 -me-1 grid h-7 w-7 flex-none place-items-center rounded-full text-current opacity-70 transition-opacity duration-200 hover:opacity-100"
          >
            <svg width="12" height="12" viewBox="0 0 20 20">
              <path
                d="m5.5 5.5 9 9M14.5 5.5l-9 9"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      )}

      <div className="mt-5 grid gap-3.5 nav:grid-cols-2">
        {/* -- profile ---------------------------------------------------- */}
        <Card>
          <div className="p-5">
            <h2 className="m-0 text-[16px] font-semibold tracking-[-0.02em] text-ink">
              {words.profile.title}
            </h2>
            <p className="mt-1 text-[13.5px] text-muted">{words.profile.description}</p>

            <div className="mt-4 grid gap-3.5 nav:grid-cols-2">
              <ReadOnlyValue label={words.profile.name} value={owner.name} />
              <ReadOnlyValue label={words.profile.email} value={owner.email} />
            </div>

            <SettingRow
              title={words.profile.password}
              note={changed === null ? t.admin.common.notSet : words.profile.changedOn(changed)}
            >
              <CardButton onClick={() => setDialog("password")}>
                {words.profile.changePassword}
              </CardButton>
            </SettingRow>
          </div>
        </Card>

        {/* -- two-step sign-in ------------------------------------------- */}
        <Card>
          <div className="p-5">
            <h2 className="m-0 text-[16px] font-semibold tracking-[-0.02em] text-ink">
              {words.twoStep.title}
            </h2>
            <p className="mt-1 text-[13.5px] leading-[1.45] text-muted">
              {words.twoStep.description}
            </p>

            {/*
              The button is inside the tinted box on a desktop and under it on
              a phone, which is how the design draws each. `nav:contents` is
              what lets one button do both: below 900px the inner wrapper is a
              box with the tint, and from 900px up it stops being a box at all
              and its children become items of the row outside.
            */}
            <div className="mt-4 nav:flex nav:items-center nav:gap-3 nav:rounded-[14px] nav:bg-soft nav:p-3.5 nav:shadow-[inset_0_0_0_1px_var(--line)]">
              <div className="flex flex-col gap-2 rounded-[14px] bg-soft p-3.5 shadow-[inset_0_0_0_1px_var(--line)] nav:contents">
                <span className="inline-flex h-6 w-fit flex-none items-center gap-1.5 rounded-full bg-ok-bg px-2.5 text-[12px] font-semibold text-ok">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                  {words.twoStep.on}
                </span>

                <div className="min-w-0 flex-1">
                  {/* "Authenticator app", not a brand: the server is told a
                      secret, never which app holds it. */}
                  <p className="text-[14px] font-semibold text-ink">{words.twoStep.app}</p>
                  <p className="mt-0.5 text-[13px] text-muted">
                    {connected === null
                      ? words.twoStep.connected
                      : words.twoStep.connectedOn(connected)}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 nav:mt-0 nav:contents">
                <CardButton onClick={() => setDialog("phone")}>
                  {words.twoStep.newPhone}
                </CardButton>
              </div>
            </div>

            <SettingRow
              title={words.twoStep.recoveryCodes}
              note={words.twoStep.codesLeft(
                numbers.format(owner.recoveryCodesLeft),
                numbers.format(TOTAL_RECOVERY_CODES),
              )}
            >
              <CardButton onClick={() => setDialog("codes")}>
                {words.twoStep.makeNewCodes}
              </CardButton>
            </SettingRow>

          </div>
        </Card>

        {/* -- devices ----------------------------------------------------- */}
        <div className="nav:col-span-2">
          <DevicesCard reloadKey={devicesKey} onMessage={announce} />
        </div>
      </div>

      {dialog === "password" && (
        <ChangePasswordDialog
          email={owner.email}
          onClose={() => setDialog(null)}
          onChanged={(revoked) => {
            setDialog(null);
            announce(
              revoked === 0
                ? words.changePassword.done
                : words.changePassword.doneAndSignedOut(revoked),
            );
            refreshDevices();
            void reload();
          }}
        />
      )}

      {dialog === "codes" && (
        <NewRecoveryCodesDialog
          onClose={() => {
            setDialog(null);
            announce(words.newCodes.done);
          }}
          onMade={() => void reload()}
        />
      )}

      {dialog === "phone" && (
        <NewPhoneDialog
          onClose={() => setDialog(null)}
          onMoved={(revoked) => {
            setDialog(null);
            announce(
              revoked === 0 ? words.newPhone.done : words.newPhone.doneAndSignedOut(revoked),
            );
            refreshDevices();
            void reload();
          }}
        />
      )}
    </>
  );
}
