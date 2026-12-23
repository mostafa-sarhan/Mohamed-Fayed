/**
 * The six dots that say a row can be dragged.
 *
 * A `<span>`, not a button: it is the thing the pointer takes hold of, and
 * dragging is the only thing it does. Keyboard users get Move up and Move
 * down, which actually work with a keyboard — a drag handle that responds to
 * the arrow keys is a worse version of two buttons, and it is invisible until
 * it is focused.
 *
 * So this is `aria-hidden`: announcing a control that does nothing for the
 * person hearing it is noise. The real controls are beside it.
 */
export function DragHandle({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid w-[18px] flex-none cursor-grab place-items-center text-field active:cursor-grabbing ${className}`}
    >
      <svg width="10" height="16" viewBox="0 0 10 16">
        <g fill="currentColor">
          <circle cx="2" cy="3" r="1.4" />
          <circle cx="8" cy="3" r="1.4" />
          <circle cx="2" cy="8" r="1.4" />
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="2" cy="13" r="1.4" />
          <circle cx="8" cy="13" r="1.4" />
        </g>
      </svg>
    </span>
  );
}
