/**
 * The arrow on a "back" link.
 *
 * It means a direction, so it turns around in Arabic — `.flip-rtl` in
 * globals.css does that, and it is the only kind of icon that gets it. The
 * brand marks, the clock on an expired link, the mail icon and the media
 * controls all keep pointing the way they were drawn: a play triangle
 * mirrored is a rewind button, and a logo mirrored is a different logo.
 */
export function BackArrow() {
  return (
    <span className="flip-rtl" aria-hidden="true">
      <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
        <path
          d="M16 10H4M8.5 5.5 4 10l4.5 4.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
