/**
 * What stands in the Google button's place until Google has drawn it.
 *
 * Exactly the same box — same width, 44px tall, same pill — so the swap moves
 * nothing. Neutral on purpose: it is not a Google button and must not pretend
 * to be one, so there is no Google logo and no Google blue, just the shape the
 * real thing will take and the words it will say.
 *
 * Hidden from assistive technology. The wrapper around it carries aria-busy,
 * which is the honest thing to announce: content is on its way. Reading out a
 * "Continue with Google" that cannot be activated would be worse than silence.
 */
import { useI18n } from "../../i18n/useI18n";

export function GoogleButtonPlaceholder({ width }: { width: number }) {
  const { t } = useI18n();

  return (
    <div
      aria-busy="true"
      aria-hidden="true"
      style={{ width }}
      className="pointer-events-none absolute inset-y-0 left-1/2 flex h-11 -translate-x-1/2 select-none items-center justify-center gap-2.5 overflow-hidden rounded-full border border-line bg-chip"
    >
      {/* Where the logo will be. A plain circle, not a stand-in for theirs. */}
      <span className="h-[18px] w-[18px] flex-none rounded-full bg-line" />
      <span className="text-[14px] font-medium text-muted">{t.auth.continueWithGoogle}</span>

      {/* The sweep. Still under prefers-reduced-motion, where a repeating
          animation is exactly what someone has asked not to see. */}
      <span
        aria-hidden="true"
        className="absolute inset-0 animate-shimmer bg-gradient-to-r from-transparent via-shimmer to-transparent motion-reduce:animate-none motion-reduce:hidden"
      />
    </div>
  );
}
