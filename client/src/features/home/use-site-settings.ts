import { useI18n } from "../../i18n/useI18n";
import { useEffect, useState } from "react";
import { getSite, type Pair, type SavedHome, type SavedSettings } from "./site.api";

/**
 * The ways of reaching him, in the order the footer draws them.
 *
 * The order is here, in code, because the design chose it and adding an
 * account should not shuffle the row. Everything else about them — whether
 * one exists at all, and what it points at — comes from the dashboard
 * Settings and from nowhere else. There is no address in this file.
 */
export const CONTACT_ORDER = [
  "whatsapp",
  "email",
  "instagram",
  "tiktok",
  "youtube",
  "facebook",
] as const;

export type ContactName = (typeof CONTACT_ORDER)[number];

export type ContactLink = { name: ContactName; href: string };

/** The dashboard's platform names, for the four that are kept as links. */
const FROM_SERVER: Record<string, ContactName> = {
  INSTAGRAM: "instagram",
  TIKTOK: "tiktok",
  YOUTUBE: "youtube",
  FACEBOOK: "facebook",
};

/**
 * An address safe to put in a `mailto:`.
 *
 * Whitespace is the thing being kept out: a newline inside a `mailto:` ends
 * the header and starts another, which is how a draft gains a Bcc nobody
 * typed. The dashboard should never save one, and this is the code that
 * makes the promise, so this is where it is checked.
 */
function mailHref(address: string | null): string | null {
  const trimmed = (address ?? "").trim();
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u.test(trimmed) ? `mailto:${trimmed}` : null;
}

/** wa.me takes the international form with no plus and no spaces. */
function whatsAppHref(number: string | null): string | null {
  const digits = (number ?? "").replace(/\D/gu, "");
  return digits === "" ? null : `https://wa.me/${digits}`;
}

/**
 * A setting the owner has cleared comes back as "" rather than null, and an
 * empty string would draw a label with a blank beside it.
 */
function blankToNull(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

/** What the owner has saved, read once and shared by everything below. */
function useSettings(): SavedSettings | null {
  const [settings, setSettings] = useState<SavedSettings | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const answer = await getSite(controller.signal);
        /*
         * An answer with no settings in it is nothing to show.
         *
         * The type says they are always there, and the server sends them —
         * but an answer that arrives without them used to be stored as
         * `undefined`, which is neither the null this reads as "not known
         * yet" nor an object the readers below can ask anything of, and
         * `useSocialLinks` threw on the next line. The footer is on every
         * page; it must come out empty rather than take the page with it.
         */
        setSettings(answer.settings ?? null);
      } catch {
        // Nothing is drawn, which is the honest answer to not knowing.
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  return settings;
}

/**
 * Where the site's contact details come from: the dashboard, and only the
 * dashboard.
 *
 * Each appears once it has a real address and not before. There used to be a
 * built-in list in `config/site.ts` to fall back on; it held four nulls, so
 * it drew nothing, and its only effect was to make it look as though an
 * address could come from somewhere other than the Settings page. It is
 * gone.
 *
 * WhatsApp and the email address are their own fields in Settings; the four
 * social accounts are rows. Facebook is one of them — it could already be
 * saved and was never drawn, which from the owner's side is a box that
 * quietly does nothing.
 *
 * It is a second request for `/api/site` on the home page, which already
 * fetches it. The second is answered with a 304 and no body, and one shared
 * provider for a request this cheap would be more machinery than the problem
 * deserves.
 */
export function useSocialLinks(): ContactLink[] {
  const settings = useSettings();
  if (settings === null) return [];

  const found = new Map<ContactName, string>();

  const whatsapp = whatsAppHref(settings.whatsappNumber);
  if (whatsapp !== null) found.set("whatsapp", whatsapp);

  const email = mailHref(settings.supportEmail);
  if (email !== null) found.set("email", email);

  for (const row of settings.socials) {
    const name = FROM_SERVER[row.platform];
    // A platform the footer has no icon for is left out rather than drawn as
    // a gap: the dashboard offers more of them than this row shows.
    if (name === undefined || !row.isVisible) continue;

    /*
     * And only a real address.
     *
     * The footer's promise is that an icon appears only once its link
     * exists; a row holding a placeholder — the seed writes "#" — would
     * break that promise with four circles that go nowhere and look like the
     * real thing until somebody presses one. Checked here rather than
     * trusted from the database, because this is the code that makes the
     * promise.
     */
    if (!row.url.toLowerCase().startsWith("https://")) continue;

    /*
     * And an address that names an account, not a platform.
     *
     * A bare https://youtube.com passes the test above and draws a YouTube
     * circle that leads to YouTube's own front page. The server now refuses
     * to save one, but four were saved before it did — YouTube, Facebook, X
     * and LinkedIn are all sitting in the live database as bare roots right
     * now, all marked visible — so the footer has to decline to draw them
     * as well. The owner's content is his; this only declines to present it
     * as a link to him, and the moment he puts a real address in, it draws.
     */
    if (!namesAnAccount(row.url)) continue;
    found.set(name, row.url);
  }

  return CONTACT_ORDER.flatMap((name) => {
    const href = found.get(name);
    return href === undefined ? [] : [{ name, href }];
  });
}

/**
 * The line under the name in the footer, as the owner wrote it.
 *
 * It is one of the fields the dashboard offers him, the server stores it and
 * sends it with the rest of the page — and the footer was printing a line out
 * of the dictionary instead, so what he typed there was saved, shown back to
 * him in the editor, and never seen by anybody on the site. Found by walking
 * every field the server sends and asking which of them the pages read.
 *
 * Null while the answer is on its way, which is the only case the footer's
 * own words still cover: the footer is on every page, and a blank line under
 * the name for the length of one request is worse than a line that is right
 * a moment later.
 *
 * An emptied line is a line he emptied, and comes back as "". The server has
 * already decided that: until he saves the page for the first time it sends
 * the built-in words, and after that it sends exactly what is in the row.
 */
export function useFooterDescription(): string | null {
  const [home, setHome] = useState<SavedHome | null>(null);
  const { lang } = useI18n();

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        setHome((await getSite(controller.signal)).home);
      } catch {
        // The footer keeps its own words, which is what it had anyway.
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  /*
   * A missing field is "not known", not a crash.
   *
   * The type says it is always there and the server does send it — but this
   * hook runs in the footer, which is on every page of the site, and an
   * answer from an API one version behind would otherwise throw while
   * reading `[lang]` of nothing and take the whole page with it. The same
   * shape of fault has been met once before on the dashboard. Falling back
   * to the footer's own line costs a line that is slightly out of date; the
   * alternative costs the page.
   */
  const line = home?.footerDescription as Partial<Pair> | undefined;
  if (line === undefined) return null;
  return (line[lang] ?? "").trim();
}

/**
 * A link that opens WhatsApp to the owner, or null until there is a number.
 *
 * The number comes from Settings. The lesson page used to read it from the
 * built-in list instead, which was permanently empty, so the one place a
 * student is told how to ask a question had no way of telling them however
 * carefully the owner filled the dashboard in.
 */
export function useWhatsAppHref(): string | null {
  return whatsAppHref(useSettings()?.whatsappNumber ?? null);
}

/**
 * The same two details, printed rather than drawn as an icon: the contact
 * block under every policy.
 *
 * It is here, beside the footer's row, because the rules for turning a
 * setting into a link belong in one place. The policy block used to build
 * both links itself — the digits of the number, and a `mailto:` from
 * whatever was saved — which quietly undid the one check `mailHref` exists
 * for: an address with a newline in it ends the header and starts another,
 * and that is how a draft gains a Bcc nobody typed.
 *
 * The text and the link are separate on purpose. What is printed is what the
 * owner wrote, so a number saved in a shape `wa.me` cannot take is still
 * shown and still readable — it simply has no button beside it.
 */
export type ContactDetails = {
  whatsappNumber: string | null;
  whatsappHref: string | null;
  supportEmail: string | null;
  emailHref: string | null;
  /**
   * Where the business is, in the language being read, or null.
   *
   * Null covers two cases that the page treats alike and should: the owner
   * has given no address at all, and he has given one in the other language
   * only. An Arabic page is not improved by an English address appearing in
   * the middle of it, and the row simply does not show.
   */
  address: string | null;
};

export function useContactDetails(): ContactDetails {
  const settings = useSettings();
  const { lang } = useI18n();
  const number = blankToNull(settings?.whatsappNumber);
  const email = blankToNull(settings?.supportEmail);

  return {
    whatsappNumber: number,
    whatsappHref: whatsAppHref(number),
    supportEmail: email,
    emailHref: mailHref(email),
    address: blankToNull(settings?.address?.[lang]),
  };
}

/**
 * Whether a social address points at somebody's account rather than at the
 * platform's front door.
 *
 * The same rule the server applies when saving one, kept in step by hand
 * because the two sides share no code. One non-empty path segment is all it
 * asks for, which is the least every platform needs: /mohamedfayed.one,
 * /@handle, /in/name, /c/channel. An address this cannot parse is left to
 * the https:// check above to turn away.
 */
function namesAnAccount(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return true;
  }
  return parsed.pathname.split("/").some((part) => part.trim() !== "");
}
