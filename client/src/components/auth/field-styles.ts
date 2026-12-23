/**
 * The shared look of the auth inputs, from designs/auth.
 *
 * `focus:outline-none` replaces the global focus outline with the design's own
 * treatment: the border goes from grey to ink and a 4px wash appears around
 * it. That is a clear enough change to stand in for the outline — the point is
 * that focus is obvious, not which property draws it.
 */
export const INPUT_CLASSES = [
  "w-full h-[52px] px-4 rounded-[14px] border bg-surface text-ink",
  // 16px on phones and 15px from 900px up, which is what both sets of design
  // files say — and the reason they say it: iOS Safari zooms the page when a
  // focused field is under 16px, and the zoom does not go back on blur.
  "text-[16px] nav:text-[15px] tracking-[-0.01em] placeholder:text-muted placeholder:opacity-80",
  "transition-[border-color,box-shadow] duration-200",
  "focus:outline-none focus:shadow-[0_0_0_4px_var(--ring)]",
].join(" ");

/**
 * The resting border, or the error one — and what focus does to each.
 *
 * The focus colour belongs here rather than in INPUT_CLASSES because Tailwind
 * emits `focus:` utilities after plain ones, so a shared `focus:border-ink`
 * would beat `border-danger` and a focused invalid field would stop looking
 * invalid. The design puts `.bad` after `:focus` for the same reason. Focus is
 * still obvious on an invalid field: the ring appears either way.
 */
export function borderClass(invalid: boolean): string {
  return invalid ? "border-danger focus:border-danger" : "border-field focus:border-ink";
}

export const LABEL_ROW = "flex items-baseline justify-between mb-2 text-[14px] font-medium text-ink";
export const HINT = "mt-2 text-[13px] text-muted";
export const ERROR_TEXT = "mt-2 text-[13px] text-danger";
