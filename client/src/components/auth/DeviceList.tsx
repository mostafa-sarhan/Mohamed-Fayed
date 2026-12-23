import { describeDeviceError } from "../../features/auth/device-errors";
import { useI18n } from "../../i18n/useI18n";
import { DeviceCard, DevicePill } from "./DeviceCard";
import { ErrorBanner } from "./ErrorBanner";
import { InfoNote } from "./InfoNote";
import { Spinner } from "./Spinner";
import { useDevices } from "../../features/auth/use-devices";

/**
 * "Your devices" on the account page.
 *
 * The device you are on has no sign-out pill: ending it is what the sign-out
 * button does, and it costs none of the one device change a week.
 */
export function DeviceList() {
  const { t, locale } = useI18n();
  const { devices, loading, removing, failure, remove } = useDevices();

  return (
    <section className="mt-10">
      <h2 className="m-0 text-[15px] font-semibold text-ink">{t.devices.listHeading}</h2>

      <div className="mt-3">
        <ErrorBanner message={failure === null ? null : describeDeviceError(failure, t, locale)} />
      </div>

      {loading ? (
        <div className="mt-3 flex h-[76px] items-center gap-2.5 text-[13px] text-muted">
          <Spinner className="h-[18px] w-[18px]" />
          {t.devices.loading}
        </div>
      ) : (
        <ul className="mt-3 flex list-none flex-col gap-2.5 p-0">
          {devices.map((device) => (
            <li key={device.id}>
              <DeviceCard
                label={device.label}
                lastSeenAt={device.lastSeenAt}
                {...(device.current ? { note: t.devices.thisDevice } : {})}
                action={
                  device.current ? undefined : (
                    <DevicePill
                      disabled={removing !== null}
                      aria-label={t.devices.signOutNamed(device.label)}
                      onClick={() => void remove(device.id)}
                    >
                      {removing === device.id ? t.devices.signingOut : t.devices.signOut}
                    </DevicePill>
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}

      <InfoNote>{t.devices.listNote}</InfoNote>
    </section>
  );
}
