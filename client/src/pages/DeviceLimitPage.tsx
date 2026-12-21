import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AUTH_HEADING_SMALL, AUTH_SUBHEADING } from "../components/auth/auth-text";
import { DeviceCard, DevicePill } from "../components/auth/DeviceCard";
import { ErrorBanner } from "../components/auth/ErrorBanner";
import { InfoNote } from "../components/auth/InfoNote";
import { SubmitButton } from "../components/auth/SubmitButton";
import {
  CHALLENGE_EXPIRED_MESSAGE,
  describeDeviceError,
  isChallengeExpired,
} from "../features/auth/device-errors";
import type { DeviceLimitState } from "../features/auth/devices.types";
import { useAuth } from "../features/auth/useAuth";
import { safeNextPath } from "../lib/safe-next";
import { usePageTitle } from "../lib/use-page-title";

function isDeviceLimitState(value: unknown): value is DeviceLimitState {
  if (typeof value !== "object" || value === null) return false;
  const { devices, next } = value as Record<string, unknown>;
  return Array.isArray(devices) && devices.length > 0 && typeof next === "string";
}

/**
 * Where a sign-in lands when the account is already on two devices.
 *
 * Nothing is signed in at this point — the server refused — so everything the
 * page needs arrives in router state, and the right to act comes from the
 * short-lived challenge cookie the refusal set. Opening the URL directly means
 * neither is there, so it sends you back to sign in.
 */
export function DeviceLimitPage() {
  usePageTitle("Your devices");

  const { resolveDevice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [selected, setSelected] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const state = location.state as unknown;

  if (!isDeviceLimitState(state)) {
    return <Navigate to="/login" replace />;
  }

  const { devices, next } = state;

  async function onContinue(): Promise<void> {
    if (!selected) return;

    setWorking(true);
    setBanner(null);
    try {
      await resolveDevice(selected);
      await navigate(safeNextPath(next), { replace: true });
    } catch (error) {
      if (isChallengeExpired(error)) {
        // The five minutes are up. Nothing on this page can be used again, so
        // the only honest move is back to the start.
        await navigate("/login", { replace: true, state: { banner: CHALLENGE_EXPIRED_MESSAGE } });
        return;
      }
      setBanner(describeDeviceError(error));
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      <h1 className={AUTH_HEADING_SMALL}>You&rsquo;re signed in on two devices</h1>
      <p className={AUTH_SUBHEADING}>
        Your account can be open on two devices at a time. Sign out of one to continue on this
        device.
      </p>

      <div className="mt-7">
        <ErrorBanner message={banner} />
      </div>

      <ul className="mt-7 flex list-none flex-col gap-2.5 p-0">
        {devices.map((device) => {
          const on = selected === device.id;
          return (
            <li key={device.id}>
              <DeviceCard
                label={device.label}
                lastSeenAt={device.lastSeenAt}
                selected={on}
                action={
                  <DevicePill
                    on={on}
                    disabled={working}
                    aria-pressed={on}
                    aria-label={`Sign out ${device.label}`}
                    onClick={() => setSelected(on ? null : device.id)}
                  >
                    {on ? "Selected" : "Sign out"}
                  </DevicePill>
                }
              />
            </li>
          );
        })}
      </ul>

      <InfoNote>
        You can remove a device once every 7 days. If you&rsquo;re stuck, message us on WhatsApp.
      </InfoNote>

      <div className="mt-6">
        {/* Disabled until a device is chosen, so the control cannot be pressed
            into doing nothing. */}
        <SubmitButton
          type="button"
          pending={working}
          pendingLabel="Signing out…"
          disabled={selected === null}
          onClick={() => void onContinue()}
        >
          Sign out and continue
        </SubmitButton>
      </div>

      <p className="mt-5 text-center text-[14px] text-muted">
        <Link to="/login" className="font-medium text-muted">
          Cancel
        </Link>
      </p>
    </>
  );
}
