import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { CourseOverview } from "../../features/admin/course.api";
import { getPricing, type Offer } from "../../features/admin/pricing.api";
import { getSiteForEditing } from "../../features/admin/site.api";
import type { SavedSettings } from "../../features/home/site.api";
import { whatIsWrong } from "../../features/admin/course-health";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * Why visitors are not seeing what the owner thinks they are seeing.
 *
 * Everything on the course page is conditional — no published course and
 * there are no lessons, no lesson marked free and there are no free films,
 * no way to pay and there is no button — and from the dashboard every one of
 * those looks the same: a course full of work, and a page that will not
 * sell. This panel is the join between the two. It says what a visitor sees,
 * why, and where the switch is.
 *
 * **Nothing here is computed about the course that the server did not
 * already say.** `visibleToStudents` and `isPreview` come down with every
 * lesson, `isPublished` with the course; this only counts them. The price
 * and the payment settings are two reads the page did not already make, and
 * they are the two things that decide whether the green section can take
 * money at all, so they are worth the requests.
 *
 * It draws nothing when there is nothing wrong. A panel that is always
 * there, mostly saying everything is fine, is a panel that stops being read.
 */

export function CourseHealth({ course }: { course: CourseOverview }) {
  const { t } = useI18n();
  const words = t.admin.course.health;

  const [offer, setOffer] = useState<Offer | null>(null);
  const [settings, setSettings] = useState<SavedSettings | null>(null);
  const [known, setKnown] = useState(false);

  useEffect(() => {
    let alive = true;

    void (async () => {
      const [price, site] = await Promise.all([
        getPricing().catch(() => null),
        getSiteForEditing().catch(() => null),
      ]);
      if (!alive) return;
      setOffer(price);
      setSettings(site?.settings ?? null);
      /*
       * Known even when a read failed.
       *
       * The two reads are about money, and a failure must not leave the
       * panel silent about the course itself — which it knows everything
       * about already. A read that failed simply contributes no note:
       * better to say three true things than to say nothing because a
       * fourth could not be checked.
       */
      setKnown(true);
    })();

    return () => {
      alive = false;
    };
  }, []);

  if (!known) return null;

  const notes = whatIsWrong(course, offer, settings, words);
  if (notes.length === 0) return null;

  return (
    <section
      aria-label={words.label}
      className="mt-4 rounded-[14px] bg-warn-bg px-4 py-3.5 text-warn"
    >
      <h2 className="m-0 text-[13.5px] font-semibold">{words.heading}</h2>

      <ul className="m-0 mt-2.5 flex list-none flex-col gap-2.5 p-0">
        {notes.map((note) => (
          <li key={note.key} className="text-[13.5px] leading-[1.5]">
            <b className="font-semibold">{note.sees}</b>{" "}
            <span className="font-medium opacity-90">{note.why}</span>{" "}
            <Link
              to={note.fix.to}
              className="font-semibold underline underline-offset-[3px] hover:no-underline"
            >
              {note.fix.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
