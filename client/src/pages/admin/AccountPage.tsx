import { useRef, useState } from "react";
import { formatDay } from "../../features/admin/format-date";
import { useAdminSession } from "../../features/admin/useAdminSession";
import { Card, CardButton, ReadOnlyValue, SettingRow } from "./AccountCards";
import { ChangePasswordDialog } from "./ChangePasswordDialog";
import { DevicesCard } from "./DevicesCard";
import { NewPhoneDialog } from "./NewPhoneDialog";
import { NewRecoveryCodesDialog } from "./NewRecoveryCodesDialog";

type OpenDialog = "password" | "codes" | "phone" | null;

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
  const { owner, reload } = useAdminSession();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [devicesKey, setDevicesKey] = useState(0);

  const heading = useRef<HTMLHeadingElement>(null);

  if (!owner) return null;

  const changed = formatDay(owner.passwordChangedAt);
  const connected = formatDay(owner.totpEnabledAt);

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
          Account
        </h1>
        <p className="mt-2 text-[14px] text-muted">Your sign-in and security.</p>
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
            className="-my-1 -mr-1 grid h-7 w-7 flex-none place-items-center rounded-full text-current opacity-70 transition-opacity duration-200 hover:opacity-100"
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
            <h2 className="m-0 text-[16px] font-semibold tracking-[-0.02em] text-ink">Profile</h2>
            <p className="mt-1 text-[13.5px] text-muted">Used to sign in to the dashboard.</p>

            <div className="mt-4 grid gap-3.5 nav:grid-cols-2">
              <ReadOnlyValue label="Name" value={owner.name} />
              <ReadOnlyValue label="Email" value={owner.email} />
            </div>

            <SettingRow
              title="Password"
              note={changed === null ? "Not set yet" : `Changed ${changed}`}
            >
              <CardButton onClick={() => setDialog("password")}>Change password</CardButton>
            </SettingRow>
          </div>
        </Card>

        {/* -- two-step sign-in ------------------------------------------- */}
        <Card>
          <div className="p-5">
            <h2 className="m-0 text-[16px] font-semibold tracking-[-0.02em] text-ink">
              Two-step sign-in
            </h2>
            <p className="mt-1 text-[13.5px] leading-[1.45] text-muted">
              A 6-digit code from your phone every time you sign in.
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
                  On
                </span>

                <div className="min-w-0 flex-1">
                  {/* "Authenticator app", not a brand: the server is told a
                      secret, never which app holds it. */}
                  <p className="text-[14px] font-semibold text-ink">Authenticator app</p>
                  <p className="mt-0.5 text-[13px] text-muted">
                    {connected === null ? "Connected" : `Connected ${connected}`}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 nav:mt-0 nav:contents">
                <CardButton onClick={() => setDialog("phone")}>Move to a new phone</CardButton>
              </div>
            </div>

            <SettingRow
              title="Recovery codes"
              note={`${String(owner.recoveryCodesLeft)} of 10 left. Use one if you lose your phone.`}
            >
              <CardButton onClick={() => setDialog("codes")}>Make new codes</CardButton>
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
                ? "Your password was changed."
                : `Your password was changed, and ${String(revoked)} other ${
                    revoked === 1 ? "device was" : "devices were"
                  } signed out.`,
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
            announce("Your new recovery codes are ready.");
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
              revoked === 0
                ? "Your new phone is set up. Use it the next time you sign in."
                : `Your new phone is set up, and ${String(revoked)} other ${
                    revoked === 1 ? "device was" : "devices were"
                  } signed out. Use the new phone the next time you sign in.`,
            );
            refreshDevices();
            void reload();
          }}
        />
      )}
    </>
  );
}
