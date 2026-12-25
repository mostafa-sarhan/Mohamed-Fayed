import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { FilmsForm } from "../../features/admin/home-editor/FilmsForm";
import {
  AudiencesForm,
  MarksForm,
  MentorForm,
  QuestionsForm,
} from "../../features/admin/home-editor/OtherForms";
import { Box, Part, type Lang } from "../../features/admin/home-editor/pieces";
import { Preview } from "../../features/admin/home-editor/Preview";
import { Segments } from "../../features/admin/home-editor/Segments";
import { TrailerForm } from "../../features/admin/home-editor/TrailerForm";
import { useFilmProgress } from "../../features/admin/home-editor/useFilmProgress";
import { emptyBoxes } from "../../features/admin/site.api";
import { useHomeEditor } from "../../features/admin/useHomeEditor";
import { useUnsavedChanges } from "../../features/admin/useUnsavedChanges";
import type { PreviewPart } from "../../features/home/preview-frame";
import { useI18n } from "../../i18n/useAdminI18n";

/** How long a sentence at the foot of the screen stays. */
const SAID_FOR_MS = 4500;

type Doomed = { list: "films" | "logos" | "questions"; rowId: string };

/**
 * The owner editing the home page, with the page beside him.
 *
 * Forms on one side, one part of the page to each, and the real page on the
 * other. Opening a form brings the page to that part, and pressing a part of
 * the page opens its form, so he never has to work out which box a sentence
 * lives in.
 *
 * It opens on whatever is on the site today, films and marks included: there
 * is no empty state, because the page is never empty.
 */
export function HomePagePage() {
  const { t, lang: reading } = useI18n();
  const words = t.admin.home;

  const editor = useHomeEditor();
  const { change, settle } = editor;
  const home = editor.draft?.home ?? null;
  useFilmProgress(home, settle);

  const [lang, setLang] = useState<Lang>(reading);
  const [part, setPart] = useState<PreviewPart | null>("opening");
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  /** A box to put the cursor in, once the part holding it has opened. */
  const [wanted, setWanted] = useState<string | null>(null);
  const blocker = useUnsavedChanges(editor.dirty);

  const timer = useRef(0);
  const say = useCallback((text: string) => {
    setSaid(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaid(null), SAID_FOR_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (wanted === null) return;
    const wait = window.setTimeout(() => {
      document.getElementById(wanted)?.focus();
      setWanted(null);
    }, 350);
    return () => window.clearTimeout(wait);
  }, [wanted]);

  /** Opens one part and brings its form to the top, once the last one has folded. */
  const openPart = useCallback((next: PreviewPart) => {
    setPart(next);
    window.setTimeout(
      () =>
        document
          .getElementById(`part-${next}`)
          ?.scrollIntoView?.({ block: "start", behavior: "smooth" }),
      320,
    );
  }, []);

  async function save(): Promise<void> {
    if (home === null) return;
    // The language on screen first, so he is not sent away from it for nothing.
    for (const side of [lang, lang === "ar" ? "en" : "ar"] as const) {
      const [empty] = emptyBoxes(home, side);
      if (empty === undefined) continue;
      setLang(side);
      setPart(empty.part);
      setWanted(empty.box);
      say(side === "ar" ? words.missing.boxInArabic : words.missing.boxInEnglish);
      return;
    }
    if (await editor.save()) say(words.saved);
  }

  if (home === null) {
    return (
      <div className="pt-6">
        <Heading title={words.title} />
        <p role="status" className="mt-3 text-[15px] text-muted">
          {editor.problem ?? words.loading}
        </p>
      </div>
    );
  }

  const shared = { home, lang, change, say };
  const fold = (id: PreviewPart) => ({
    id,
    open: part === id,
    onToggle: () => (part === id ? setPart(null) : openPart(id)),
  });
  const visible = (rows: { isVisible: boolean }[]): string =>
    words.shown(rows.filter((row) => row.isVisible).length);

  return (
    <div className="relative -mx-4 -mt-1 flex flex-col nav:-mb-8 nav:-me-7 nav:mt-0 nav:grid nav:grid-cols-[minmax(340px,430px)_minmax(0,1fr)] nav:gap-7">
      {/* -- the forms ----------------------------------------------------- */}
      <div className="order-last min-w-0 px-4 pt-6 nav:order-none nav:px-0 nav:pb-10 nav:pe-0 nav:ps-7">
        <Heading title={words.title} />
        <p className="mt-2 text-[15px] leading-relaxed text-muted">{words.subtitle}</p>

        <div className="sticky top-[44dvh] z-10 -mx-1 mt-3 flex flex-wrap items-center gap-2 bg-canvas px-1 py-3 nav:top-0 nav:bg-surface">
          <Segments
            label={words.languageTabs}
            options={(["ar", "en"] as const).map((side) => ({
              value: side,
              lang: side,
              label: side === "ar" ? "العربي" : "English",
              warning: emptyBoxes(home, side).length > 0 ? words.somethingEmpty : undefined,
            }))}
            value={lang}
            onChange={setLang}
          />
          <div className="ms-auto flex items-center gap-2">
            {editor.dirty ? (
              <button
                type="button"
                onClick={editor.undo}
                disabled={editor.saving}
                className={`${BUTTON} bg-chip text-ink hover:bg-line`}
              >
                {t.admin.common.undo}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void save()}
              disabled={!editor.dirty || editor.saving}
              className={`${BUTTON} bg-ink text-bg hover:opacity-90`}
            >
              {editor.saving ? t.admin.common.saving : t.admin.common.save}
            </button>
          </div>
          <p role="status" className="sr-only">
            {editor.dirty ? words.notSaved : ""}
          </p>
        </div>

        {editor.problem === null ? null : (
          <p role="alert" className="m-0 my-3 rounded-xl bg-danger-bg px-4 py-3 text-[14px] text-danger">
            {editor.problem}
          </p>
        )}

        <Part {...fold("opening")} title={words.opening.title} note={words.opening.note}>
          <TrailerForm home={home} change={change} say={say} />
          <Box
            id="hero-title"
            label={words.opening.headline}
            hint={words.opening.headlineHint}
            rows={3}
            lang={lang}
            value={home.heroTitle}
            onChange={(heroTitle) => change((now) => ({ ...now, heroTitle }))}
          />
          <Box
            id="hero-sub"
            label={words.opening.under}
            rows={5}
            lang={lang}
            value={home.heroSubtitle}
            onChange={(heroSubtitle) => change((now) => ({ ...now, heroSubtitle }))}
          />
          <Box
            id="hero-cta"
            label={words.opening.joinButton}
            lang={lang}
            value={home.heroCtaLabel}
            onChange={(heroCtaLabel) => change((now) => ({ ...now, heroCtaLabel }))}
          />
        </Part>

        <Part {...fold("work")} title={words.work.title} note={visible(home.films)}>
          <FilmsForm {...shared} onDelete={(rowId) => setDoomed({ list: "films", rowId })} />
          <Box
            id="gallery-lead"
            label={words.work.lead}
            rows={3}
            lang={lang}
            value={home.galleryLead}
            onChange={(galleryLead) => change((now) => ({ ...now, galleryLead }))}
          />
        </Part>

        <Part {...fold("audiences")} title={words.audiences.title} note={words.audiences.note}>
          <AudiencesForm home={home} lang={lang} change={change} />
        </Part>

        <Part {...fold("mentor")} title={words.mentor.title} note={words.mentor.note}>
          <MentorForm {...shared} />
        </Part>

        <Part {...fold("marks")} title={words.marks.title} note={visible(home.logos)}>
          <MarksForm {...shared} onDelete={(rowId) => setDoomed({ list: "logos", rowId })} />
        </Part>

        <Part
          {...fold("questions")}
          title={words.questions.title}
          note={words.questions.count(home.questions.length)}
        >
          <QuestionsForm
            home={home}
            lang={lang}
            change={change}
            onDelete={(rowId) => setDoomed({ list: "questions", rowId })}
          />
        </Part>

        <p className="m-0 py-6 text-[14px] text-muted">
          {words.elsewhere.before}
          <Link to="/admin/course" className={LINK}>
            {words.elsewhere.course}
          </Link>
          {words.elsewhere.between}
          <Link to="/admin/settings" className={LINK}>
            {words.elsewhere.settings}
          </Link>
        </p>
      </div>

      {/* -- the page ------------------------------------------------------ */}
      <div className="sticky top-0 z-20 h-[44dvh] border-line bg-canvas nav:z-0 nav:h-[calc(100dvh-84px)] nav:border-s">
        <Preview home={home} lang={lang} part={part} onPressed={openPart} />
      </div>

      {/* -- a sentence about what just happened --------------------------- */}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4"
      >
        {said === null ? null : (
          <p className="m-0 max-w-[560px] animate-rise rounded-2xl bg-ink px-5 py-3.5 text-[15px] font-medium text-bg shadow-[0_18px_40px_-16px_var(--shadow)]">
            {said}
          </p>
        )}
      </div>

      {doomed === null ? null : (
        <Confirm
          title={wordsFor(doomed.list, words).deleteTitle}
          body={wordsFor(doomed.list, words).deleteBody}
          stay={t.admin.common.cancel}
          go={t.admin.common.delete}
          onStay={() => setDoomed(null)}
          onGo={() => {
            const { list, rowId } = doomed;
            change((now) => ({
              ...now,
              films: list === "films" ? without(now.films, rowId) : now.films,
              logos: list === "logos" ? without(now.logos, rowId) : now.logos,
              questions: list === "questions" ? without(now.questions, rowId) : now.questions,
            }));
            setDoomed(null);
          }}
        />
      )}

      {blocker.state === "blocked" ? (
        <Confirm
          title={words.leave.title}
          body={words.leave.body}
          stay={words.leave.stay}
          go={words.leave.go}
          onStay={() => blocker.reset?.()}
          onGo={() => blocker.proceed?.()}
        />
      ) : null}
    </div>
  );
}

function without<T extends { rowId: string }>(rows: T[], rowId: string): T[] {
  return rows.filter((row) => row.rowId !== rowId);
}

type HomeWords = ReturnType<typeof useI18n>["t"]["admin"]["home"];
function wordsFor(list: Doomed["list"], words: HomeWords) {
  if (list === "films") return words.work;
  return list === "logos" ? words.marks : words.questions;
}

function Heading({ title }: { title: string }) {
  return (
    <h1
      tabIndex={-1}
      className="m-0 text-[clamp(30px,3vw,40px)] font-medium leading-[1.15] tracking-[-0.045em] text-ink focus:outline-none rtl:tracking-normal"
    >
      {title}
    </h1>
  );
}

function Confirm({
  title,
  body,
  stay,
  go,
  onStay,
  onGo,
}: {
  title: string;
  body: string;
  stay: string;
  go: string;
  onStay: () => void;
  onGo: () => void;
}) {
  return (
    <Dialog
      title={title}
      onClose={onStay}
      footer={
        <>
          <DialogSecondary onClick={onStay}>{stay}</DialogSecondary>
          <DialogPrimary tone="danger" onClick={onGo}>
            {go}
          </DialogPrimary>
        </>
      }
    >
      <p className="m-0 text-[14px] leading-relaxed text-muted">{body}</p>
    </Dialog>
  );
}

const BUTTON =
  "inline-flex h-11 cursor-pointer items-center rounded-xl px-4 text-[14px] font-semibold transition-[background-color,opacity] duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40";
const LINK = "font-semibold text-ink underline decoration-1 underline-offset-4";
