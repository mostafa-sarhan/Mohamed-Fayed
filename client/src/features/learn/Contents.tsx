import { moduleNumber } from "../course/numbering";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import type { Outline, OutlineLesson } from "./learn.types";

type Props = {
  outline: Outline;
  /** Which lesson is open, or null on the course page itself. */
  currentId: string | null;
  /** Builds the address of a lesson in the current language. */
  hrefFor: (lessonId: string) => string;
  /** Closes the sheet on a phone. Nothing on a wide screen. */
  onFollow?: () => void;
};

/**
 * Every module and lesson, with what has been finished.
 *
 * The modules collapse, and the one holding the open lesson starts open —
 * sixteen modules of three lessons each is a list a student would otherwise
 * have to scroll past to reach the one they are in.
 */
export function Contents({ outline, currentId, hrefFor, onFollow }: Props) {
  const { t } = useI18n();

  return (
    <nav aria-label={t.learn.contents} className="pb-8">
      {outline.modules.map((module, index) => {
        const done = module.lessons.filter((lesson) => lesson.isCompleted).length;
        const holdsCurrent = module.lessons.some((lesson) => lesson.id === currentId);

        return (
          <details
            key={module.id}
            // The open module follows the lesson, so arriving at a lesson deep
            // in the course does not open on a list of closed modules.
            open={holdsCurrent || (currentId === null && index === 0)}
            className="group border-b border-line"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:content-none hover:bg-chip">
              <span className="min-w-0">
                <span className="block text-[13px] text-muted">
                  {t.learn.moduleLabel(moduleNumber(index), done, module.lessons.length)}
                </span>
                {/* His name, at his length and in its own direction. It
                    wraps rather than being truncated: the contents list is
                    how a student finds a lesson, and half a name is not
                    something you can look for. */}
                <span
                  dir="auto"
                  className="mt-0.5 block text-[16px] font-semibold text-fg [overflow-wrap:anywhere]"
                >
                  {module.title}
                </span>
              </span>
              <svg
                width="18"
                height="18"
                viewBox="0 0 20 20"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="shrink-0 text-muted transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
              >
                <path d="M5 8l5 5 5-5" />
              </svg>
            </summary>

            <ul>
              {module.lessons.map((lesson, position) => (
                <LessonRow
                  key={lesson.id}
                  lesson={lesson}
                  number={numberOf(outline, module.id, position)}
                  href={hrefFor(lesson.id)}
                  current={lesson.id === currentId}
                  {...(onFollow ? { onFollow } : {})}
                />
              ))}
            </ul>
          </details>
        );
      })}
    </nav>
  );
}

function LessonRow({
  lesson,
  number,
  href,
  current,
  onFollow,
}: {
  lesson: OutlineLesson;
  number: number;
  href: string;
  current: boolean;
  onFollow?: () => void;
}) {
  return (
    <li>
      <Link
        to={href}
        onClick={onFollow}
        aria-current={current ? "page" : undefined}
        className={`flex items-center gap-3 border-b border-line px-5 py-3.5 text-[15px] transition-colors duration-150 hover:bg-chip motion-reduce:transition-none ${
          current ? "bg-chip font-semibold text-fg" : "text-fg"
        }`}
      >
        <Tick done={lesson.isCompleted} />
        <span className="w-[22px] shrink-0 tabular-nums text-muted">{number}</span>
        <span dir="auto" className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {lesson.title}
        </span>
        {lesson.durationSec !== null && (
          <span className="shrink-0 text-[13px] tabular-nums text-muted">
            {clock(lesson.durationSec)}
          </span>
        )}
      </Link>
    </li>
  );
}

/**
 * The circle beside a lesson.
 *
 * `aria-hidden`, because the row already carries the lesson's state in words
 * for anybody listening: a tick that is also announced is the same fact
 * twice.
 */
function Tick({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border ${
        done ? "border-accent bg-accent text-white" : "border-line text-transparent"
      }`}
    >
      <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.6">
        <path d="M4 10.5 8 14.5 16 6" />
      </svg>
    </span>
  );
}

/** A lesson's place in the whole course, not in its module. */
function numberOf(outline: Outline, moduleId: string, position: number): number {
  let before = 0;
  for (const module of outline.modules) {
    if (module.id === moduleId) break;
    before += module.lessons.length;
  }
  return before + position + 1;
}

function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const s = whole % 60;
  const m = Math.floor(whole / 60) % 60;
  const h = Math.floor(whole / 3600);
  const pad = (value: number) => String(value).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
