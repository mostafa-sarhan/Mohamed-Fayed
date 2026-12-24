import { useCallback, useEffect, useRef, useState } from "react";
import { DragHandle } from "../../components/admin/DragHandle";
import { MoveButtons } from "../../components/admin/MoveButtons";
import { dropped, moved, useHomeEditor } from "../../features/admin/useHomeEditor";
import { FilePicker } from "../../components/admin/FilePicker";
import { newRowId, SCENE_FILMS, type HomeSave } from "../../features/admin/site.api";
import { PREVIEW_MESSAGE, PREVIEW_READY } from "../../features/home/use-site-content";
import { useI18n } from "../../i18n/useI18n";

type Home = HomeSave["home"];
type Lang = "en" | "ar";

/**
 * The owner editing the home page, with the page beside them.
 *
 * The frame on the right is the real site, not a rendering of it: the same
 * components, the same stylesheet, the same breakpoints. Every keystroke is
 * posted into it, so what the owner is looking at is what a visitor will see
 * — and when it is not, that is a bug in the site rather than a difference
 * between the editor and reality, which is the whole reason for doing it this
 * way instead of drawing a picture of a page.
 */
export function HomePagePage() {
  const { t } = useI18n();
  const words = t.admin.home;

  const editor = useHomeEditor();
  const [lang, setLang] = useState<Lang>("en");

  /*
   * Where the editor fetches a file it is showing.
   *
   * The owner's route, not the public one. The public route answers only
   * for a file the *saved* page points at, so a picture uploaded a moment
   * ago — which is exactly the one the owner wants to look at — would come
   * back 404 until the page were saved.
   */
  const draftHome = editor.draft?.home ?? null;
  const trailerSrc = ownerUrl(draftHome?.trailerAssetId ?? null);
  const posterSrc = ownerUrl(draftHome?.trailerPosterAssetId ?? null);
  const photoSrc = ownerUrl(draftHome?.mentorPhotoAssetId ?? null);
  const frame = useRef<HTMLIFrameElement>(null);

  /*
   * Post the draft to the frame whenever it changes.
   *
   * Addressed to our own origin and nowhere else. `postMessage` with "*" is
   * the standard way this goes wrong: the frame is ours today and a redirect
   * away from ours tomorrow, and the message carries the whole unpublished
   * page.
   */
  const draftRef = useRef(editor.draft);
  draftRef.current = editor.draft;

  const send = useCallback(() => {
    const draft = draftRef.current;
    if (draft === null) return;
    frame.current?.contentWindow?.postMessage(
      { type: PREVIEW_MESSAGE, home: previewShape(draft.home) },
      window.location.origin,
    );
  }, []);

  useEffect(send, [editor.draft, send]);

  /*
   * And send it again the moment the frame says it is listening.
   *
   * `onLoad` is not enough on its own: it fires before the framed app has
   * mounted, so a draft posted then arrives at a window with no listener and
   * vanishes. The frame tells us when it is ready; we answer.
   */
  useEffect(() => {
    function ready(event: MessageEvent): void {
      if (event.origin !== window.location.origin) return;
      if (event.source !== frame.current?.contentWindow) return;
      if ((event.data as { type?: unknown } | null)?.type === PREVIEW_READY) send();
    }

    window.addEventListener("message", ready);
    return () => {
      window.removeEventListener("message", ready);
    };
  }, [send]);

  const draft = editor.draft;

  return (
    <div className="pt-4 nav:pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1
            tabIndex={-1}
            className="m-0 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none"
          >
            {words.title}
          </h1>
          <p className="mt-2 min-h-5 max-w-[62ch] text-[14px] text-muted">{words.subtitle}</p>
        </div>

        <div className="flex flex-none items-center gap-2">
          {/* Announced, not only coloured: the owner may be looking at the frame. */}
          <p role="status" className="m-0 text-[13px] text-muted">
            {editor.saving ? t.admin.common.saving : editor.dirty ? words.notSaved : "\u00A0"}
          </p>

          <button
            type="button"
            onClick={editor.undo}
            disabled={!editor.dirty || editor.saving}
            className="inline-flex h-11 items-center rounded-full bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50 nav:h-[38px]"
          >
            {t.admin.common.undo}
          </button>
          <button
            type="button"
            onClick={() => void editor.save()}
            disabled={draft === null || editor.saving}
            className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-[13px] font-semibold text-bg transition-opacity duration-200 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50 nav:h-[38px]"
          >
            {t.admin.common.save}
          </button>
        </div>
      </div>

      {editor.problem === null ? null : (
        <p role="alert" className="mt-4 max-w-[80ch] text-[14px] text-danger">
          {editor.problem}
        </p>
      )}

      {draft === null ? (
        <p className="mt-6 text-[14px] text-muted">{words.loading}</p>
      ) : (
        <div className="mt-5 grid gap-5 nav:mt-6 nav:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] nav:items-start">
          {/*
            `min-w-0`, or this column is as wide as its widest child wants to
            be. A grid item's default minimum is its content, so one long
            unbroken caption pushes the whole column past the screen — and
            because an ancestor clips rather than scrolls, the right-hand
            edge of every box simply disappears with nothing to scroll to.
          */}
          <div className="grid min-w-0 grid-cols-1 gap-4">
            <LanguageTabs lang={lang} onChange={setLang} label={words.languageTabs} />

            <Card title={words.opening.title}>
              <Line
                id="hero-kicker"
                label={words.opening.kicker}
                lang={lang}
                value={draft.home.heroKicker}
                onChange={(next) => editor.change((home) => ({ ...home, heroKicker: next }))}
              />
              <Block
                id="hero-title"
                label={words.opening.headline}
                hint={words.opening.headlineHint}
                lang={lang}
                value={draft.home.heroTitle}
                onChange={(next) => editor.change((home) => ({ ...home, heroTitle: next }))}
              />
              <Line
                id="hero-sub"
                label={words.opening.under}
                lang={lang}
                value={draft.home.heroSubtitle}
                onChange={(next) => editor.change((home) => ({ ...home, heroSubtitle: next }))}
              />
              <Line
                id="hero-cta"
                label={words.opening.joinButton}
                lang={lang}
                value={draft.home.heroCtaLabel}
                onChange={(next) => editor.change((home) => ({ ...home, heroCtaLabel: next }))}
              />

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FilePicker
                  slot="trailer"
                  label={words.upload.trailer}
                  hint={words.upload.filmHint}
                  current={{ src: trailerSrc, isFilm: true }}
                  onUploaded={(result) =>
                    editor.change((home) => ({ ...home, trailerAssetId: result.assetId }))
                  }
                  onRemove={() => editor.change((home) => ({ ...home, trailerAssetId: null }))}
                />
                <FilePicker
                  slot="poster"
                  label={words.upload.poster}
                  hint={words.upload.pictureHint}
                  current={{ src: posterSrc, isFilm: false }}
                  onUploaded={(result) =>
                    editor.change((home) => ({ ...home, trailerPosterAssetId: result.assetId }))
                  }
                  onRemove={() =>
                    editor.change((home) => ({ ...home, trailerPosterAssetId: null }))
                  }
                />
              </div>
            </Card>

            <Card
              title={words.work.title}
              note={words.work.note(words.filmCount(SCENE_FILMS))}
            >
              <Block
                id="gallery-lead"
                label={words.work.lead}
                lang={lang}
                value={draft.home.galleryLead}
                onChange={(next) => editor.change((home) => ({ ...home, galleryLead: next }))}
              />

              <Reorderable
                rows={draft.home.films}
                nameOf={(film) => film.caption[lang] || words.work.untitled}
                onReorder={(next) => editor.change((home) => ({ ...home, films: next }))}
                onDelete={(at) =>
                  editor.change((home) => ({
                    ...home,
                    films: home.films.filter((_, index) => index !== at),
                  }))
                }
                deleteLabel={words.work.delete}
                renderRow={(film, at) => (
                  <>
                    <FilePicker
                      slot="film"
                      label={words.upload.film}
                      hint={words.upload.filmHint}
                      current={{ src: film.posterSrc ?? film.src ?? null, isFilm: film.src !== null }}
                      preparing={film.preparing === true}
                      onUploaded={(result) =>
                        editor.change((home) => ({
                          ...home,
                          films: home.films.map((row, index) =>
                            index === at
                              ? {
                                  ...row,
                                  // A new file makes this a new row: the
                                  // server takes one or the other, never both.
                                  id: null,
                                  assetId: result.assetId,
                                  src: result.src,
                                  posterSrc: null,
                                  preparing: result.status === "PROCESSING",
                                }
                              : row,
                          ),
                        }))
                      }
                    />
                    <Line
                      id={`film-${film.rowId}`}
                      label={words.work.caption}
                      lang={lang}
                      value={film.caption}
                      onChange={(next) =>
                        editor.change((home) => ({
                          ...home,
                          films: home.films.map((row, index) =>
                            index === at ? { ...row, caption: next } : row,
                          ),
                        }))
                      }
                    />
                    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-4">
                      <Check
                        label={words.work.showOnPage}
                        checked={film.isVisible}
                        onChange={(isVisible) =>
                          editor.change((home) => ({
                            ...home,
                            films: home.films.map((row, index) =>
                              index === at ? { ...row, isVisible } : row,
                            ),
                          }))
                        }
                      />
                      <Check
                        label={words.work.inScene}
                        checked={film.isInScene}
                        onChange={(isInScene) =>
                          editor.change((home) => ({
                            ...home,
                            films: home.films.map((row, index) =>
                              index === at ? { ...row, isInScene } : row,
                            ),
                          }))
                        }
                      />
                    </div>
                  </>
                )}
              />
              <SceneCount films={draft.home.films} />
              <AddRow
                label={words.work.add}
                onAdd={() =>
                  editor.change((home) => ({
                    ...home,
                    films: [
                      ...home.films,
                      {
                        rowId: newRowId(),
                        id: null,
                        assetId: null,
                        caption: { en: "", ar: "" },
                        isVisible: true,
                        isInScene: false,
                        src: null,
                        posterSrc: null,
                      },
                    ],
                  }))
                }
              />
            </Card>

            <Card title={words.audiences.title} note={words.audiences.note}>
              {([0, 1] as const).map((at) => (
                <div key={at} className="mt-4 first:mt-0">
                  <span className="mb-2 block text-[13px] font-semibold text-ink">
                    {at === 0 ? words.audiences.first : words.audiences.second}
                  </span>
                  <Line
                    id={`audience-${String(at)}-heading`}
                    label={words.audiences.heading}
                    lang={lang}
                    value={draft.home.audiences[at].heading}
                    onChange={(next) =>
                      editor.change((home) => ({
                        ...home,
                        audiences: replaceAt(home.audiences, at, (panel) => ({
                          ...panel,
                          heading: next,
                        })),
                      }))
                    }
                  />
                  <Block
                    id={`audience-${String(at)}-body`}
                    label={words.audiences.body}
                    lang={lang}
                    value={draft.home.audiences[at].body}
                    onChange={(next) =>
                      editor.change((home) => ({
                        ...home,
                        audiences: replaceAt(home.audiences, at, (panel) => ({
                          ...panel,
                          body: next,
                        })),
                      }))
                    }
                  />
                </div>
              ))}
            </Card>

            <Card title={words.mentor.title}>
              <Block
                id="mentor-name"
                label={words.mentor.name}
                hint={words.mentor.nameHint}
                lang={lang}
                value={draft.home.mentorName}
                onChange={(next) => editor.change((home) => ({ ...home, mentorName: next }))}
              />
              <Line
                id="mentor-role"
                label={words.mentor.role}
                lang={lang}
                value={draft.home.mentorRole}
                onChange={(next) => editor.change((home) => ({ ...home, mentorRole: next }))}
              />
              <Block
                id="mentor-bio"
                label={words.mentor.about}
                lang={lang}
                value={draft.home.mentorBio}
                onChange={(next) => editor.change((home) => ({ ...home, mentorBio: next }))}
              />

              <div className="mt-4">
                <FilePicker
                  slot="photo"
                  label={words.upload.photo}
                  hint={words.upload.pictureHint}
                  current={{ src: photoSrc, isFilm: false }}
                  onUploaded={(result) =>
                    editor.change((home) => ({ ...home, mentorPhotoAssetId: result.assetId }))
                  }
                  onRemove={() => editor.change((home) => ({ ...home, mentorPhotoAssetId: null }))}
                />
              </div>
            </Card>

            <Card title={words.numbers.title} note={words.numbers.note}>
              {([0, 1] as const).map((at) => (
                <div key={at} className="mt-4 first:mt-0">
                  <span className="mb-2 block text-[13px] font-semibold text-ink">
                    {at === 0 ? words.numbers.first : words.numbers.second}
                  </span>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                    <Figure
                      id={`number-${String(at)}-value`}
                      label={words.numbers.value}
                      value={draft.home.numbers[at].value}
                      onChange={(value) =>
                        editor.change((home) => ({
                          ...home,
                          numbers: replaceAt(home.numbers, at, (figure) => ({ ...figure, value })),
                        }))
                      }
                    />
                    <Suffix
                      id={`number-${String(at)}-suffix`}
                      label={words.numbers.suffix}
                      hint={words.numbers.suffixHint}
                      value={draft.home.numbers[at].suffix}
                      onChange={(suffix) =>
                        editor.change((home) => ({
                          ...home,
                          numbers: replaceAt(home.numbers, at, (figure) => ({ ...figure, suffix })),
                        }))
                      }
                    />
                  </div>
                  <Line
                    id={`number-${String(at)}-label`}
                    label={words.numbers.label}
                    lang={lang}
                    value={draft.home.numbers[at].label}
                    onChange={(next) =>
                      editor.change((home) => ({
                        ...home,
                        numbers: replaceAt(home.numbers, at, (figure) => ({
                          ...figure,
                          label: next,
                        })),
                      }))
                    }
                  />
                </div>
              ))}
            </Card>

            <Card title={words.marks.title} note={words.marks.note}>
              <Reorderable
                rows={draft.home.logos}
                nameOf={(logo) => logo.name[lang] || words.marks.untitled}
                onReorder={(next) => editor.change((home) => ({ ...home, logos: next }))}
                onDelete={(at) =>
                  editor.change((home) => ({
                    ...home,
                    logos: home.logos.filter((_, index) => index !== at),
                  }))
                }
                deleteLabel={words.marks.delete}
                renderRow={(logo, at) => (
                  <>
                    <FilePicker
                      slot="logo"
                      label={words.upload.logo}
                      hint={words.upload.pictureHint}
                      current={{ src: logo.src ?? null, isFilm: false }}
                      onUploaded={(result) =>
                        editor.change((home) => ({
                          ...home,
                          logos: home.logos.map((row, index) =>
                            index === at
                              ? { ...row, id: null, assetId: result.assetId, src: result.src }
                              : row,
                          ),
                        }))
                      }
                    />
                    <Line
                      id={`logo-${logo.rowId}`}
                      label={words.marks.whose}
                      lang={lang}
                      value={logo.name}
                      onChange={(next) =>
                        editor.change((home) => ({
                          ...home,
                          logos: home.logos.map((row, index) =>
                            index === at ? { ...row, name: next } : row,
                          ),
                        }))
                      }
                    />
                    <div className="mt-2 min-w-0">
                      <Check
                        label={words.marks.showOnPage}
                        checked={logo.isVisible}
                        onChange={(isVisible) =>
                          editor.change((home) => ({
                            ...home,
                            logos: home.logos.map((row, index) =>
                              index === at ? { ...row, isVisible } : row,
                            ),
                          }))
                        }
                      />
                    </div>
                  </>
                )}
              />
              <AddRow
                label={words.marks.add}
                onAdd={() =>
                  editor.change((home) => ({
                    ...home,
                    logos: [
                      ...home.logos,
                      {
                        rowId: newRowId(),
                        id: null,
                        assetId: null,
                        name: { en: "", ar: "" },
                        isVisible: true,
                        src: null,
                      },
                    ],
                  }))
                }
              />
            </Card>

            <Card title={words.questions.title} note={words.questions.note}>
              <Reorderable
                rows={draft.home.questions}
                nameOf={(q) => q.question[lang] || words.questions.untitled}
                onReorder={(next) => editor.change((home) => ({ ...home, questions: next }))}
                onDelete={(at) =>
                  editor.change((home) => ({
                    ...home,
                    questions: home.questions.filter((_, index) => index !== at),
                  }))
                }
                deleteLabel={words.questions.delete}
                renderRow={(question, at) => (
                  <>
                    <Line
                      id={`q-${question.rowId}`}
                      label={words.questions.question}
                      lang={lang}
                      value={question.question}
                      onChange={(next) =>
                        editor.change((home) => ({
                          ...home,
                          questions: home.questions.map((row, index) =>
                            index === at ? { ...row, question: next } : row,
                          ),
                        }))
                      }
                    />
                    <Block
                      id={`a-${question.rowId}`}
                      label={words.questions.answer}
                      lang={lang}
                      value={question.answer}
                      onChange={(next) =>
                        editor.change((home) => ({
                          ...home,
                          questions: home.questions.map((row, index) =>
                            index === at ? { ...row, answer: next } : row,
                          ),
                        }))
                      }
                    />
                    <div className="mt-2 min-w-0">
                      <Check
                        label={words.questions.showOnPage}
                        checked={question.isVisible}
                        onChange={(isVisible) =>
                          editor.change((home) => ({
                            ...home,
                            questions: home.questions.map((row, index) =>
                              index === at ? { ...row, isVisible } : row,
                            ),
                          }))
                        }
                      />
                    </div>
                  </>
                )}
              />
              <AddRow
                label={words.questions.add}
                onAdd={() =>
                  editor.change((home) => ({
                    ...home,
                    questions: [
                      ...home.questions,
                      {
                        rowId: newRowId(),
                        id: null,
                        question: { en: "", ar: "" },
                        answer: { en: "", ar: "" },
                        isVisible: true,
                      },
                    ],
                  }))
                }
              />
            </Card>

            <Card title={words.footer.title}>
              <Block
                id="footer"
                label={words.footer.description}
                lang={lang}
                value={draft.home.footerDescription}
                onChange={(next) =>
                  editor.change((home) => ({ ...home, footerDescription: next }))
                }
              />
            </Card>
          </div>

          {/*
            The page itself, in a frame.
            Sticky, so it stays beside whichever card is being edited.
          */}
          <div className="hidden nav:block nav:sticky nav:top-5">
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              <p className="border-b border-line px-4 py-2.5 text-[13px] text-muted">
                {words.preview}
              </p>
              <iframe
                ref={frame}
                onLoad={send}
                title={words.preview}
                src={`/${lang}`}
                className="block h-[70vh] w-full border-0 bg-bg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * What goes over the wire to the frame.
 *
 * The draft's shape, plus the three `src` fields the public shape carries and
 * the editor's does not. Null for all three: the frame falls back to what the
 * page already has, which is right — an unsaved picture has no address to
 * send, and inventing one would break the preview rather than improve it.
 */
/**
 * The draft, in the shape the real page reads.
 *
 * Every file is addressed through the owner's own route rather than the
 * public one, for the whole length of the editing session. The public route
 * answers only for what the *saved* page points at, so a preview built on
 * it would show the page as it was when it was last saved — which is the
 * one thing a live preview must not do.
 *
 * A row that has just been given a file carries an `assetId` and no `src`
 * yet; one that was already there carries a `src` and no `assetId`. Taking
 * whichever is present is what lets a film the owner swapped appear at once
 * while the ones they did not touch stay as they are.
 */
function previewShape(home: Home) {
  return {
    ...home,
    trailerSrc: ownerUrl(home.trailerAssetId),
    trailerPosterSrc: ownerUrl(home.trailerPosterAssetId),
    mentorPhotoSrc: ownerUrl(home.mentorPhotoAssetId),
    films: home.films.map((film) => ({
      ...film,
      src: film.assetId === null ? (film.src ?? null) : ownerUrl(film.assetId),
      // A still only exists once the film has been prepared, so a film just
      // uploaded has none and the page draws the first frame instead.
      posterSrc: film.assetId === null ? (film.posterSrc ?? null) : null,
    })),
    logos: home.logos.map((logo) => ({
      ...logo,
      src: logo.assetId === null ? (logo.src ?? null) : ownerUrl(logo.assetId),
    })),
  };
}

const ownerUrl = (assetId: string | null): string | null =>
  assetId === null ? null : `/api/admin/site/media/${assetId}`;

/* -- the small pieces ------------------------------------------------------ */

function LanguageTabs({
  lang,
  onChange,
  label,
}: {
  lang: Lang;
  onChange: (next: Lang) => void;
  /*
   * "Language", in the dashboard's language. The tab labels themselves are
   * not translated: each names the language it stands for, written in it.
   */
  label: string;
}) {
  return (
    <div className="flex gap-2" role="tablist" aria-label={label}>
      {(["en", "ar"] as const).map((option) => (
        <button
          key={option}
          type="button"
          role="tab"
          aria-selected={lang === option}
          onClick={() => onChange(option)}
          className={`h-10 flex-1 rounded-full px-4 text-[13px] font-semibold transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
            lang === option ? "bg-ink text-bg" : "bg-chip text-ink hover:bg-line"
          }`}
        >
          {option === "en" ? "English" : "العربية"}
        </button>
      ))}
    </div>
  );
}

function Card({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    /*
     * `min-w-0` and `grid-cols-1`, and both are needed.
     *
     * `min-w-0` lets this card shrink inside its own parent. `grid-cols-1`
     * is Tailwind's `repeat(1, minmax(0, 1fr))`, which lets the column
     * *inside* it shrink: a plain `grid` sizes its track to the widest
     * item's content, and no amount of `min-w-0` on the items changes that.
     * Without it a long caption makes the track wider than the phone and
     * everything in the card is cut off with nothing to scroll to.
     */
    <section className="grid min-w-0 grid-cols-1 rounded-2xl border border-line bg-surface p-5">
      <h2 className="m-0 text-[15px] font-semibold text-ink">{title}</h2>
      {note === undefined ? null : <p className="mt-1 text-[13px] text-muted">{note}</p>}
      <div className="mt-4 grid min-w-0 grid-cols-1 gap-4">{children}</div>
    </section>
  );
}

/**
 * One language's box, with the other language's text under it.
 *
 * Showing the other side rather than hiding it is the point: the owner is
 * translating, and a translation written without the original in view is how
 * two languages drift apart.
 */
function Line({
  id,
  label,
  lang,
  value,
  onChange,
}: {
  id: string;
  label: string;
  lang: Lang;
  value: { en: string; ar: string };
  onChange: (next: { en: string; ar: string }) => void;
}) {
  const nothing = useI18n().t.admin.home.nothingInOther;
  const other: Lang = lang === "en" ? "ar" : "en";

  /*
   * The other language sits outside the `<label>`, pointed at by
   * `aria-describedby`.
   *
   * Inside it, a screen reader would read the box's name as "Caption اعمل
   * إعلانات" — the label and the translation run together as one name — and
   * every caption box on the page would announce itself differently. Outside,
   * the name is "Caption" and the translation is a description, which is what
   * it is.
   */
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-ink">
        {label}
      </label>
      <input
        id={id}
        // Without this the box keeps its default twenty-character width and
        // takes the card with it.
        size={1}
        value={value[lang]}
        dir={lang === "ar" ? "rtl" : "ltr"}
        aria-describedby={`${id}-other`}
        onChange={(event) => onChange({ ...value, [lang]: event.target.value })}
        className="h-11 rounded-xl border border-line bg-bg px-3 text-[14px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      />
      <span
        id={`${id}-other`}
        dir={other === "ar" ? "rtl" : "ltr"}
        className="min-h-5 truncate text-[12px] text-muted"
      >
        {value[other] === "" ? nothing : value[other]}
      </span>
    </div>
  );
}

function Block({
  id,
  label,
  hint,
  lang,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  lang: Lang;
  value: { en: string; ar: string };
  onChange: (next: { en: string; ar: string }) => void;
}) {
  const nothing = useI18n().t.admin.home.nothingInOther;
  const other: Lang = lang === "en" ? "ar" : "en";

  // Same reasoning as `Line`: the name is the label, the rest is description.
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-ink">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        cols={1}
        value={value[lang]}
        dir={lang === "ar" ? "rtl" : "ltr"}
        aria-describedby={`${id}-other`}
        onChange={(event) => onChange({ ...value, [lang]: event.target.value })}
        className="rounded-xl border border-line bg-bg p-3 text-[14px] leading-relaxed text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      />
      {hint === undefined ? null : <span className="text-[12px] text-muted">{hint}</span>}
      <span
        id={`${id}-other`}
        dir={other === "ar" ? "rtl" : "ltr"}
        className="min-h-5 text-[12px] text-muted"
      >
        {value[other] === "" ? nothing : value[other]}
      </span>
    </div>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="inline-flex items-center gap-2 text-[13px] text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-[var(--ink)]"
      />
      {label}
    </label>
  );
}

/** How many films are marked, and whether that is the number the scene needs. */
function SceneCount({ films }: { films: Home["films"] }) {
  const { t, locale } = useI18n();
  const words = t.admin.home;
  const numbers = new Intl.NumberFormat(locale);

  const marked = films.filter((film) => film.isInScene).length;
  const right = marked === SCENE_FILMS;
  const total = numbers.format(SCENE_FILMS);

  return (
    <p role="status" className={`m-0 text-[13px] ${right ? "text-muted" : "text-danger"}`}>
      {words.sceneMarked(numbers.format(marked), total)}
      {right ? "" : words.sceneMustBe(total)}
    </p>
  );
}

/**
 * A list that can be put in order, by dragging or by two buttons.
 *
 * Both, always. Dragging is the quick way for whoever can use it; Move up and
 * Move down are the way that works with a keyboard, a screen reader and a
 * touch screen, which dragging does not.
 */
function Reorderable<T extends { rowId: string }>({
  rows,
  nameOf,
  onReorder,
  onDelete,
  deleteLabel,
  renderRow,
}: {
  rows: T[];
  nameOf: (row: T) => string;
  onReorder: (next: T[]) => void;
  /** Given only for a list the owner may take rows out of. */
  onDelete?: (at: number) => void;
  deleteLabel?: string;
  renderRow: (row: T, at: number) => React.ReactNode;
}) {
  const nothing = useI18n().t.admin.home.nothingHere;
  const [dragging, setDragging] = useState<string | null>(null);

  if (rows.length === 0) {
    return <p className="m-0 text-[13px] text-muted">{nothing}</p>;
  }

  return (
    <ul className="m-0 grid min-w-0 grid-cols-1 list-none gap-3 p-0">
      {rows.map((row, at) => (
        <li
          key={row.rowId}
          draggable
          onDragStart={() => setDragging(row.rowId)}
          onDragEnd={() => setDragging(null)}
          onDragOver={(event) => {
            // Without this the browser refuses the drop, silently.
            event.preventDefault();
          }}
          onDrop={(event) => {
            event.preventDefault();
            const from = rows.findIndex((other) => other.rowId === dragging);
            if (from !== -1) onReorder(dropped(rows, from, at));
            setDragging(null);
          }}
          className={`grid min-w-0 grid-cols-1 rounded-xl border border-line bg-bg p-4 transition-opacity duration-150 ${
            dragging === row.rowId ? "opacity-50" : ""
          }`}
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <DragHandle />
              <span dir="auto" className="truncate text-start text-[13px] font-semibold text-ink">
                {nameOf(row)}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <MoveButtons
                label={nameOf(row)}
                canUp={at > 0}
                canDown={at < rows.length - 1}
                busy={false}
                onUp={() => onReorder(moved(rows, at, -1))}
                onDown={() => onReorder(moved(rows, at, 1))}
              />
              {onDelete !== undefined && (
                <button
                  type="button"
                  /* The row it removes, named: a column of identical
                     "Remove" buttons tells a screen reader nothing. */
                  aria-label={`${deleteLabel ?? ""} \u2014 ${nameOf(row)}`}
                  title={deleteLabel}
                  onClick={() => onDelete(at)}
                  className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-muted hover:bg-chip hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <span aria-hidden="true">\u00D7</span>
                </button>
              )}
            </div>
          </div>
          {renderRow(row, at)}
        </li>
      ))}
    </ul>
  );
}


/**
 * Replaces one of a fixed pair, keeping it a pair.
 *
 * The audiences and the figures are tuples of exactly two because the design
 * has exactly two of each, and `map` over a tuple returns an array — which
 * would quietly widen the type and let a third appear. This keeps the shape.
 */
function replaceAt<T>(pair: [T, T], at: 0 | 1, make: (row: T) => T): [T, T] {
  return at === 0 ? [make(pair[0]), pair[1]] : [pair[0], make(pair[1])];
}

/** The button under a list that adds an empty row to it. */
function AddRow({ label, onAdd }: { label: string; onAdd: () => void }) {
  return (
    <button
      type="button"
      onClick={onAdd}
      className="mt-3 inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-dashed border-line bg-bg px-4 text-[13px] font-semibold text-ink"
    >
      <span aria-hidden="true">+</span>
      {label}
    </button>
  );
}

/**
 * A whole number, or nothing.
 *
 * Held as text while it is being typed, because a controlled number input
 * that parses on every keystroke cannot be cleared: deleting the last digit
 * gives NaN, which becomes null, which re-renders as "" — and the next
 * keystroke starts from nothing. An empty box is a real state here, and it
 * means "drop this figure".
 */
function Figure({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <label htmlFor={id} className="grid min-w-0 grid-cols-1 gap-1.5">
      <span className="text-[13px] font-semibold text-ink">{label}</span>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={1000000}
        value={value === null ? "" : String(value)}
        onChange={(event) => {
          const raw = event.target.value.trim();
          if (raw === "") {
            onChange(null);
            return;
          }
          const parsed = Number(raw);
          if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 1_000_000) onChange(parsed);
        }}
        className={FIELD}
      />
    </label>
  );
}

/** What comes after the figure — a plus sign, usually. Not translated. */
function Suffix({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label htmlFor={id} className="grid min-w-0 grid-cols-1 gap-1.5">
      <span className="text-[13px] font-semibold text-ink">{label}</span>
      <input
        id={id}
        type="text"
        maxLength={8}
        dir="auto"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${FIELD} sm:w-24`}
      />
      <span className="text-[12px] text-muted">{hint}</span>
    </label>
  );
}

const FIELD =
  "h-11 w-full min-w-0 rounded-lg border border-line bg-bg px-3 text-[14px] text-ink outline-none focus-visible:border-ink";
