import { useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { freePlaylistUrl, freePosterUrl } from "../course/course.api";
import { useHls } from "../learn/use-hls";

/**
 * A free lesson, playing under its own row.
 *
 * The same protected stream as anywhere else on the site, through the free
 * routes: the server proves the lesson is free on every request, so one that
 * stops being free stops playing. Mounted when the row is opened and taken
 * away when it is closed, which is also what stops the film.
 */
export function FreeFilm({ lessonId, title }: { lessonId: string; title: string }) {
  const { t } = useI18n();
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const film = useHls({ video, src: freePlaylistUrl(lessonId), startAt: 0, attempt });

  return (
    <>
      <video
        ref={setVideo}
        controls
        controlsList="nodownload"
        autoPlay
        playsInline
        poster={freePosterUrl(lessonId)}
        aria-label={title}
      />
      {film.trouble === null ? null : (
        <p role="alert" className="co-trouble">
          {t.content.trouble}{" "}
          <button type="button" onClick={() => setAttempt((count) => count + 1)}>
            {t.content.failed.again}
          </button>
        </p>
      )}
    </>
  );
}

/** The same film moving silently in its frame, while a mouse rests on it. */
export function FilmGlance({ lessonId }: { lessonId: string }) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [moving, setMoving] = useState(false);
  useHls({ video, src: freePlaylistUrl(lessonId), startAt: 0, attempt: 0 });

  return (
    <video
      ref={setVideo}
      muted
      className={moving ? "is-moving" : ""}
      onPlaying={() => setMoving(true)}
      autoPlay
      loop
      playsInline
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}
