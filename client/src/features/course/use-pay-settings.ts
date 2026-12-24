import { useEffect, useState } from "react";
import { getSite, type SavedSettings } from "../home/site.api";

/** Which ways to pay are on offer, and where InstaPay goes. */
export type PaySettings = {
  card: boolean;
  instapay: boolean;
  /** wa.me link to the owner, or null until a number is set. */
  whatsappHref: string | null;
  /**
   * Where to write, or null until an address is set.
   *
   * Not a way to pay; a way to reach him when there is no way to pay. The
   * payment section offers both when it has nothing to sell through, so
   * somebody who wants the course is not left looking at a dead end.
   */
  emailHref: string | null;
  /** True once the server has answered. Nothing is drawn before it has. */
  known: boolean;
  /** What a transfer is sent to in the InstaPay app, or null until it is set. */
  instapayHandle: string | null;
};

/**
 * What the server says a visitor may pay with.
 *
 * Three things decide it, and none of them is in the browser:
 *
 * - **Card** is on when the owner has asked for it *and* a provider is set up
 *   on the server. The server works that pair out and sends one answer,
 *   `cardPaymentAvailable`; this hook never reads the owner's switch. There
 *   is no provider today, so there is no card button today.
 * - **InstaPay** is on when the owner has asked for it *and* there is a
 *   WhatsApp number to send the message to. Without a number the button
 *   would open nothing, so it is not offered.
 * - **Neither** means the page says the course is closed rather than drawing
 *   a form that cannot finish.
 *
 * `known` is false until the answer arrives, and the section draws no
 * payment form at all until it is true. A way to pay that appears and then
 * vanishes is worse than one that appears a moment late: somebody may
 * already have chosen it.
 */
export function usePaySettings(): PaySettings {
  const [settings, setSettings] = useState<SavedSettings | null>(null);
  const [known, setKnown] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const answer = await getSite(controller.signal);
        // No settings in the answer is no way to pay — see use-site-settings.
        setSettings(answer.settings ?? null);
        setKnown(true);
      } catch {
        /*
         * Nothing on offer, and no way of reaching him either.
         *
         * The safe direction. The alternative — assume both are on — draws a
         * button that takes somebody to a WhatsApp number we do not have.
         */
        setKnown(true);
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  const digits = (settings?.whatsappNumber ?? "").replace(/\D/gu, "");
  const whatsappHref = digits === "" ? null : `https://wa.me/${digits}`;

  /* An address with an @ in it and nothing that would end the header: a
     newline in a `mailto:` is how a header is injected into a draft. */
  const email = (settings?.supportEmail ?? "").trim();
  const emailHref =
    /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u.test(email) ? `mailto:${email}` : null;

  return {
    card: settings?.cardPaymentAvailable === true,
    instapay: settings?.isInstapayOn === true && whatsappHref !== null,
    whatsappHref,
    emailHref,
    instapayHandle: (settings?.instapayHandle ?? "").trim() || null,
    known,
  };
}
