/**
 * The home page's words and pictures, as the owner has saved them.
 *
 * The shape the server answers with, mirrored. Everything written is a pair,
 * because everything on this site exists in two languages and a shape that
 * let one travel without the other would make "both complete" something the
 * client had to reconstruct.
 */
import { apiRequest } from "../../lib/api";

export type Pair = { en: string; ar: string };

/**
 * Where a row's file comes from: `builtIn` names one the site ships with,
 * `assetId` an upload of the owner's. A visitor's page needs neither; the
 * dashboard's editor does.
 */
type FileOf = { builtIn?: string | null; assetId?: string | null };

export type SavedFilm = FileOf & {
  id: string;
  caption: Pair;
  isVisible: boolean;
  isInScene: boolean;
  src: string | null;
  posterSrc: string | null;
};

export type SavedLogo = FileOf & { id: string; name: Pair; isVisible: boolean; src: string | null };

export type SavedQuestion = {
  id: string;
  question: Pair;
  answer: Pair;
  isVisible: boolean;
};

/** One of the two "who it is for" panels. */
export type SavedAudience = { heading: Pair; body: Pair };

/** One of the two figures beside the mentor. Only the label is translated. */
export type SavedNumber = { value: number | null; suffix: string; label: Pair };

export type SavedHome = {
  heroKicker: Pair;
  heroTitle: Pair;
  heroSubtitle: Pair;
  heroCtaLabel: Pair;
  mentorName: Pair;
  mentorRole: Pair;
  mentorBio: Pair;
  footerDescription: Pair;
  /** The line above the strip of films. */
  galleryLead: Pair;
  /** Exactly two panels, as the design has. */
  audiences: [SavedAudience, SavedAudience];
  /** Exactly two figures, as the design has. */
  numbers: [SavedNumber, SavedNumber];
  trailerSrc: string | null;
  /** The trailer's upload, even while there is no address to play it from. */
  trailerAssetId?: string | null;
  trailerPosterSrc: string | null;
  /** The still the owner chose himself, if he did. */
  trailerPosterAssetId?: string | null;
  /**
   * The film's width over its height, measured by the server when it prepared
   * it. Null before there is a prepared film, when the page falls back to
   * 16:9 — the shape every trailer so far has had.
   */
  trailerRatio?: number | null;
  mentorPhotoSrc: string | null;
  films: SavedFilm[];
  logos: SavedLogo[];
  questions: SavedQuestion[];
};

export type SavedSettings = {
  whatsappNumber: string | null;
  supportEmail: string | null;
  instapayHandle: string | null;
  replyTime: "FEW_HOURS" | "WITHIN_24_HOURS" | null;
  isRegistrationOpen: boolean;
  /** The owner's switch: whether they would like to take cards. */
  isCardPaymentOn: boolean;
  /**
   * Whether a card button may actually be drawn — the switch above **and** a
   * provider set up on the server. The join page reads this one and never
   * the switch: a card button that no server can charge is worse than no
   * card button, because somebody fills in the form before finding out.
   */
  cardPaymentAvailable: boolean;
  isInstapayOn: boolean;
  /** Where the business is, per language. Empty means nothing is drawn. */
  address: Pair;
  socials: { platform: string; url: string; isVisible: boolean }[];
};

export type SavedSite = {
  home: SavedHome;
  settings: SavedSettings;
  savedAt: string | null;
};

export function getSite(signal?: AbortSignal): Promise<SavedSite> {
  return apiRequest<SavedSite>("/site", signal ? { signal } : {});
}
