import { useEffect } from "react";
import { getFilmProgress, ownerPoster, ownerSrc, type FileState, type HomeSave } from "../site.api";

type Home = HomeSave["home"];

const EVERY_MS = 1500;

/** Every film on the page that the server is still preparing. */
function waitingFor(home: Home | null): string[] {
  if (home === null) return [];
  return [home.trailer, ...home.films.map((row) => row.film)].flatMap((film) =>
    film.state === "preparing" && film.fileId !== null ? [film.fileId] : [],
  );
}

/** The page with one film's state brought up to date, wherever it is used. */
export function withFilm(home: Home, fileId: string, make: (film: FileState) => FileState): Home {
  const apply = (film: FileState): FileState => (film.fileId === fileId ? make(film) : film);
  return {
    ...home,
    trailer: apply(home.trailer),
    films: home.films.map((row) =>
      row.film.fileId === fileId ? { ...row, film: make(row.film) } : row,
    ),
  };
}

/**
 * Asks how the films being prepared are getting on, and puts each one in its
 * place when it is ready. Quiet when nothing is being prepared, and a missed
 * answer is simply asked for again.
 */
export function useFilmProgress(
  home: Home | null,
  settle: (make: (current: Home) => Home) => void,
): void {
  const waiting = waitingFor(home).join(" ");

  useEffect(() => {
    if (waiting === "") return;
    let live = true;

    const ask = async (fileId: string): Promise<void> => {
      const now = await getFilmProgress(fileId).catch(() => null);
      if (!live || now === null) return;

      settle((current) =>
        withFilm(current, fileId, (film) => {
          if (now.status === "READY") {
            return {
              fileId,
              src: ownerSrc(fileId),
              posterSrc: now.hasPoster ? ownerPoster(fileId) : null,
              state: "ready",
              percent: 100,
            };
          }
          if (now.status === "FAILED") return { ...film, state: "failed" };
          return { ...film, percent: now.percent };
        }),
      );
    };

    const timer = window.setInterval(() => {
      for (const fileId of waiting.split(" ")) void ask(fileId);
    }, EVERY_MS);

    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [waiting, settle]);
}
