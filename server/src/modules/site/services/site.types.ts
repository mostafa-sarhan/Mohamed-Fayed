/**
 * The shape of the home page and the settings, in both languages.
 *
 * One type for what the public route answers, what the editor edits, and what
 * the save accepts. The three being the same thing is what makes the live
 * preview honest: the frame is shown exactly what will be saved, not a
 * separate rendering of a separate shape.
 */

/** Everything written in two languages travels as a pair. */
export type Pair = { en: string; ar: string };

/** A pair that may be empty on both sides, for a line that is optional. */
export type OptionalPair = { en: string; ar: string };

/**
 * Where a row's file comes from, which is one of two places.
 *
 * `builtIn` names a file the site ships with ("work-3"); `assetId` is an
 * upload of the owner's. While nothing has been saved, a starting row's `id`
 * is its own `builtIn` key, which is how the editor knows it has no row yet.
 */
type FileOf = { builtIn: string | null; assetId: string | null };

export type SiteFilm = FileOf & {
  id: string;
  caption: Pair;
  isVisible: boolean;
  /** One of the three that light up in the dark scene. */
  isInScene: boolean;
  /** Where to fetch it from, or null while the upload is still processing. */
  src: string | null;
  posterSrc: string | null;
};

export type SiteLogo = FileOf & {
  id: string;
  name: Pair;
  isVisible: boolean;
  src: string | null;
};

export type SiteQuestion = {
  id: string;
  question: Pair;
  answer: Pair;
  isVisible: boolean;
};

/**
 * One of the two "who it is for" panels.
 *
 * A pair of pairs: a heading and a body, each in both languages.
 */
export type SiteAudience = { heading: OptionalPair; body: OptionalPair };

/**
 * One of the two figures beside the mentor.
 *
 * The value is a number so the page can count up to it, the suffix is its
 * own string because "+" is not part of the figure, and only the label is
 * translated — 150 is 150 in both languages.
 */
export type SiteNumber = { value: number | null; suffix: string; label: OptionalPair };

export type SiteHome = {
  heroKicker: Pair;
  heroTitle: Pair;
  heroSubtitle: OptionalPair;
  heroCtaLabel: Pair;
  mentorName: Pair;
  mentorRole: OptionalPair;
  mentorBio: OptionalPair;
  footerDescription: Pair;
  /** The line above the strip of films. */
  galleryLead: OptionalPair;
  /** Exactly two panels, as the design has. */
  audiences: [SiteAudience, SiteAudience];
  /** Exactly two figures, as the design has. */
  numbers: [SiteNumber, SiteNumber];
  /** The trailer, and the still shown before it plays. */
  trailerSrc: string | null;
  /**
   * The trailer's file even while it is still being prepared, when there is
   * no address to play it from yet. Without it the editor could not tell "no
   * trailer" from "not ready", and the next save would take it away.
   */
  trailerAssetId: string | null;
  trailerPosterSrc: string | null;
  /** The still the owner chose himself, as against one taken from the film. */
  trailerPosterAssetId: string | null;
  /**
   * The film's own shape: its width divided by its height.
   *
   * Sent because the page cannot measure a film before it has loaded one, and
   * a frame of the wrong shape is either black bars or a cropped picture —
   * both of which the page had, in different window sizes, until this was
   * added. Null when there is no film yet, or one that has not been prepared:
   * the worker is what measures it. The page then draws its frame 16:9, which
   * is what every trailer the site has ever been given has been.
   */
  trailerRatio: number | null;
  mentorPhotoSrc: string | null;
  films: SiteFilm[];
  logos: SiteLogo[];
  questions: SiteQuestion[];
};

export type ReplyTimeChoice = "FEW_HOURS" | "WITHIN_24_HOURS" | null;

export type SiteSettingsView = {
  whatsappNumber: string | null;
  supportEmail: string | null;
  instapayHandle: string | null;
  replyTime: ReplyTimeChoice;
  isRegistrationOpen: boolean;
  /** The owner's switch: whether they would like to take cards. */
  isCardPaymentOn: boolean;
  /**
   * Whether a card button may actually be drawn, which is a different
   * question and not the owner's to answer.
   *
   * The switch above is a wish; this is the fact. A card button is offered
   * only when the owner has asked for one **and** a provider is set up on the
   * server — see `lib/payments/card-provider.ts`, which is the single place
   * the payment stage connects. Read-only: the editor writes
   * `isCardPaymentOn` and is shown this so it can say why nothing is live
   * yet.
   */
  cardPaymentAvailable: boolean;
  isInstapayOn: boolean;
  /**
   * Where the business is, in each language. Empty means the row is simply
   * not drawn — in the contact block and in the footer alike.
   */
  address: OptionalPair;
  socials: { platform: string; url: string; isVisible: boolean }[];
};

export type SiteView = {
  home: SiteHome;
  settings: SiteSettingsView;
  /**
   * When the home page was last saved, as an ISO instant.
   *
   * The editor sends it back with a save, and a save whose stamp is not the
   * current one is refused. Two people editing the same page is rare and the
   * cost of getting it wrong — one of them silently losing an afternoon — is
   * not.
   */
  savedAt: string | null;
};
