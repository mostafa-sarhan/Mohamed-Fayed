import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "../../components/auth/Spinner";
import { ApiError } from "../../lib/http";
import {
  deleteAdminDevice,
  getAdminDevices,
  type AdminDevice,
} from "../../features/admin/admin.api";
import { describeAccountError } from "../../features/admin/account-errors";
import { formatLastSeen, formatShortDay } from "../../features/admin/format-date";
import { useI18n } from "../../i18n/useAdminI18n";
import { Card, CardHeader } from "./AccountCards";
import { SignOutEverywhereDialog } from "./SignOutEverywhereDialog";

/**
 * Where the owner is signed in, and the two ways of ending a session.
 *
 * It loads itself rather than taking a list from the page, because it has to
 * reload on its own several times over — after a password change, after a
 * device is signed out, after a mass sign-out — and because a list that
 * fails to load is its own small problem rather than a reason for the Account
 * page to show nothing at all. So it owns its loading, error and "Try again"
 * states.
 *
 * `reloadKey` is the page's way of saying "something changed, read it again"
 * without lifting the list itself out of here.
 */
export function DevicesCard({
  reloadKey,
  onMessage,
}: {
  reloadKey: number;
  /** Announced on the page, where one live region serves every card. */
  onMessage: (message: string) => void;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.account.devices;
  const clock = t.admin.time;

  const [devices, setDevices] = useState<AdminDevice[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async (): Promise<void> => {
    setProblem(null);

    try {
      const { sessions } = await getAdminDevices();
      if (mounted.current) setDevices(sessions);
    } catch (thrown) {
      if (mounted.current) setProblem(describeAccountError(thrown, t.admin.errors).message);
    }
  }, [t.admin.errors]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  async function signOutOne(device: AdminDevice): Promise<void> {
    if (busyId) return;
    setBusyId(device.id);

    try {
      await deleteAdminDevice(device.id);
      onMessage(words.wasSignedOut(device.device));
    } catch (thrown) {
      // A device that is already gone is the outcome being asked for, not a
      // failure: another browser signed it out, or the thirty days ran out
      // between this list being drawn and the button being pressed. It just
      // leaves the list.
      const failure = describeAccountError(thrown, t.admin.errors);
      if (failure.message !== undefined && !isGone(thrown)) {
        setProblem(failure.message);
      } else {
        onMessage(words.wasAlreadySignedOut(device.device));
      }
    } finally {
      if (mounted.current) setBusyId(null);
      await load();
    }
  }

  const others = devices?.filter((device) => !device.isCurrent) ?? [];

  // This device first, whatever order the server sent. The owner reads this
  // list to find the one they do *not* recognise, and that is easiest when
  // the one they certainly do is always in the same place. Everything else
  // keeps the server's order, which is most recently seen first.
  const listed = devices === null ? null : [...devices].sort(byThisDeviceFirst);

  return (
    <Card>
      <CardHeader
        title={words.title}
        description={words.description}
        action={
          // Hidden rather than disabled when there is nothing to sign out:
          // a button whose whole meaning is "the others" has none when there
          // are no others.
          others.length > 0 ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="h-[34px] flex-none cursor-pointer whitespace-nowrap rounded-full bg-transparent px-3.5 text-[13px] font-semibold text-danger shadow-[inset_0_0_0_1px_var(--danger)] transition-colors duration-200 hover:bg-danger-bg"
            >
              {words.signOutEverywhere}
            </button>
          ) : null
        }
      />

      {devices === null && problem === null ? (
        // A row-shaped placeholder rather than nothing, so the card does not
        // change height the moment the list lands.
        <div className="flex h-[66px] items-center gap-3 border-t border-line px-5 text-[14px] text-muted">
          <Spinner className="h-4 w-4" />
          {words.loading}
        </div>
      ) : null}

      {problem !== null ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
          <p role="alert" className="flex-1 text-[14px] text-danger">
            {problem}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="h-[34px] cursor-pointer rounded-full border-0 bg-chip px-3.5 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line"
          >
            {t.admin.common.tryAgain}
          </button>
        </div>
      ) : null}

      {listed?.map((device) => (
        <div
          key={device.id}
          className="flex items-center gap-3 border-t border-line px-5 py-3.5 nav:px-5"
        >
          <div className="min-w-0 flex-1">
            {/* A device name is whatever the browser reports, which is Latin
                even on an Arabic page: the `<bdi>` lets it keep its own order
                while the line stays the page's, so the name does not swap
                sides with the tag beside it. See CourseModuleCard. */}
            <p className="text-start text-[14px] font-semibold text-ink">
              <bdi dir="auto">{device.device}</bdi>
              {device.isCurrent && (
                <span className="ms-1.5 inline-flex h-6 items-center rounded-full bg-chip px-2.5 text-[12px] font-semibold text-muted">
                  {words.thisDevice}
                </span>
              )}
            </p>
            <p className="mt-0.5 text-[13px] text-muted">
              {words.signedInOn(formatShortDay(device.createdAt, locale) ?? clock.recently)}
              {" \u00b7 "}
              {clock.active(formatLastSeen(device.lastSeenAt, locale, clock))}
            </p>
          </div>

          {!device.isCurrent && (
            <button
              type="button"
              onClick={() => void signOutOne(device)}
              disabled={busyId !== null}
              // 44px tall on a phone, the design's 34px pill from 900px up.
              className="h-11 flex-none cursor-pointer rounded-full border-0 bg-chip px-3.5 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line disabled:cursor-not-allowed disabled:opacity-50 nav:h-[34px]"
            >
              {busyId === device.id ? words.signingOut : words.signOut}
            </button>
          )}
        </div>
      ))}

      {confirming && (
        <SignOutEverywhereDialog
          count={others.length}
          onClose={() => setConfirming(false)}
          onDone={(signedOut) => {
            setConfirming(false);
            onMessage(words.othersSignedOut(signedOut));
            void load();
          }}
        />
      )}
    </Card>
  );
}

/** A 404 that outlived a refresh: the session is not there to end. */
function isGone(thrown: unknown): boolean {
  return thrown instanceof ApiError && thrown.status === 404;
}

/** This device before the rest; otherwise the order they arrived in. */
function byThisDeviceFirst(a: AdminDevice, b: AdminDevice): number {
  return Number(b.isCurrent) - Number(a.isCurrent);
}
