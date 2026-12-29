/** The few marks the join, content and payment pages share. */

type Props = { size?: number };

const LINE = {
  viewBox: "0 0 20 20",
  "aria-hidden": true,
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function ArrowGlyph({ size = 18 }: Props) {
  return (
    <svg {...LINE} width={size} height={size} strokeWidth="1.5">
      <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
    </svg>
  );
}

export function TickGlyph({ size = 20 }: Props) {
  return (
    <svg {...LINE} width={size} height={size} strokeWidth="1.9">
      <path d="m4.5 10.5 3.7 3.7 7.3-7.7" />
    </svg>
  );
}

/** The shackle is a path of its own, so it can lift under the mouse. */
export function LockGlyph({ size = 22 }: Props) {
  return (
    <svg {...LINE} width={size} height={size} strokeWidth="1.6">
      <rect x="4" y="9" width="12" height="8.5" rx="2" />
      <path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" />
    </svg>
  );
}

export function PlayGlyph({ size = 18 }: Props) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 3v14l12-7z" fill="currentColor" />
    </svg>
  );
}

export function CardGlyph() {
  return (
    <svg {...LINE} width="26" height="26" strokeWidth="1.6">
      <rect x="2" y="4.5" width="16" height="11" rx="2" />
      <path d="M2 8.3h16M5 12.5h3" />
    </svg>
  );
}

export function PhoneGlyph() {
  return (
    <svg {...LINE} width="26" height="26" strokeWidth="1.6">
      <rect x="5" y="2" width="10" height="16" rx="2.5" />
      <path d="M9 15.2h2" />
    </svg>
  );
}
