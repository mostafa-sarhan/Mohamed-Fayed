import { describeDeviceError } from "../../features/auth/device-errors";
import { useI18n } from "../../i18n/useI18n";
import { DeviceCard, DevicePill } from "./DeviceCard";
import { ErrorBanner } from "./ErrorBanner";
import { InfoNote } from "./InfoNote";
import { Spinner } from "./Spinner";
import { useDevices } from "../../features/auth/use-devices";

/**
 * "Your devices": the list, and the way to sign one of them out.
 *
 * The device you are on has no sign-out pill: ending it is what the sign-out
 * button does, and it costs none of the one device change a week.
 *
 * `labelledBy` is for the page where this *is* the page — the device screen
 * — and names the heading that is already above it. Two headings reading
 * "Your devices", one under the other, is what you get otherwise.
 */
export function DeviceList({ labelledBy }: { labelledBy?: string } = {}) {
  const { t, locale } = useI18n();
  const { devices, loading, removing, failure, remove } = useDevices();

  return (
    <section
      className={labelledBy === undefined ? "mt-10" : "mt-6"}
      {...(labelledBy === undefined ? {} : { "aria-labelledby": labelledBy })}
    >
      {labelledBy === undefined ? (
        <h2 className="m-0 text-[15px] font-semibold text-ink">{t.devices.listHeading}</h2>
      ) : null}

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
