/**
 * What only the files that came with the site need: where each film is most
 * itself, in seconds, and the drawn size of each mark. By the key the server
 * gives them; an upload of the owner's has none of this and needs none.
 */
export const FILM_STARTS: Record<string, number> = {
  "work-1": 5.05,
  "work-2": 3.05,
  "work-3": 6.06,
  "work-4": 1.45,
  "work-5": 2.45,
  "work-6": 2.56,
  "work-7": 1.45,
};

/** The order the scene's three were composed in, which is not the gallery's. */
export const SCENE_ORDER = ["work-1", "work-6", "work-2"];

export const MARK_SIZES: Record<string, { width: number; height: number }> = {
  "logo-1": { width: 114, height: 75 },
  "logo-2": { width: 230, height: 36 },
  "logo-3": { width: 142, height: 61 },
  "logo-4": { width: 230, height: 17 },
  "logo-5": { width: 142, height: 61 },
  "logo-6": { width: 160, height: 54 },
  "logo-7": { width: 138, height: 63 },
  "logo-8": { width: 168, height: 51 },
};

/** The portrait, until he sends another. */
export const MENTOR_PHOTO = "/home/mentor.jpg";
