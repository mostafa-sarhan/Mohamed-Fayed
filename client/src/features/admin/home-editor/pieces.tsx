import { useId, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../../../i18n/useAdminI18n";
import type { FileState } from "../site.api";
import type { UploadResult, UploadSlot } from "../upload-media";
import { acceptOf, useUpload } from "./useUpload";

export type Lang = "en" | "ar";
export type Words = { en: string; ar: string };

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export const FIELD =
  "w-full min-w-0 rounded-xl border bg-bg px-4 text-[15px] text-ink outline-none transition-colors duration-200 placeholder:text-muted focus-visible:border-ink focus-visible:shadow-[0_0_0_1px_var(--ink)]";

/**
 * One box, in the language being edited.
 *
 * An empty one is marked as soon as it is empty: every box here is something
 * a visitor reads, so there is no such thing as one left blank on purpose.
 */
export function Box({
  id,
  label,
  hint,
  rows = 0,
  lang,
  value,
  onChange,
  hideLabel = false,
}: {
  id: string;
  label: string;
  hint?: string;
  /** Lines to show. None for a single-line box. */
  rows?: number;
  lang: Lang;
  value: Words;
  onChange: (next: Words) => void;
  /** Said to a screen reader and shown as the placeholder instead. */
  hideLabel?: boolean;
}) {
  const { t } = useI18n();
  const empty = value[lang].trim() === "";
  /*
   * An Arabic box with no Arabic in it.
   *
   * The live site has one: the Arabic mentor's name is saved as "Mohamed
   * Fayed", so the Arabic home page introduces him in English and nothing in
   * the dashboard says so. It is said here rather than in each form because
   * every bilingual box on this page is this component, so one check covers
   * all of them and none can be forgotten.
   *
   * A notice and not an error. His content is his: nothing is changed, the
   * border stays as it is and saving is not blocked. Some of these boxes are
   * meant to hold Latin text and only he knows which.
   */
  const noArabic = lang === "ar" && !empty && !HAS_ARABIC.test(value[lang]);
  const shared = {
    id,
    value: value[lang],
    dir: lang === "ar" ? "rtl" : "ltr",
    lang,
    "aria-invalid": empty || undefined,
    placeholder: hideLabel ? label : undefined,
    onChange: (event: { target: { value: string } }) =>
      onChange({ ...value, [lang]: event.target.value }),
  };
  const border = empty ? "border-danger" : "border-field";

  return (
    <div className="grid min-w-0 gap-2">
      <div className={hideLabel ? "sr-only" : "flex items-baseline justify-between gap-3"}>
        <label htmlFor={id} className="text-[14px] font-medium text-ink">
          {label}
        </label>
        {hint === undefined ? null : <span className="text-[13px] text-muted">{hint}</span>}
      </div>
      {rows > 0 ? (
        <textarea
          {...shared}
          rows={rows}
          className={`${FIELD} ${border} resize-y py-3 leading-[1.7]`}
        />
      ) : (
        <input {...shared} type="text" className={`${FIELD} ${border} h-12`} />
      )}
      {noArabic ? <p className="text-[13px] text-muted">{t.admin.home.noArabicHere}</p> : null}
    </div>
  );
}

/**
 * Any letter of the Arabic script.
 *
 * The main block plus the supplement, which is where a few letters Egyptian
 * writing uses sit. Digits, punctuation and spaces are deliberately outside
 * it: "2024" and "—" are not Arabic and a box holding only those has not
 * been written yet.
 */
const HAS_ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** A square button holding one drawing. Its name is said, and shown on hover. */
export function IconButton({
  name,
  pressed,
  danger = false,
  disabled = false,
  onClick,
  children,
}: {
  name: string;
  pressed?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      {...(pressed === undefined ? {} : { "aria-pressed": pressed })}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-11 w-10 flex-none cursor-pointer place-items-center rounded-[10px] text-muted transition-colors duration-200 hover:bg-chip disabled:cursor-not-allowed disabled:opacity-30 ${
        danger ? "hover:text-danger" : "hover:text-ink aria-pressed:text-ink"
      } ${FOCUS}`}
    >
      {children}
    </button>
  );
}

/**
 * The dashed area a file is chosen from or dropped on.
 *
 * While it is being sent the area itself fills up, and the only thing to
 * press is Cancel.
 */
export function Drop({
  slot,
  label,
  onUploaded,
}: {
  slot: UploadSlot;
  label: string;
  onUploaded: (result: UploadResult, file: File) => void;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.home.upload;
  const upload = useUpload(slot, onUploaded);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div className="min-w-0">
      {upload.sent === null ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(event) => {
            // Without this the browser refuses the drop, silently.
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            const file = event.dataTransfer.files[0];
            if (file !== undefined) upload.send(file);
          }}
          className={`flex min-h-[72px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-[14px] border-[1.5px] border-dashed px-4 text-[15px] font-semibold transition-colors duration-200 hover:border-ink hover:bg-chip hover:text-ink ${
            over ? "border-ink bg-chip text-ink" : "border-field text-muted"
          } ${FOCUS}`}
        >
          <UploadGlyph />
          {label}
        </button>
      ) : (
        <Sending sent={upload.sent} label={label} locale={locale} onCancel={upload.cancel} />
      )}

      <Problem text={upload.problem} retry={upload.retry} retryLabel={words.retry} />
      <FileInput slot={slot} label={label} inputRef={input} onFile={upload.send} />
    </div>
  );
}

function Sending({
  sent,
  label,
  locale,
  onCancel,
}: {
  sent: number;
  label: string;
  locale: string;
  onCancel: () => void;
}) {
  const words = useI18n().t.admin.home.upload;
  const percent = new Intl.NumberFormat(locale, { style: "percent" }).format(sent);

  return (
    <div className="relative flex min-h-[72px] items-center justify-between gap-3 overflow-hidden rounded-[14px] border-[1.5px] border-ink px-5">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(sent * 100)}
        className="absolute inset-y-0 start-0 bg-chip transition-[width] duration-200"
        style={{ width: `${String(Math.round(sent * 100))}%` }}
      />
      <span className="relative text-[15px] font-semibold text-ink">{words.sending(percent)}</span>
      <TextButton onClick={onCancel}>{words.cancel}</TextButton>
    </div>
  );
}

export function Problem({
  text,
  retry,
  retryLabel,
}: {
  text: string | null;
  retry?: (() => void) | null;
  retryLabel?: string;
}) {
  if (text === null) return null;
  return (
    <p role="alert" className="m-0 mt-2 flex flex-wrap items-center gap-x-3 text-[14px] text-danger">
      {text}
      {retry == null ? null : <TextButton onClick={retry}>{retryLabel}</TextButton>}
    </p>
  );
}

/** The real file input, out of sight behind whatever opens it. */
export function FileInput({
  slot,
  label,
  inputRef,
  onFile,
}: {
  slot: UploadSlot;
  label: string;
  inputRef: React.RefObject<HTMLInputElement>;
  onFile: (file: File) => void;
}) {
  return (
    <input
      ref={inputRef}
      type="file"
      hidden
      aria-label={label}
      accept={acceptOf(slot)}
      onChange={(event) => {
        const file = event.target.files?.[0];
        // Cleared so choosing the same file twice in a row counts twice.
        event.target.value = "";
        if (file !== undefined) onFile(file);
      }}
    />
  );
}

/** An underlined word or two that does something. */
export function TextButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative min-h-11 cursor-pointer text-[14px] font-semibold text-ink underline decoration-1 underline-offset-4 nav:min-h-8 ${FOCUS}`}
    >
      {children}
    </button>
  );
}

/** A film's picture, small: its still, or a frame of the film itself. */
export function FilmThumb({ film, className }: { film: FileState; className: string }) {
  const look = `block bg-chip object-cover ${className}`;
  if (film.posterSrc !== null) return <img src={film.posterSrc} alt="" className={look} />;
  if (film.src === null) return <span className={look} />;
  // `#t` asks for a frame a moment in: the very first is often black.
  return <video src={`${film.src}#t=0.6`} muted playsInline preload="metadata" className={look} />;
}

/** Under a film the server is still preparing, or could not. */
export function FilmState({ film }: { film: FileState }) {
  const { t, locale } = useI18n();
  const words = t.admin.home.upload;
  if (film.state === "ready") return null;
  if (film.state === "failed") return <Problem text={words.unreadable} />;

  const percent = new Intl.NumberFormat(locale, { style: "percent" }).format(film.percent / 100);
  return (
    <div className="mt-2">
      <p className="m-0 text-[13px] text-muted">{words.preparing(percent)}</p>
      <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-chip">
        <div
          className="h-full bg-ink transition-[width] duration-700"
          style={{ width: `${String(film.percent)}%` }}
        />
      </div>
    </div>
  );
}

/**
 * One part of the page, folded away until it is wanted.
 *
 * What is inside stays mounted while it is closed, and only stops being
 * reachable: closing a part must not cancel the film being sent from it.
 */
export function Part({
  id,
  title,
  note,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  note: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const body = useId();
  return (
    <section id={`part-${id}`} className="scroll-mt-[calc(44dvh+76px)] border-b border-line nav:scroll-mt-20">
      <h2 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={body}
          onClick={onToggle}
          className={`flex min-h-[68px] w-full cursor-pointer items-center gap-3 text-start text-[18px] font-medium transition-colors duration-200 hover:text-ink ${
            open ? "text-ink" : "text-muted"
          } ${FOCUS}`}
        >
          <span className="flex-1">{title}</span>
          <span className="text-[14px] font-normal text-muted">{note}</span>
          <svg
            width="18"
            height="18"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
            className={`flex-none transition-transform duration-300 ${open ? "rotate-180" : ""}`}
          >
            <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </h2>
      <div
        id={body}
        {...(open ? {} : { inert: "" as unknown as boolean })}
        className={`grid transition-[grid-template-rows,visibility] duration-300 ease-out ${
          open ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]"
        }`}
      >
        {/* Room for the focus rings, which the fold would otherwise clip. */}
        <div className="-mx-1 min-h-0 overflow-hidden px-1">
          <div className="grid grid-cols-1 gap-5 pb-8 pt-1">{children}</div>
        </div>
      </div>
    </section>
  );
}

/* -- the drawings ----------------------------------------------------------- */

function Glyph({ children, fill = "none" }: { children: ReactNode; fill?: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill={fill}
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const UploadGlyph = () => (
  <Glyph>
    <path d="M10 13V3.5M6 7l4-3.8L14 7M3.5 12v3.2a1.3 1.3 0 0 0 1.3 1.3h10.4a1.3 1.3 0 0 0 1.3-1.3V12" />
  </Glyph>
);
export const StarGlyph = ({ on }: { on: boolean }) => (
  <Glyph fill={on ? "currentColor" : "none"}>
    <path d="m10 2.8 2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z" />
  </Glyph>
);
export const EyeGlyph = ({ on }: { on: boolean }) => (
  <Glyph>
    <path d="M1.8 10S4.8 4.6 10 4.6 18.2 10 18.2 10 15.2 15.4 10 15.4 1.8 10 1.8 10z" />
    {on ? <circle cx="10" cy="10" r="2.5" /> : <path d="M3.5 16.5l13-13" />}
  </Glyph>
);
export const BinGlyph = () => (
  <Glyph>
    <path d="M3.5 5.5h13M8 5.5V3.6h4v1.9M5 5.5l.7 11h8.6l.7-11M8.4 8.8v4.6M11.6 8.8v4.6" />
  </Glyph>
);
