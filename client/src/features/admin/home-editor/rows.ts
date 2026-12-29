import type { EditFilm, FileState, HomeSave } from "../site.api";
import { SCENE_FILMS } from "../site.api";
import type { UploadResult } from "../upload-media";

type Home = HomeSave["home"];

/**
 * A film that has just arrived: drawn from the owner's own file until the
 * server has prepared its copy.
 */
export function sentFilm(result: UploadResult, file: File): FileState {
  return {
    fileId: result.assetId,
    src: result.src ?? URL.createObjectURL(file),
    posterSrc: null,
    state: result.status === "READY" ? "ready" : "preparing",
    percent: 0,
  };
}

/** One film of the list changed, by its row. */
export function withRow(home: Home, rowId: string, make: (row: EditFilm) => EditFilm): Home {
  return { ...home, films: home.films.map((row) => (row.rowId === rowId ? make(row) : row)) };
}

/**
 * The star put on one film.
 *
 * The scene has three places and they are always full, so a fourth star takes
 * the place of the first rather than leaving the owner to work out which to
 * take off before he can put one on.
 */
export function starred(home: Home, rowId: string): Home {
  const on = home.films.filter((row) => row.isInScene && row.isVisible);
  const gives = on.length >= SCENE_FILMS ? on[0]?.rowId : undefined;

  return {
    ...home,
    films: home.films.map((row) => {
      if (row.rowId === rowId) return { ...row, isInScene: true, isVisible: true };
      return row.rowId === gives ? { ...row, isInScene: false } : row;
    }),
  };
}

/** "150+" back into the figure the page counts up to and what follows it. */
export function readFigure(typed: string): { value: number; suffix: string } | null {
  const found = /^\s*(\d[\d,]*)(.*)$/su.exec(typed);
  if (found === null) return null;
  const value = Number((found[1] ?? "").replaceAll(",", ""));
  const suffix = (found[2] ?? "").trim();
  return value <= 1_000_000 && suffix.length <= 8 ? { value, suffix } : null;
}
