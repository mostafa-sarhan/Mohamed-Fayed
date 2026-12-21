import { isHandheld } from "./device-shape";

/** The design's two device glyphs. A phone for a phone, a laptop otherwise. */

export function DeviceIcon({ label }: { label: string }) {
  return (
    <span
      className="grid h-11 w-11 flex-none place-items-center rounded-full bg-chip text-ink"
      aria-hidden="true"
    >
      {isHandheld(label) ? (
        <svg width="20" height="20" viewBox="0 0 20 20">
          <rect
            x="5.5"
            y="2.5"
            width="9"
            height="15"
            rx="2.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path d="M9 14.75h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      ) : (
        <svg width="20" height="20" viewBox="0 0 20 20">
          <rect
            x="3.5"
            y="4.5"
            width="13"
            height="9"
            rx="1.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M1.75 15.75h16.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      )}
    </span>
  );
}
