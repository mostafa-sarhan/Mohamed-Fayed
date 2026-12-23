import { ar } from "./ar";
import { en } from "./en";
import type { Lang } from "./lang";
import type { Dictionary } from "./types";

/**
 * Both languages, in the bundle.
 *
 * Not split and fetched per language on purpose: the two dictionaries are a
 * few kilobytes of text between them, and the language switch has to be
 * instant — it keeps the page, the query and the scroll position, and a
 * network round trip in the middle of that would show an empty page or a
 * flash of the old language.
 */
export const DICTIONARIES: Record<Lang, Dictionary> = { ar, en };
