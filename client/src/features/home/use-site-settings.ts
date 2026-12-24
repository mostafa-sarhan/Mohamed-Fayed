import { useEffect, useState } from "react";
import { getSite, type SavedSettings } from "./site.api";
import { SOCIALS } from "../../config/site";

/** The four the footer draws, in the order it draws them. */
type SocialName = (typeof SOCIALS)[number]["name"];

const FROM_SERVER: Record<string, SocialName> = {
  INSTAGRAM: "instagram",
  TIKTOK: "tiktok",
  YOUTUBE: "youtube",
  WHATSAPP: "whatsapp",
};

/**
 * Where the site's social links come from.
 *
 * From the owner's settings once they have set any, and from `config/site.ts`
 * until then. The fallback is what keeps the footer honest in both
 * directions: before anything is saved it draws the built-in list, which is
 * empty, so it draws nothing — rather than four grey circles that go
 * nowhere.
 *
 * It is a second request for `/api/site` on the home page, which already
 * fetches it. The server sends `max-age=60`, so the browser answers the
 * second one from its own cache, and one shared provider for a request this
 * cheap would be more machinery than the problem deserves.
 */
export function useSocialLinks(): { name: SocialName; href: string }[] {
  const [settings, setSettings] = useState<SavedSettings | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        setSettings((await getSite(controller.signal)).settings);
      } catch {
        // The built-in list stands, and it is empty, so nothing is drawn.
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  if (settings === null || settings.socials.length === 0) {
    return SOCIALS.filter(
      (social): social is { name: SocialName; href: string } => social.href !== null,
    );
  }

  const saved = new Map<SocialName, string>();
  for (const row of settings.socials) {
    const name = FROM_SERVER[row.platform];
    // A platform the footer has no icon for is left out rather than drawn
    // as a gap: the dashboard offers more of them than this row shows.
    if (name === undefined || !row.isVisible) continue;

    /*
     * And only a real address.
     *
     * The footer's promise is that an icon appears only once its link
     * exists; a row holding a placeholder — the seed writes "#" — would
     * break that promise with four circles that go nowhere and look like
     * the real thing until somebody presses one. Checked here rather than
     * trusted from the database, because this is the code that makes the
     * promise.
     */
    if (!row.url.toLowerCase().startsWith("https://")) continue;
    saved.set(name, row.url);
  }

  // The footer's own order, not the order they came back in: the row has a
  // shape the design chose, and it should not shuffle when one is added.
  return SOCIALS.flatMap((social) => {
    const href = saved.get(social.name);
    return href === undefined ? [] : [{ name: social.name, href }];
  });
}

/**
 * A link that opens WhatsApp to the owner, or null until there is a number.
 * wa.me takes the international form without its plus.
 */
export function useWhatsAppHref(): string | null {
  const [number, setNumber] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getSite(controller.signal).then(
      (site) => setNumber(site.settings.whatsappNumber ?? null),
      () => {
        // No number is the safe answer: the buttons that need one stay away.
      },
    );
    return () => controller.abort();
  }, []);

  const digits = (number ?? "").replace(/\D/gu, "");
  return digits === "" ? null : `https://wa.me/${digits}`;
}
