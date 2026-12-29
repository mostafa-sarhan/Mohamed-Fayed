/**
 * Keeping the student's address on the picture.
 *
 * Anybody can open the inspector and delete the mark, or hide it with one
 * CSS rule, and then record a clean copy. This watches it and, when it is
 * gone, pauses the film and puts it back.
 *
 * **It judges the result, not the event.** The tempting design is to listen
 * for changes and treat each one as tampering, and it is wrong: the mark's
 * own position changes every six seconds, React rewrites attributes when the
 * theme or the language changes, a rotation re-lays out the page, and a
 * browser translating the page rewrites text nodes under it. None of those
 * takes the address off the screen, and pausing a paying student's lesson
 * because his phone turned sideways is a worse failure than a watermark
 * somebody worked to remove.
 *
 * So the question asked is only ever "can this still be read?", answered from
 * the computed style and the geometry at that moment. A change nobody can see
 * is not a change worth stopping a film over, and a mark that has been hidden
 * is caught whether it was hidden by an attribute, a stylesheet, a deleted
 * node or a transform — including the ways that fire no mutation at all.
 */

/** Why the mark cannot be read. Null means it can. */
export type MarkTrouble =
  | "gone" // not in the document any more
  | "moved" // outside the player, or off its picture
  | "hidden" // display, visibility, opacity, or no box at all
  | "text"; // the address is not what it says

/** What a reading of the mark needs to know, so the test can supply it. */
export type MarkSight = {
  /** Is the node still in the document, inside the player? */
  connected: boolean;
  inside: boolean;
  /** The text the node actually shows. */
  text: string;
  /** From `getComputedStyle`. */
  display: string;
  visibility: string;
  opacity: string;
  /** The node's box, and the player's, in the same coordinates. */
  box: { top: number; left: number; width: number; height: number };
  player: { top: number; left: number; width: number; height: number };
};

/**
 * Below this the mark is not a mark any more.
 *
 * It is drawn at 38% on purpose — legible in a recording, quiet under the
 * lesson — so the threshold has to sit well below that and still above
 * "invisible". A tenth of full is far dimmer than anything the design uses
 * and far brighter than nothing.
 */
export const LEAST_OPACITY = 0.1;

/** And below this it is too small to read, whatever its opacity says. */
export const LEAST_SIZE = 6;

/**
 * Reads one sighting of the mark and says what is wrong with it.
 *
 * Geometry is only judged when the player has a box of its own. In a test
 * environment with no layout every box is zero, and treating that as "the
 * mark is hidden" would mean the watcher could only ever be tested by
 * mocking the thing being tested. A real browser mid-way through entering
 * full screen is the same case for a frame or two, which is the other reason
 * this is not read as trouble.
 */
export function readMark(sight: MarkSight, email: string): MarkTrouble | null {
  if (!sight.connected) return "gone";
  if (!sight.inside) return "moved";

  // The address has to be there. `includes` rather than equality, because a
  // browser translating the page can wrap the text in elements of its own,
  // and the address survives that — it is not a word anybody translates.
  if (!sight.text.includes(email)) return "text";

  if (sight.display === "none" || sight.visibility === "hidden") return "hidden";

  const opacity = Number.parseFloat(sight.opacity);
  if (Number.isFinite(opacity) && opacity < LEAST_OPACITY) return "hidden";

  const laidOut = sight.player.width > 0 && sight.player.height > 0;
  if (!laidOut) return null;

  if (sight.box.width < LEAST_SIZE || sight.box.height < LEAST_SIZE) return "hidden";

  // Inside the picture, not merely inside the element. A mark pushed a
  // thousand pixels left is still a child of the player and still invisible.
  const right = sight.box.left + sight.box.width;
  const bottom = sight.box.top + sight.box.height;
  const playerRight = sight.player.left + sight.player.width;
  const playerBottom = sight.player.top + sight.player.height;
  const overlaps =
    right > sight.player.left &&
    sight.box.left < playerRight &&
    bottom > sight.player.top &&
    sight.box.top < playerBottom;

  return overlaps ? null : "moved";
}

/** Takes a sighting of a real node. */
export function sightOf(node: HTMLElement, player: HTMLElement): MarkSight {
  const style = window.getComputedStyle(node);
  return {
    connected: node.isConnected,
    inside: player.contains(node),
    text: node.textContent ?? "",
    display: style.display,
    visibility: style.visibility,
    opacity: style.opacity,
    box: rectOf(node),
    player: rectOf(player),
  };
}

function rectOf(node: HTMLElement): { top: number; left: number; width: number; height: number } {
  const box = node.getBoundingClientRect();
  return { top: box.top, left: box.left, width: box.width, height: box.height };
}

/**
 * The declarations a repair writes back, with `!important`.
 *
 * `!important` because the commonest way to hide an element is a stylesheet
 * rule, and an ordinary inline value loses to one of those. Nothing sets
 * these while the mark is behaving — they appear only once somebody has
 * taken it away, which is when being heavy-handed is the right answer.
 *
 * Only what makes it readable. Where it sits is left to the component, which
 * moves it every six seconds.
 */
export const REPAIRS: readonly (readonly [string, string])[] = [
  ["display", "block"],
  ["visibility", "visible"],
  ["opacity", "1"],
  ["position", "absolute"],
  ["transform", "none"],
  ["clip-path", "none"],
  ["filter", "none"],
  ["font-size", "12px"],
  ["z-index", "10"],
  ["pointer-events", "none"],
] as const;

/**
 * Puts the mark back: into the player if it was taken out, then its address
 * and its declarations.
 *
 * The node React already owns is re-inserted rather than a fresh one being
 * mounted in its place. Remounting looks tidier and is a trap: React removes
 * the subtree it is replacing with `removeChild`, and a node somebody deleted
 * in the inspector is not there to remove, so the repair for a deleted mark
 * would crash the page it was repairing. Handing the same node back keeps
 * React's view of the document true.
 *
 * Appended last, which puts it after the controls in document order. Stacking
 * is decided by `z-index` here — 10 against the control bar's 20 — so last in
 * the markup is still underneath them, and it cannot be clicked either way.
 */
export function repairMark(node: HTMLElement, player: HTMLElement, email: string): void {
  if (!player.contains(node)) player.append(node);
  if (node.textContent !== email) node.textContent = email;
  for (const [name, value] of REPAIRS) node.style.setProperty(name, value, "important");
}
