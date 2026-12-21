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
  const { devices, loading, removing, banner, remove } = useDevices();

  return (
    <section className="mt-10">
      <h2 className="m-0 text-[15px] font-semibold text-ink">Your devices</h2>

      <div className="mt-3">
        <ErrorBanner message={banner} />
      </div>

      {loading ? (
        <div className="mt-3 flex h-[76px] items-center gap-2.5 text-[13px] text-muted">
          <Spinner className="h-[18px] w-[18px]" />
          Loading your devices…
        </div>
      ) : (
        <ul className="mt-3 flex list-none flex-col gap-2.5 p-0">
          {devices.map((device) => (
            <li key={device.id}>
              <DeviceCard
                label={device.label}
                lastSeenAt={device.lastSeenAt}
                {...(device.current ? { note: "This device" } : {})}
                action={
                  device.current ? undefined : (
                    <DevicePill
                      disabled={removing !== null}
                      aria-label={`Sign out ${device.label}`}
                      onClick={() => void remove(device.id)}
                    >
                      {removing === device.id ? "Signing out…" : "Sign out"}
                    </DevicePill>
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}

      <InfoNote>
        You can be signed in on two devices. Removing one is possible once every 7 days.
      </InfoNote>
    </section>
  );
}
