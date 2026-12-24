import { forwardRef } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import { useLinks } from "../../routes/use-links";
import { curriculumModules } from "./curriculum-menu";

/**
 * The panel under "Curriculum": the eight modules, two columns, numbered.
 *
 * Every module points at the same place — the course page's own list of
 * modules, which is the full version of this menu: the same eight, with
 * every lesson under each, their lengths, and a way to watch the free ones.
 * A menu of eight summaries exists to get somebody there.
 */
export const CurriculumMenu = forwardRef<HTMLDivElement, { id: string }>(
  function CurriculumMenu({ id }, ref) {
    const { t, lang, locale } = useI18n();
    const { to } = useLinks();
    const curriculum = `${to("course")}#lessons`;
    const modules = curriculumModules(lang);

    return (
      <div
        id={id}
        ref={ref}
        className="absolute inset-x-0 top-[72px] z-20 mx-auto w-[860px] max-w-[calc(100vw-48px)] rounded-[20px] border border-line bg-surface p-4 shadow-[0_24px_48px_-20px_var(--shadow)]"
      >
        <div className="grid grid-cols-2 gap-1">
          {modules.map((module, index) => (
            <Link
              key={module.title}
              to={curriculum}
              className="flex gap-3.5 rounded-xl p-3 transition-colors duration-200 hover:bg-chip"
            >
              <span
                aria-hidden="true"
                className="grid h-8 w-8 flex-none place-items-center rounded-[9px] bg-chip text-[13px] font-semibold"
              >
                {formatNumber(index + 1, locale)}
              </span>
              <span>
                <b className="block text-[15px] font-semibold">{module.title}</b>
                <small className="mt-0.5 block text-[13px] leading-[1.5] text-muted">
                  {module.summary}
                </small>
              </span>
            </Link>
          ))}
        </div>

        <div className="mt-3 flex justify-between gap-4 border-t border-line px-3 pb-1 pt-3.5 text-[14px] text-muted">
          <span>{t.nav.curriculum.summary(formatNumber(modules.length, locale))}</span>
          {/* The full content, written out: the page this menu is a summary
              of. The eight module links above still go to the course page's
              own list, which is where a module lives. */}
          <Link to={to("content")} className="font-semibold text-green-text">
            {t.nav.curriculum.seeAll}
          </Link>
        </div>
      </div>
    );
  },
);
