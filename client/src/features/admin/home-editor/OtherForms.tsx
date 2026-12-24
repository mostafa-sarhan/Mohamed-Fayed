import { useEffect, useState } from "react";
import { MoveButtons } from "../../../components/admin/MoveButtons";
import { homeContent } from "../../home/default-content";
import { useI18n } from "../../../i18n/useI18n";
import { newRowId, type EditNumber, type EditQuestion, type HomeSave } from "../site.api";
import { moved } from "../useHomeEditor";
import { BinGlyph, Box, Drop, FIELD, IconButton, type Lang } from "./pieces";
import { readFigure } from "./rows";

type Home = HomeSave["home"];
type FormProps = {
  home: Home;
  lang: Lang;
  change: (make: (home: Home) => Home) => void;
  say: (text: string) => void;
};

/** Replaces one of a fixed pair, keeping it a pair. */
function replaceAt<T>(pair: [T, T], at: 0 | 1, make: (row: T) => T): [T, T] {
  return at === 0 ? [make(pair[0]), pair[1]] : [pair[0], make(pair[1])];
}

export function AudiencesForm({ home, lang, change }: Omit<FormProps, "say">) {
  const words = useI18n().t.admin.home.audiences;
  return (
    <>
      {([0, 1] as const).map((at) => (
        <div key={at} className="grid grid-cols-1 gap-4">
          <Box
            id={`audience-${String(at)}-heading`}
            label={at === 0 ? words.firstHeading : words.secondHeading}
            lang={lang}
            value={home.audiences[at].heading}
            onChange={(heading) =>
              change((now) => ({
                ...now,
                audiences: replaceAt(now.audiences, at, (panel) => ({ ...panel, heading })),
              }))
            }
          />
          <Box
            id={`audience-${String(at)}-body`}
            label={at === 0 ? words.firstBody : words.secondBody}
            rows={4}
            lang={lang}
            value={home.audiences[at].body}
            onChange={(body) =>
              change((now) => ({
                ...now,
                audiences: replaceAt(now.audiences, at, (panel) => ({ ...panel, body })),
              }))
            }
          />
        </div>
      ))}
    </>
  );
}

export function MentorForm({ home, lang, change, say }: FormProps) {
  const { t } = useI18n();
  const words = t.admin.home.mentor;

  return (
    <>
      <div>
        <div className="mb-3 flex items-center gap-4">
          <img
            src={home.mentorPhotoSrc ?? homeContent(lang).mentor.photo}
            alt=""
            className="h-[84px] w-[84px] flex-none rounded-xl bg-chip object-cover"
          />
          <div className="min-w-0">
            <p className="m-0 text-[15px] font-semibold text-ink">{words.photo}</p>
            <p className="m-0 mt-0.5 text-[14px] text-muted">{words.photoHint}</p>
          </div>
        </div>
        <Drop
          slot="photo"
          label={words.changePhoto}
          onUploaded={(result, file) => {
            change((now) => ({
              ...now,
              mentorPhotoAssetId: result.assetId,
              mentorPhotoSrc: URL.createObjectURL(file),
            }));
            say(t.admin.home.upload.done);
          }}
        />
      </div>

      <Box
        id="mentor-name"
        label={words.name}
        hint={t.admin.home.opening.headlineHint}
        rows={2}
        lang={lang}
        value={home.mentorName}
        onChange={(mentorName) => change((now) => ({ ...now, mentorName }))}
      />
      <Box
        id="mentor-bio"
        label={words.about}
        rows={7}
        lang={lang}
        value={home.mentorBio}
        onChange={(mentorBio) => change((now) => ({ ...now, mentorBio }))}
      />

      <div className="grid grid-cols-2 gap-3">
        {([0, 1] as const).map((at) => (
          <div key={at} className="grid min-w-0 grid-cols-1 content-start gap-2">
            <Figure
              id={`number-${String(at)}-value`}
              label={at === 0 ? words.firstNumber : words.secondNumber}
              figure={home.numbers[at]}
              onChange={(next) =>
                change((now) => ({
                  ...now,
                  numbers: replaceAt(now.numbers, at, (figure) => ({ ...figure, ...next })),
                }))
              }
            />
            <Box
              id={`number-${String(at)}-label`}
              label={words.counts}
              hideLabel
              rows={2}
              lang={lang}
              value={home.numbers[at].label}
              onChange={(label) =>
                change((now) => ({
                  ...now,
                  numbers: replaceAt(now.numbers, at, (figure) => ({ ...figure, label })),
                }))
              }
            />
          </div>
        ))}
      </div>
    </>
  );
}

const asTyped = (figure: EditNumber): string =>
  figure.value === null ? "" : `${String(figure.value)}${figure.suffix}`;

/**
 * A figure, written the way it is read: "150+" in one box.
 *
 * Held as it is typed, since half a number is not one yet. A box left with no
 * number in it goes back to the last one it had.
 */
function Figure({
  id,
  label,
  figure,
  onChange,
}: {
  id: string;
  label: string;
  figure: EditNumber;
  onChange: (next: { value: number; suffix: string }) => void;
}) {
  const settled = asTyped(figure);
  const [typed, setTyped] = useState(settled);
  useEffect(() => {
    setTyped((now) => {
      const read = readFigure(now);
      const same = read !== null && `${String(read.value)}${read.suffix}` === settled;
      return same ? now : settled;
    });
  }, [settled]);

  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor={id} className="text-[14px] font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        dir="ltr"
        inputMode="tel"
        maxLength={16}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          const read = readFigure(event.target.value);
          if (read !== null) onChange(read);
        }}
        onBlur={() => setTyped(settled)}
        className={`${FIELD} h-12 border-field`}
      />
    </div>
  );
}

export function MarksForm({
  home,
  lang,
  change,
  say,
  onDelete,
}: FormProps & { onDelete: (rowId: string) => void }) {
  const { t } = useI18n();
  const words = t.admin.home.marks;

  return (
    <div>
      <p className="m-0 mb-4 text-[14px] leading-relaxed text-muted">{words.hint}</p>
      <ul className="m-0 mb-4 grid list-none grid-cols-3 gap-2 p-0">
        {home.logos.map((row) => {
          const name = row.name[lang].trim() || words.untitled;
          return (
            <li key={row.rowId} className="group relative">
              <button
                type="button"
                aria-label={words.press(name)}
                aria-pressed={row.isVisible}
                onClick={() =>
                  change((now) => ({
                    ...now,
                    logos: now.logos.map((logo) =>
                      logo.rowId === row.rowId ? { ...logo, isVisible: !logo.isVisible } : logo,
                    ),
                  }))
                }
                // Black in both themes: it is the strip they stand on.
                className="grid h-[84px] w-full cursor-pointer place-items-center rounded-xl bg-[#040404] p-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <img
                  src={row.src ?? undefined}
                  alt=""
                  className={`max-h-11 max-w-full object-contain transition-opacity duration-300 ${
                    row.isVisible ? "" : "opacity-20"
                  }`}
                />
              </button>
              <button
                type="button"
                aria-label={words.delete(name)}
                title={words.delete(name)}
                onClick={() => onDelete(row.rowId)}
                className="absolute end-1 top-1 grid h-8 w-8 cursor-pointer place-items-center rounded-lg bg-white/15 text-white transition-opacity duration-200 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
              >
                <span className="scale-[0.8]">
                  <BinGlyph />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Drop
        slot="logo"
        label={words.add}
        onUploaded={(result, file) => {
          const name = file.name.replace(/\.[^.]+$/u, "").slice(0, 120);
          change((now) => ({
            ...now,
            logos: [
              ...now.logos,
              {
                rowId: newRowId(),
                id: null,
                assetId: result.assetId,
                builtIn: null,
                startsAs: null,
                name: { en: name, ar: name },
                isVisible: true,
                src: URL.createObjectURL(file),
              },
            ],
          }));
          say(t.admin.home.upload.done);
        }}
      />
    </div>
  );
}

export function QuestionsForm({
  home,
  lang,
  change,
  onDelete,
}: Omit<FormProps, "say"> & { onDelete: (rowId: string) => void }) {
  const { t, locale } = useI18n();
  const words = t.admin.home.questions;
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    if (added === null) return;
    document.getElementById(`q-${added}`)?.focus();
    setAdded(null);
  }, [added]);

  const edit = (rowId: string, make: (row: EditQuestion) => EditQuestion): void =>
    change((now) => ({
      ...now,
      questions: now.questions.map((row) => (row.rowId === rowId ? make(row) : row)),
    }));
  const move = (at: number, by: -1 | 1): void =>
    change((now) => ({ ...now, questions: moved(now.questions, at, by) }));

  return (
    <div>
      <ul className="m-0 list-none p-0">
        {home.questions.map((row, at) => {
          const name = words.number(new Intl.NumberFormat(locale).format(at + 1));
          return (
            <li key={row.rowId} className="grid grid-cols-1 gap-2 border-b border-line py-4 first:pt-0">
              <div className="flex items-center">
                <span className="flex-1 text-[14px] font-medium text-muted">{name}</span>
                <MoveButtons
                  label={name}
                  canUp={at > 0}
                  canDown={at < home.questions.length - 1}
                  busy={false}
                  onUp={() => move(at, -1)}
                  onDown={() => move(at, 1)}
                />
                <IconButton
                  danger
                  name={words.delete(name)}
                  // The page always has at least one.
                  disabled={home.questions.length === 1}
                  onClick={() => onDelete(row.rowId)}
                >
                  <BinGlyph />
                </IconButton>
              </div>
              <Box
                id={`q-${row.rowId}`}
                label={words.question}
                hideLabel
                lang={lang}
                value={row.question}
                onChange={(question) => edit(row.rowId, (now) => ({ ...now, question }))}
              />
              <Box
                id={`a-${row.rowId}`}
                label={words.answer}
                hideLabel
                rows={3}
                lang={lang}
                value={row.answer}
                onChange={(answer) => edit(row.rowId, (now) => ({ ...now, answer }))}
              />
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => {
          const rowId = newRowId();
          change((now) => ({
            ...now,
            questions: [
              ...now.questions,
              {
                rowId,
                id: null,
                question: { en: "", ar: "" },
                answer: { en: "", ar: "" },
                isVisible: true,
              },
            ],
          }));
          setAdded(rowId);
        }}
        className="mt-4 h-12 w-full cursor-pointer rounded-xl bg-chip text-[15px] font-semibold text-ink transition-colors duration-200 hover:bg-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        + {words.add}
      </button>
    </div>
  );
}
