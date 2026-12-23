/** The line icons beside the dashboard's navigation entries. */

const SHARED = {
  width: 18,
  height: 18,
  viewBox: "0 0 20 20",
  "aria-hidden": true,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  className: "flex-none",
} as const;

export function OverviewIcon() {
  return (
    <svg {...SHARED}>
      <path d="M3.5 3.5h5v6h-5zM11.5 3.5h5v3.5h-5zM11.5 10h5v6.5h-5zM3.5 12.5h5v4h-5z" />
    </svg>
  );
}

export function StudentsIcon() {
  return (
    <svg {...SHARED}>
      <circle cx="8" cy="7" r="3" />
      <path d="M2.5 16.5c.8-2.8 3-4.2 5.5-4.2s4.7 1.4 5.5 4.2M13 4.2a3 3 0 0 1 0 5.6M14.5 12.6c1.5.5 2.6 1.8 3 3.9" />
    </svg>
  );
}

export function PaymentsIcon() {
  return (
    <svg {...SHARED}>
      <rect x="2.5" y="4.5" width="15" height="11" rx="2" />
      <path d="M2.5 8h15M5.5 12.5h3" />
    </svg>
  );
}

export function CourseIcon() {
  return (
    <svg {...SHARED}>
      <path d="M3 4.5h9.5a2 2 0 0 1 2 2v10H5a2 2 0 0 1-2-2zM14.5 6.5H17v8.5" />
      <path d="M6.5 8.5l3 1.8-3 1.8z" />
    </svg>
  );
}

export function CouponsIcon() {
  return (
    <svg {...SHARED}>
      <path d="M3 6.5a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 17 6.5v1.5a2 2 0 0 0 0 4v1.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 13.5V12a2 2 0 0 0 0-4z" />
      <path d="M8 8.5h.01M12 11.5h.01M12 8l-4 4" />
    </svg>
  );
}

export function HomePageIcon() {
  return (
    <svg {...SHARED}>
      <path d="M3.5 9 10 3.5 16.5 9v7.5h-13z" />
      <path d="M8 16.5v-4h4v4" />
    </svg>
  );
}

export function SettingsIcon() {
  return (
    <svg {...SHARED}>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
    </svg>
  );
}

export function PersonIcon() {
  return (
    <svg {...SHARED}>
      <circle cx="10" cy="7" r="3.2" />
      <path d="M3.5 17c1-3 3.5-4.5 6.5-4.5s5.5 1.5 6.5 4.5" />
    </svg>
  );
}
