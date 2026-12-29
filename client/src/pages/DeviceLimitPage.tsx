import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AUTH_HEADING_SMALL, AUTH_SUBHEADING } from "../components/auth/auth-text";
import { AuthAction } from "../components/auth/AuthAction";
import { DeviceCard, DevicePill } from "../components/auth/DeviceCard";
import { DeviceList } from "../components/auth/DeviceList";
import { ErrorBanner } from "../components/auth/ErrorBanner";
import { InfoNote } from "../components/auth/InfoNote";
import { describeDeviceError, isChallengeExpired, isDeviceCooldown } from "../features/auth/device-errors";
import { useWhatsAppHref } from "../features/home/use-site-settings";
import { afterSignIn } from "../features/auth/destinations";
import type { DeviceLimitState } from "../features/auth/devices.types";
import { useAuth } from "../features/auth/useAuth";
import { useI18n } from "../i18n/useI18n";
import { useLinks } from "../routes/use-links";
import { usePageTitle } from "../lib/use-page-title";

/**
 * The way out of the one refusal a student cannot fix and cannot wait out.
 *
 * Having run out of device changes means being locked out of a course he has
 * paid for, with no button on the page that helps. The number is the one in
 * the dashboard's Settings; with none saved there is nothing to offer, and
 * the sentence about when it opens stands on its own.
 */
function WhatsAppHelp() {
  const { t } = useI18n();
  const href = useWhatsAppHref();
  if (href === null) return null;

  return (
    <a
      href={`${href}?text=${encodeURIComponent(t.nav.whatsapp.message)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold text-danger underline underline-offset-4"
    >
      {t.errors.devices.whatsappHelp}
    </a>
  );
}

function isDeviceLimitState(value: unknown): value is DeviceLimitState {
  if (typeof value !== "object" || value === null) return false;
  const { devices, next } = value as Record<string, unknown>;
  return Array.isArray(devices) && devices.length > 0 && typeof next === "string";
}

/**
 * The device screen, which is two screens sharing one address.
 *
 * **Arriving mid-sign-in**, because the account is already on two devices:
 * nothing is signed in at this point — the server refused — so everything
 * the page needs arrives in router state, and the right to act comes from
 * the short-lived challenge cookie the refusal set. One of the two has to go
 * before the sign-in can finish.
 *
 * **Opening it signed in**: the devices this account is on, and a way to
 * sign one of them out. This used to be a section of the account page, and
 * when that page went it would have gone with it — which would have taken
 * away the one lever a student has if somebody else is on their account. It
 * is the same subject and the same route, so it is here rather than at a new
 * address nobody would guess either.
 *
 * Signed out and with no state, there is nothing to show and nothing to act
 * with, so it sends you back to sign in.
 */
export function DeviceLimitPage() {
  const { t, lang, locale } = useI18n();
  usePageTitle(t.devices.title);

  const { resolveDevice, user, status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { to } = useLinks();

  const [selected, setSelected] = useState<string | null>(null);
  /* The error itself, not its sentence: the wording is worked out on render,
     so it follows a language switch like everything around it. */
  const [failure, setFailure] = useState<unknown>(null);
  const [working, setWorking] = useState(false);

  const state = location.state as unknown;

  if (!isDeviceLimitState(state)) {
    // Still asking the server who this is: neither branch can be chosen yet,
    // and bouncing to sign-in would throw out a signed-in student.
    if (status === "loading") return null;

    if (user !== null) {
      return (
        <>
          <h1 id="devices-heading" className={AUTH_HEADING_SMALL}>
            {t.devices.title}
          </h1>
          <DeviceList labelledBy="devices-heading" />
          <p className="mt-6 text-center text-[14px] text-muted">
            <Link to={to(user.isEnrolled ? "learn" : "join")} className="font-medium text-muted">
              {t.common.back}
            </Link>
          </p>
        </>
      );
    }

    return <Navigate to={to("login")} replace />;
  }

  const { devices, next } = state;

  async function onContinue(): Promise<void> {
    if (!selected) return;

    setWorking(true);
    setFailure(null);
    try {
      /*
       * Now signed in, so the journey carries on exactly where it was going.
       *
       * The device screen is a stop on the way and not a destination: the
       * same `afterSignIn` that the sign-in form uses decides what comes
       * next, from the same `next` and the same account. Deciding it here
       * instead would mean the third-device path and the ordinary one could
       * disagree about where a signed-in student belongs.
       */
      const user = await resolveDevice(selected);
      await navigate(afterSignIn({ user, lang, next }), { replace: true });
    } catch (error) {
      if (isChallengeExpired(error)) {
        // The five minutes are up. Nothing on this page can be used again, so
        // the only honest move is back to the start. The reason travels as a
        // key rather than a sentence, so the sign-in page says it in whatever
        // language that page is being read in.
        await navigate(to("login"), { replace: true, state: { banner: "challengeExpired" } });
        return;
      }
      setFailure(error);
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      <h1 className={AUTH_HEADING_SMALL}>{t.devices.limitHeading}</h1>
      <p className={AUTH_SUBHEADING}>{t.devices.limitSubheading}</p>

      <div className="mt-7">
        <ErrorBanner
          message={failure === null ? null : describeDeviceError(failure, t, locale)}
          {...(isDeviceCooldown(failure) ? { action: <WhatsAppHelp /> } : {})}
        />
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
                suggested={device.suggested === true}
                action={
                  <DevicePill
                    on={on}
                    disabled={working}
                    aria-pressed={on}
                    aria-label={t.devices.signOutNamed(device.label)}
                    onClick={() => setSelected(on ? null : device.id)}
                  >
                    {on ? t.devices.selected : t.devices.signOut}
                  </DevicePill>
                }
              />
            </li>
          );
        })}
      </ul>

      <InfoNote>{t.devices.limitNote}</InfoNote>

      {/* Disabled until a device is chosen, so the control cannot be pressed
          into doing nothing. */}
      <AuthAction
        type="button"
        pending={working}
        pendingLabel={t.devices.signingOut}
        disabled={selected === null}
        onClick={() => void onContinue()}
      >
        {t.devices.continueAction}
      </AuthAction>

      <p className="mt-5 text-center text-[14px] text-muted">
        <Link to={to("login")} className="font-medium text-muted">
          {t.common.cancel}
        </Link>
      </p>
    </>
  );
}
