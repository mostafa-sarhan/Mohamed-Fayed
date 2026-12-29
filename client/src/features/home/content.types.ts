/**
 * The shape of everything the home page says, in one language.
 *
 * It has two halves. `HomeWords` is the software's: section headings, the
 * facts, the price copy, what a button says. The rest is the owner's, saved
 * from the dashboard, and exists nowhere in this code. `drawHome` puts the
 * two together into `HomeContent`, which is what the sections take.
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
     * The still of the owner's own film. Null until there is one: the box
     * stands dark rather than showing a picture that is not his.
     */
    poster: string | null;
    /**
     * Null until there is a film. Once there is one it plays by itself,
     * silently, and a press starts it over with its sound.
     */
    src: string | null;
    /**
     * The film's own shape, width over height, so the frame can be cut to it.
     *
     * Null until the server has measured a film, and then the frame is 16:9.
     * It is here rather than measured from the film itself because a frame
     * that changed shape when the first frame arrived would move the whole
     * page under the reader.
     */
    ratio: number | null;
    play: string;
    /** On the film while it plays by itself, silently. */
    sound: string;
    /** What the still shows, for anyone who cannot see it. */
    alt: string;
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

export type HomeWords = {
  hero: Pick<HomeContent["hero"], "instapay">;
  trailer: Pick<HomeContent["trailer"], "play" | "sound" | "alt">;
  scene: Pick<HomeContent["scene"], "headingLines">;
  gallery: Omit<HomeContent["gallery"], "lead"> & {
    /** "Video 3": a film's place in the gallery, for a screen reader. */
    film: (place: string) => string;
  };
  audiences: Pick<HomeContent["audiences"], "heading">;
  mentor: Pick<HomeContent["mentor"], "photoAlt" | "logosLabel">;
  faq: Pick<HomeContent["faq"], "heading" | "contact">;
} & Pick<HomeContent, "facts" | "curriculum" | "price" | "meta">;
