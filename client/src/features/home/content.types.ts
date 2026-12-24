/**
 * The shape of everything the home page says, in one language.
 *
 * Every word on the page comes from an object of this type and nothing else.
 * No component holds a sentence; no section reaches into the dictionaries.
 * There are two reasons, and the second is the real one:
 *
 * 1. The page exists twice, in two languages, and a type that both must
 *    satisfy is what stops one of them quietly missing a line.
 * 2. **The owner is about to edit this from the dashboard.** When that lands,
 *    `GET /api/site` returns one of these per language and the built-in copy
 *    below becomes the fallback for when nothing has been saved yet. Nothing
 *    about the components changes, because they already take content as
 *    props and have never known where it came from.
 *
 * Pictures and films are paths under /home/ with plain names, never a brand's
 * name: `work-3.mp4`, not `cartier.mp4`. What a film shows is its caption's
 * job, and a caption can be changed without renaming a file.
 */

/** A film in the gallery, and in the three-way scene above it. */
export type Work = {
  /** Stable across a rename or a reorder; the key React lists by. */
  id: string;
  /** Under /home/: "work-1.mp4". */
  src: string;
  /** The still shown before it plays, and instead of it when motion is off. */
  poster?: string | undefined;
  /** "Perfume ad" — what it is, never whose it is. */
  caption: string;
  /** "Video 1" — its place in the gallery, said out loud for a screen reader. */
  index: string;
  /**
   * Where the film is most itself, in seconds. The poster is taken here and
   * playback starts here, so a three-second glance lands on the shot the film
   * was chosen for rather than on a fade from black.
   */
  startAt: number;
};

/** A client's mark in the strip under the mentor. */
export type ClientLogo = {
  id: string;
  src: string;
  /** The organisation's name: this one *is* a name, and has to be. */
  alt: string;
  /** An upload has no fixed size: it is drawn at its own, within the row. */
  width?: number | undefined;
  height?: number | undefined;
};

export type Fact = { id: string; term: string; detail: string };
export type Audience = { id: string; heading: string; body: string };
export type Question = { id: string; question: string; answer: string };

export type HomeContent = {
  hero: {
    /** One line per line, as the design breaks them. */
    headingLines: string[];
    body: string;
    join: string;
    instapay: string;
  };

  trailer: {
    /**
     * Null while it is not known, or there is a film with no still of its
     * own: the box stands dark rather than showing a picture that is about to
     * be swapped for another.
     */
    poster: string | null;
    /**
     * Null until there is a film. Once there is one it plays by itself,
     * silently, and a press starts it over with its sound.
     */
    src: string | null;
    play: string;
    /** On the film while it plays by itself, silently. */
    sound: string;
    /** What the still shows, for anyone who cannot see it. */
    alt: string;
    /** Shown in place of the film while there is none. */
    pending: string;
  };

  facts: Fact[];

  scene: {
    /** Two lines, over the three films that light up in turn. */
    headingLines: string[];
    /** Three, chosen from `works`. */
    workIds: string[];
  };

  gallery: {
    lead: string;
    label: string;
    previous: string;
    next: string;
    playPause: string;
  };

  works: Work[];

  audiences: { heading: string; items: Audience[] };

  curriculum: {
    headingLines: string[];
  };

  mentor: {
    /** Two lines, as the design breaks the name. */
    nameLines: string[];
    photo: string;
    photoAlt: string;
    body: string;
    numbers: { id: string; value: number; suffix: string; label: string }[];
    logosLabel: string;
  };

  logos: ClientLogo[];

  price: {
    heading: string;
    /** "Launch price for the first 50 students only." Takes the seat count. */
    lead: (seats: string) => string;
    /** "instead of EGP 6,000". Takes the old price, already formatted. */
    instead: (oldPrice: string) => string;
    how: string;
    join: string;
    instapay: string;
    includes: string[];
  };

  faq: {
    heading: string;
    contact: string;
    items: Question[];
  };

  /** The <title> and description this page gets, per language. */
  meta: { title: string; description: string };
};
