import { useI18n } from "../../i18n/useI18n";

/**
 * The terms, in one picture: a laptop, a phone, and a third screen crossed out.
 *
 * It says the one thing the page is about before a word of it is read, which
 * is why it is beside the heading rather than inside the answers. Drawn in
 * `currentColor`, so it is the panel's own cream in both themes.
 *
 * One image to a screen reader, not fourteen paths: the `role="img"` and its
 * label are the whole of what it means, and the SVG under them is hidden.
 */
export function TwoDevices() {
  const { t } = useI18n();

  return (
    <div className="pl-devices" role="img" aria-label={t.policies.terms.devicesLabel}>
      <svg
        viewBox="20 30 650 270"
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinejoin="round"
        strokeLinecap="round"
        aria-hidden="true"
      >
        {/* The laptop: screen, base, and the play triangle on it. */}
        <rect x="66" y="40" width="300" height="196" rx="16" />
        <path d="M26 262h380l-22 26H48z" />
        <path d="M196 106v64l54 -32z" fill="currentColor" stroke="none" />
        {/* The phone. */}
        <rect x="430" y="118" width="96" height="172" rx="18" />
        <path d="M465 183v42l34 -21z" fill="currentColor" stroke="none" />
        {/* The third: dashed, dimmed, and struck through. */}
        <g className="pl-gone" strokeDasharray="7 8">
          <rect x="556" y="150" width="104" height="138" rx="14" />
          <path d="m586 197 44 44M630 197l-44 44" strokeDasharray="none" />
        </g>
      </svg>
    </div>
  );
}
