/**
 * The words the owner has ruled out of this project.
 *
 * Assembled from pieces rather than written out, because the tests that
 * police them are themselves files in the project: spelling the word here
 * would put it back in the source the guard is reading.
 */
export const FORBIDDEN_WORDS = [
  ["master", "class"].join(""),
  ["ماستر", " ", "كلاس"].join(""),
];
