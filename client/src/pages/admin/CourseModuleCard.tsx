import { DragHandle } from "../../components/admin/DragHandle";
import { MoveButtons } from "../../components/admin/MoveButtons";
import { RowMenu, RowMenuItem } from "../../components/admin/RowMenu";
import type { ModuleSummary } from "../../features/admin/course.api";
import { CourseLessonRow } from "./CourseLessonRow";

/**
 * One module, with its lessons.
 *
 * The card is the drop target for a lesson as well as for another module: a
 * lesson dropped on the header joins the end, which is the only way to reach
 * a module that has nothing in it.
 */
export function CourseModuleCard({
  module,
  number,
  busy,
  settling,
  savingPreview,
  dragging,
  over,
  canUp,
  canDown,
  canStepLesson,
  onRename,
  onDelete,
  onAddLesson,
  onStepModule,
  onStepLesson,
  onPreview,
  onDragStartModule,
  onDragStartLesson,
  onDragEnd,
  onDragOverModule,
  onDragOverLesson,
  onDropModule,
  onDropLesson,
}: {
  module: ModuleSummary;
  number: number;
  /** Blocks moves and switches: another write is already in flight. */
  busy: boolean;
  /** Blocks the destructive and structural actions. Includes an order save. */
  settling: boolean;
  /** The lesson whose Free preview switch is being saved, if any. */
  savingPreview: string | null;
  dragging: { kind: "module" | "lesson"; id: string } | null;
  over: string | null;
  canUp: boolean;
  canDown: boolean;
  canStepLesson: (lessonId: string, direction: "up" | "down") => boolean;
  onRename: () => void;
  onDelete: () => void;
  onAddLesson: () => void;
  onStepModule: (direction: "up" | "down") => void;
  onStepLesson: (lessonId: string, direction: "up" | "down") => void;
  onPreview: (lessonId: string, next: boolean) => void;
  onDragStartModule: (event: React.DragEvent) => void;
  onDragStartLesson: (lessonId: string, event: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOverModule: (event: React.DragEvent) => void;
  onDragOverLesson: (key: string, event: React.DragEvent) => void;
  onDropModule: (event: React.DragEvent) => void;
  onDropLesson: (beforeId: string | null, event: React.DragEvent) => void;
}) {
  const lifted = dragging?.kind === "module" && dragging.id === module.id;

  return (
    <section
      data-sortable={module.id}
      aria-label={`Module ${String(number)}: ${module.title}`}
      className={`overflow-hidden rounded-[18px] bg-surface shadow-[inset_0_0_0_1px_var(--line)] transition-opacity duration-150 ${
        lifted ? "opacity-40" : ""
      } ${over === `module:${module.id}` ? "shadow-[inset_0_0_0_2px_var(--ink)]" : ""}`}
    >
      <div
        draggable={!settling}
        onDragStart={onDragStartModule}
        onDragEnd={onDragEnd}
        onDragOver={onDragOverModule}
        onDrop={onDropModule}
        className="flex items-center gap-3 px-3.5 py-3 nav:px-4"
      >
        <DragHandle className="hidden nav:grid" />

        <span
          aria-hidden="true"
          className="grid h-7 w-7 flex-none place-items-center rounded-[9px] bg-chip text-[13px] font-semibold text-ink"
        >
          {number}
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="m-0 truncate text-[15px] font-semibold tracking-[-0.02em] text-ink">
            {module.title}
          </h2>
          <p className="m-0 text-[13px] text-muted">
            {module.lessons.length === 1 ? "1 lesson" : `${String(module.lessons.length)} lessons`}
          </p>
        </div>

        <MoveButtons
          label={module.title}
          canUp={canUp}
          canDown={canDown}
          busy={busy}
          onUp={() => onStepModule("up")}
          onDown={() => onStepModule("down")}
        />

        {/* Rename used to sit here as a link. It is a menu now because the
            card needs somewhere to put Delete module, and a second link
            beside the first reads as two equal actions when one of them
            throws the module away. It says Edit rather than Rename because
            the same dialog now holds the sentence shown under the module on
            the course page. */}
        <RowMenu label={`More for ${module.title}`}>
          {(close) => (
            <>
              <RowMenuItem
                onClick={() => {
                  close();
                  onRename();
                }}
              >
                Edit
              </RowMenuItem>
              <RowMenuItem
                danger
                onClick={() => {
                  close();
                  onDelete();
                }}
              >
                Delete module
              </RowMenuItem>
            </>
          )}
        </RowMenu>
      </div>

      {module.lessons.length === 0 ? (
        <p
          onDragOver={onDragOverModule}
          onDrop={onDropModule}
          className="m-0 border-t border-line px-4 py-5 text-center text-[13.5px] text-muted"
        >
          No lessons yet.
        </p>
      ) : (
        module.lessons.map((lesson, index) => (
          <CourseLessonRow
            key={lesson.id}
            lesson={lesson}
            number={`${String(number)}.${String(index + 1)}`}
            busy={busy}
            savingPreview={savingPreview === lesson.id}
            canUp={canStepLesson(lesson.id, "up")}
            canDown={canStepLesson(lesson.id, "down")}
            dropBefore={over === `lesson:${lesson.id}`}
            draggable={!settling && dragging?.kind !== "module"}
            onPreview={(next) => onPreview(lesson.id, next)}
            onStep={(direction) => onStepLesson(lesson.id, direction)}
            onDragStart={(event) => onDragStartLesson(lesson.id, event)}
            onDragEnd={onDragEnd}
            onDragOver={(event) => onDragOverLesson(`lesson:${lesson.id}`, event)}
            onDrop={(event) => onDropLesson(lesson.id, event)}
          />
        ))
      )}

      {/* The gap at the bottom: a lesson dropped here goes to the end, which
          is also where a dropped-on-header lesson lands. */}
      <div
        onDragOver={(event) => onDragOverLesson(`end:${module.id}`, event)}
        onDrop={(event) => onDropLesson(null, event)}
        className={`border-t border-line ${
          over === `end:${module.id}` ? "shadow-[inset_0_-2px_0_0_var(--ink)]" : ""
        }`}
      >
        <button
          type="button"
          onClick={onAddLesson}
          disabled={settling}
          className="flex h-12 w-full cursor-pointer items-center gap-2 border-0 bg-transparent px-4 text-left text-[13.5px] font-semibold text-muted transition-colors duration-200 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          >
            <path d="M10 4.5v11M4.5 10h11" />
          </svg>
          Add lesson
        </button>
      </div>
    </section>
  );
}
