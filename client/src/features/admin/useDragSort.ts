import { useCallback, useRef, useState } from "react";

/**
 * Dragging rows, with the browser's own drag and drop.
 *
 * No library. The choice is worth stating, because the obvious one — dnd-kit
 * — is good and would have worked: the reason not to is that it would have
 * been carrying the part we are not using. Its value is a keyboard story and
 * an announcement story, and this page already has both, from Move up and
 * Move down, which the design asks for and which work on a touch screen too.
 * What is left for a drag library to supply is pointer dragging, and that is
 * four event handlers and `draggable`, which is what this is.
 *
 * The browser's API has a real limitation — no touch support — and this is
 * exactly the case where that does not matter, because the phone layout has
 * no handle at all and offers the same moves in a menu instead.
 *
 * What is actually needed beyond the events:
 *
 * - `dataTransfer` must be written in `dragstart`, or Firefox never starts a
 *   drag at all. The value is unused; setting it is the ritual.
 * - `dragover` must call `preventDefault`, or the drop never fires.
 * - `dragenter`/`dragleave` pairs do not nest the way one would like, so the
 *   row under the pointer is tracked by id and cleared on `dragend` rather
 *   than counted.
 */

export type DragKind = "module" | "lesson";

export type DragSubject = {
  kind: DragKind;
  id: string;
  /** For a lesson, which module it started in. */
  moduleId?: string;
};

export type DropTarget =
  | { kind: "module"; id: string }
  /** Before a lesson, or at the end of a module when `beforeId` is null. */
  | { kind: "lesson"; moduleId: string; beforeId: string | null };

export function useDragSort(options: {
  onDropLesson: (lessonId: string, moduleId: string, beforeId: string | null) => void;
  onDropModule: (moduleId: string, beforeModuleId: string) => void;
  disabled: boolean;
}) {
  const { onDropLesson, onDropModule, disabled } = options;

  const [dragging, setDragging] = useState<DragSubject | null>(null);
  const [over, setOver] = useState<string | null>(null);

  // Held in a ref as well: Safari empties `dataTransfer` outside the drop
  // handler, so the subject cannot be read back from the event.
  const subject = useRef<DragSubject | null>(null);

  const start = useCallback(
    (next: DragSubject, event: React.DragEvent): void => {
      if (disabled) {
        event.preventDefault();
        return;
      }

      subject.current = next;
      setDragging(next);
      event.dataTransfer.effectAllowed = "move";
      // Firefox refuses to begin a drag unless something is set.
      event.dataTransfer.setData("text/plain", next.id);
    },
    [disabled],
  );

  const end = useCallback((): void => {
    subject.current = null;
    setDragging(null);
    setOver(null);
  }, []);

  /** `dragover` on something droppable: the drop needs this to happen. */
  const overTarget = useCallback(
    (key: string, event: React.DragEvent): void => {
      if (subject.current === null) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setOver(key);
    },
    [],
  );

  const drop = useCallback(
    (target: DropTarget, event: React.DragEvent): void => {
      event.preventDefault();
      const held = subject.current;
      end();
      if (held === null) return;

      if (held.kind === "lesson" && target.kind === "lesson") {
        if (held.id === target.beforeId) return;
        onDropLesson(held.id, target.moduleId, target.beforeId);
        return;
      }

      // A lesson dropped on a module header joins the end of that module,
      // which is what the gap under a collapsed or empty module means.
      if (held.kind === "lesson" && target.kind === "module") {
        onDropLesson(held.id, target.id, null);
        return;
      }

      if (held.kind === "module" && target.kind === "module" && held.id !== target.id) {
        onDropModule(held.id, target.id);
      }
    },
    [end, onDropLesson, onDropModule],
  );

  return { dragging, over, start, end, overTarget, drop };
}
