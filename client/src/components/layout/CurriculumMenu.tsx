import { forwardRef } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import { useLinks } from "../../routes/use-links";
import { curriculumModules } from "./curriculum-menu";

/**
 * The panel under "Curriculum": the eight modules, two columns, numbered.
 *
 * Every module points at the same place for now — the curriculum section of
 * the home page, which the next stage fills in. They are links rather than
 * headings because that is what they will be, and a menu that changes from
 * text to links later is a menu people have already learned not to click.
 */
export const CurriculumMenu = forwardRef<HTMLDivElement, { id: string }>(
  function CurriculumMenu({ id }, ref) {
    const { t, lang, locale } = useI18n();
    const { section } = useLinks();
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
              to={section("course")}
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
          <Link to={section("course")} className="font-semibold text-green-text">
            {t.nav.curriculum.seeAll}
          </Link>
        </div>
      </div>
    );
  },
);
