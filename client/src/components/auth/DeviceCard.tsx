import type { ReactNode } from "react";
import { useI18n } from "../../i18n/useI18n";
import { relativeTime } from "../../lib/relative-time";
import { DeviceIcon } from "./DeviceIcon";

const CARD =
  "flex items-center gap-[14px] rounded-[16px] border bg-surface p-4 transition-[border-color,background-color] duration-200";

/**
 * One row of a device list: icon, name, when it was last used, and whatever
 * control belongs on the right.
 *
 * The action is passed in rather than built here because the two lists want
 * different things from the same card — one picks a device, the other signs
 * one out — and the card itself should not know which page it is on.
 */
export function DeviceCard({
  label,
  lastSeenAt,
  selected = false,
  suggested = false,
  note,
  action,
}: {
  label: string;
  lastSeenAt: string;
  selected?: boolean;
  /**
   * The server's guess that this row is this browser, left behind. It adds a
   * line under the label rather than a badge beside it: the label is already
   * the longest thing on the card and the first to be truncated.
   */
  suggested?: boolean;
  /** Replaces the "Last active …" line, for the device you are on. */
  note?: string;
  action?: ReactNode;
}) {
  const { t, locale } = useI18n();

  return (
    <div className={`${CARD} ${selected ? "border-ink" : "border-line"}`}>
      <DeviceIcon label={label} />

      <div className="min-w-0 flex-1">
        <bdi className="block truncate text-[15px] font-semibold text-ink">{label}</bdi>
        <div className="mt-0.5 text-[13px] text-muted">
          {note ?? t.devices.lastActive(relativeTime(lastSeenAt, locale))}
        </div>
        {suggested ? (
          <div className="mt-1 text-[13px] font-semibold text-ink">{t.devices.probablyThis}</div>
        ) : null}
      </div>

      {action}
    </div>
  );
}

const PILL =
  "h-9 flex-none cursor-pointer rounded-full border-0 px-[14px] text-[13px] font-semibold transition-[background-color,color] duration-200 disabled:cursor-not-allowed disabled:opacity-40";

/** The small button on the right of a card. */
export function DevicePill({
  on = false,
  disabled = false,
  onClick,
  children,
  ...rest
}: {
  on?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
} & { "aria-pressed"?: boolean; "aria-label"?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`${PILL} ${on ? "bg-ink text-bg" : "bg-chip text-ink hover:bg-line"}`}
      {...rest}
    >
      {children}
    </button>
  );
}
