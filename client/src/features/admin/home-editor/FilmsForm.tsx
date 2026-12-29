import { useEffect, useRef, useState } from "react";
import { DragHandle } from "../../../components/admin/DragHandle";
import { useI18n } from "../../../i18n/useAdminI18n";
import { newRowId, SCENE_FILMS, type EditFilm, type HomeSave } from "../site.api";
import { dropped, moved } from "../useHomeEditor";
import {
  BinGlyph,
  Drop,
  EyeGlyph,
  FileInput,
  FilmState,
  FilmThumb,
  IconButton,
  Problem,
  StarGlyph,
  TextButton,
  UploadGlyph,
  type Lang,
} from "./pieces";
import { sentFilm, starred, withRow } from "./rows";
import { useUpload } from "./useUpload";

type Home = HomeSave["home"];
type Change = (make: (home: Home) => Home) => void;

/** The work films: put in order, renamed, swapped, starred, hidden, deleted. */
export function FilmsForm({
  home,
  lang,
  change,
  say,
  onDelete,
}: {
  home: Home;
  lang: Lang;
  change: Change;
  say: (text: string) => void;
  onDelete: (rowId: string) => void;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.home;
  const list = useRef<HTMLUListElement>(null);
  const [carried, setCarried] = useState<string | null>(null);
  const [toName, setToName] = useState<string | null>(null);

  // A new film goes to the top, with the cursor already in its name.
  useEffect(() => {
    if (toName === null) return;
    document.getElementById(`film-${toName}`)?.focus();
    setToName(null);
  }, [toName]);

  /*
   * Carrying a row by its handle, with a mouse or a finger.
   *
   * The list is put in order as the row passes each neighbour, so what is
   * under the finger is what will be saved. Listened for on the window: the
   * row is moved about in the page while it is held, and a listener on the
   * row itself would be lost on the way.
   */
  const films = useRef(home.films);
  films.current = home.films;
  useEffect(() => {
    if (carried === null) return;

    const carry = (event: PointerEvent): void => {
      const rows = [...(list.current?.children ?? [])];
      const from = films.current.findIndex((row) => row.rowId === carried);
      let to = rows.findIndex((row) => event.clientY < row.getBoundingClientRect().bottom);
      if (to === -1) to = rows.length - 1;
      const box = rows[to]?.getBoundingClientRect();
      if (from === -1 || from === to || box === undefined) return;
      // Past the middle of the neighbour, or a tall one would swap back and forth.
      const middle = box.top + box.height / 2;
      if (to > from ? event.clientY < middle : event.clientY > middle) return;
      change((now) => ({ ...now, films: dropped(now.films, from, to) }));
    };
    const letGo = (): void => setCarried(null);

    window.addEventListener("pointermove", carry);
    window.addEventListener("pointerup", letGo);
    window.addEventListener("pointercancel", letGo);
    return () => {
      window.removeEventListener("pointermove", carry);
      window.removeEventListener("pointerup", letGo);
      window.removeEventListener("pointercancel", letGo);
    };
  }, [carried, change]);

  const nameOf = (row: EditFilm): string => row.caption[lang].trim() || words.work.untitled;
  const visible = home.films.filter((row) => row.isVisible).length;

  /** Why this film has to stay on the page, or null. */
  const mustStay = (row: EditFilm): string | null => {
    if (row.isInScene && row.isVisible) return words.work.hideStarred;
    return row.isVisible && visible <= SCENE_FILMS ? words.work.atLeast : null;
  };

  return (
    <div>
      <p className="m-0 mb-4 text-[14px] leading-relaxed text-muted">{words.work.hint}</p>

      <Drop
        slot="film"
        label={words.work.add}
        onUploaded={(result, file) => {
          const rowId = newRowId();
          change((now) => ({
            ...now,
            films: [
              {
                rowId,
                id: null,
                assetId: result.assetId,
                builtIn: null,
                startsAs: null,
                caption: { en: "", ar: "" },
                isVisible: true,
                isInScene: false,
                film: sentFilm(result, file),
              },
              ...now.films,
            ],
          }));
          setToName(rowId);
          say(words.work.added);
        }}
      />

      <ul ref={list} className="m-0 mt-2 list-none p-0">
        {home.films.map((row, at) => (
          <li
            key={row.rowId}
            className={`border-b border-line py-2.5 last:border-b-0 ${
              carried === row.rowId ? "relative z-10 rounded-xl bg-chip" : ""
            }`}
          >
            <div className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                aria-label={words.move(nameOf(row))}
                className="grid h-11 w-6 flex-none cursor-grab touch-none place-items-center rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink active:cursor-grabbing"
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  setCarried(row.rowId);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                  event.preventDefault();
                  const by = event.key === "ArrowUp" ? -1 : 1;
                  const to = at + by;
                  if (to < 0 || to >= home.films.length) return;
                  change((now) => ({ ...now, films: moved(now.films, at, by) }));
                  say(words.moved(nameOf(row), new Intl.NumberFormat(locale).format(to + 1)));
                  // Moving the row in the page drops its focus.
                  const handle = event.currentTarget;
                  requestAnimationFrame(() => handle.focus());
                }}
              >
                <DragHandle />
              </button>

              <SwapFilm
                row={row}
                name={nameOf(row)}
                onUploaded={(next) => change((now) => withRow(now, row.rowId, () => next))}
                say={say}
              >
                <input
                  id={`film-${row.rowId}`}
                  size={1}
                  value={row.caption[lang]}
                  dir={lang === "ar" ? "rtl" : "ltr"}
                  lang={lang}
                  aria-label={words.work.caption}
                  aria-invalid={row.caption[lang].trim() === "" || undefined}
                  placeholder={words.work.caption}
                  onChange={(event) => {
                    const said = event.target.value;
                    change((now) =>
                      withRow(now, row.rowId, (film) => ({
                        ...film,
                        caption: { ...film.caption, [lang]: said },
                      })),
                    );
                  }}
                  className={`h-11 w-full min-w-0 rounded-lg border bg-transparent px-2 text-[15px] text-ink outline-none transition-colors duration-200 placeholder:text-danger hover:border-line focus-visible:border-ink ${
                    row.caption[lang].trim() === "" ? "border-danger" : "border-transparent"
                  } ${row.isVisible ? "" : "opacity-50"}`}
                />
              </SwapFilm>

              <IconButton
                name={words.work.star(nameOf(row))}
                pressed={row.isInScene}
                onClick={() => {
                  if (row.isInScene) say(words.work.starred);
                  else change((now) => starred(now, row.rowId));
                }}
              >
                <StarGlyph on={row.isInScene} />
              </IconButton>
              <IconButton
                name={(row.isVisible ? words.work.hide : words.work.show)(nameOf(row))}
                onClick={() => {
                  const why = mustStay(row);
                  if (why !== null) return say(why);
                  change((now) =>
                    withRow(now, row.rowId, (film) => ({ ...film, isVisible: !film.isVisible })),
                  );
                }}
              >
                <span className={row.isVisible ? "text-ink" : ""}>
                  <EyeGlyph on={row.isVisible} />
                </span>
              </IconButton>
              <IconButton
                danger
                name={words.work.delete(nameOf(row))}
                onClick={() => {
                  const why = mustStay(row);
                  if (why === null) onDelete(row.rowId);
                  else say(why);
                }}
              >
                <BinGlyph />
              </IconButton>
            </div>
            <FilmState film={row.film} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A film's picture, which is pressed to put another film in its place. */
function SwapFilm({
  row,
  name,
  onUploaded,
  say,
  children,
}: {
  row: EditFilm;
  name: string;
  onUploaded: (next: EditFilm) => void;
  say: (text: string) => void;
  children: React.ReactNode;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.home;
  const input = useRef<HTMLInputElement>(null);
  // Its name, its star and its place stay as they are; only the film changes.
  const upload = useUpload("film", (result, file) => {
    onUploaded({
      ...row,
      id: null,
      builtIn: null,
      startsAs: null,
      assetId: result.assetId,
      film: sentFilm(result, file),
    });
    say(words.upload.done);
  });

  return (
    <>
      <button
        type="button"
        aria-label={words.work.change(name)}
        title={words.work.change(name)}
        disabled={upload.sent !== null}
        onClick={() => input.current?.click()}
        className={`group relative h-[66px] w-[44px] flex-none cursor-pointer overflow-hidden rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
          row.isVisible ? "" : "opacity-50"
        }`}
      >
        <FilmThumb film={row.film} className="h-full w-full" />
        {/* Always there: a finger has no hover to find it with. */}
        <span className="absolute inset-x-0 bottom-0 grid h-6 place-items-center bg-black/55 text-white transition-[height] duration-200 group-hover:h-full">
          <span className="scale-75">
            <UploadGlyph />
          </span>
        </span>
      </button>
      <FileInput slot="film" label={words.work.change(name)} inputRef={input} onFile={upload.send} />

      <span className="min-w-0 flex-1">
        {upload.sent === null ? (
          <>
            {children}
            <Problem text={upload.problem} retry={upload.retry} retryLabel={words.upload.retry} />
          </>
        ) : (
          <span className="flex items-center justify-between gap-2 px-2 text-[14px] text-ink">
            {words.upload.sending(
              new Intl.NumberFormat(locale, { style: "percent" }).format(upload.sent),
            )}
            <TextButton onClick={upload.cancel}>{words.upload.cancel}</TextButton>
          </span>
        )}
      </span>
    </>
  );
}
