import { useCallback, useEffect, useRef, useState } from "react";
import {
  isPreviewPart,
  PREVIEW_PRESSED,
  PREVIEW_SHOW,
  type PreviewPart,
} from "../../home/preview-frame";
import type { SavedHome } from "../../home/site.api";
import { PREVIEW_MESSAGE, PREVIEW_READY } from "../../home/use-site-content";
import { useI18n } from "../../../i18n/useAdminI18n";
import type { HomeSave } from "../site.api";
import type { Lang } from "./pieces";
import { Segments } from "./Segments";

/** The widths it is drawn at: a laptop's and a phone's. */
const WIDTH = { computer: 1440, phone: 390 } as const;
type Screen = keyof typeof WIDTH;

/** How tall a phone's page has to be shown for it to look like a phone. */
const PHONE_HEIGHT = 740;

/**
 * The page beside the forms.
 *
 * The frame holds the real site, not a rendering of it: the same components,
 * the same stylesheet, at the width of a real screen and then made smaller to
 * fit. Every keystroke is posted into it, so what the owner is looking at is
 * what a visitor will see.
 */
export function Preview({
  home,
  lang,
  part,
  onPressed,
}: {
  home: HomeSave["home"];
  lang: Lang;
  /** The part whose form is open, which the page is brought to. */
  part: PreviewPart | null;
  onPressed: (part: PreviewPart) => void;
}) {
  const words = useI18n().t.admin.home.preview;
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [screen, setScreen] = useState<Screen>(() =>
    window.matchMedia("(min-width: 900px)").matches ? "computer" : "phone",
  );
  const [room, setRoom] = useState({ width: 0, height: 0 });

  const latest = useRef({ home, part, onPressed });
  latest.current = { home, part, onPressed };

  /*
   * Addressed to our own origin and nowhere else. `postMessage` with "*" is
   * the standard way this goes wrong: the frame is ours today and a redirect
   * away from ours tomorrow, and the message carries the whole unsaved page.
   */
  const post = useCallback((message: object) => {
    frame.current?.contentWindow?.postMessage(message, window.location.origin);
  }, []);
  const send = useCallback(() => {
    post({ type: PREVIEW_MESSAGE, home: previewShape(latest.current.home) });
  }, [post]);

  useEffect(send, [home, send]);

  useEffect(() => {
    if (part !== null) post({ type: PREVIEW_SHOW, part });
  }, [part, post]);

  /*
   * What the frame says back: that it is listening, or that a part of it was
   * pressed. `onLoad` is not enough on its own, because it fires before the
   * framed app has mounted, so a draft posted then arrives at a window with
   * no listener and vanishes.
   */
  useEffect(() => {
    let timer = 0;
    function hear(event: MessageEvent): void {
      if (event.origin !== window.location.origin) return;
      if (event.source !== frame.current?.contentWindow) return;

      const data = event.data as { type?: unknown; part?: unknown } | null;
      if (data?.type === PREVIEW_READY) {
        send();
        // Once the page has its pictures and so its height.
        window.clearTimeout(timer);
        timer = window.setTimeout(
          () => post({ type: PREVIEW_SHOW, part: latest.current.part ?? "opening" }),
          700,
        );
      }
      if (data?.type === PREVIEW_PRESSED && isPreviewPart(data.part)) {
        latest.current.onPressed(data.part);
      }
    }

    window.addEventListener("message", hear);
    return () => {
      window.removeEventListener("message", hear);
      window.clearTimeout(timer);
    };
  }, [post, send]);

  useEffect(() => {
    const element = box.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setRoom({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const width = WIDTH[screen];
  const scale =
    room.width === 0
      ? 1
      : screen === "computer"
        ? room.width / width
        : Math.min(1, room.height / PHONE_HEIGHT, room.width / width);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-none items-center justify-between gap-3 px-4 py-2.5 nav:px-5 nav:py-3">
        <p className="m-0 text-[14px] text-muted">{lang === "ar" ? words.inArabic : words.inEnglish}</p>
        <Segments
          label={words.width}
          options={[
            { value: "computer", label: words.computer },
            { value: "phone", label: words.phone },
          ]}
          value={screen}
          onChange={setScreen}
        />
      </div>

      <div ref={box} className="relative mx-4 mb-4 min-h-0 flex-1 overflow-hidden nav:mx-5 nav:mb-5">
        <iframe
          ref={frame}
          onLoad={send}
          title={words.title}
          src={`/${lang}`}
          className="absolute top-0 origin-top-left rounded-[24px] border-0 bg-bg shadow-[0_0_0_1px_var(--line)]"
          style={{
            width,
            height: room.height / scale,
            left: (room.width - width * scale) / 2,
            transform: `scale(${String(scale)})`,
          }}
        />
      </div>
    </div>
  );
}

/**
 * The draft, in the shape the real page reads.
 *
 * Every row goes by its row in the editor, saved or not, so a film keeps its
 * place on the page while it is being swapped for another.
 */
function previewShape(home: HomeSave["home"]): SavedHome {
  return {
    ...home,
    trailerSrc: home.trailer.src,
    trailerPosterSrc: home.trailerPosterSrc ?? home.trailer.posterSrc,
    trailerRatio: home.trailerRatio,
    films: home.films.map((row) => ({
      id: row.rowId,
      builtIn: row.startsAs,
      caption: row.caption,
      isVisible: row.isVisible,
      isInScene: row.isInScene,
      src: row.film.src,
      posterSrc: row.film.posterSrc,
    })),
    logos: home.logos.map((row) => ({
      id: row.rowId,
      builtIn: row.startsAs,
      name: row.name,
      isVisible: row.isVisible,
      src: row.src,
    })),
    questions: home.questions.map((row) => ({ ...row, id: row.rowId })),
  };
}
