/**
 * The ring from the holding page, at whatever size is asked for.
 *
 * `data-keep-motion` opts out of the global reduced-motion rule, which would
 * otherwise stop it dead; globals.css turns it into a slow pulse instead, so a
 * person who asked for less movement still sees that something is happening.
 */
export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <span
      data-keep-motion
      aria-hidden="true"
      className={`block shrink-0 rounded-full border-2 border-current/30 border-t-current motion-safe:animate-spin-ring motion-reduce:animate-pulse-soft ${className}`}
    />
  );
}
