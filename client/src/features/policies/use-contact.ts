import { useEffect, useState } from "react";
import { getSite } from "../home/site.api";

/**
 * The owner's contact details, for the block at the foot of a policy.
 *
 * The same two settings the dashboard writes and the home page already
 * reads — there is no third source and nothing is invented here. A fourth
 * request for `/api/site` costs nothing: the server sends `max-age=60` and
 * the browser answers it from its own cache.
 *
 * Null until the answer arrives, and null forever if it does not: a row is
 * drawn only once it has something real in it, so a policy page that cannot
 * reach the server shows its words and simply no contact block, rather than
 * an empty table or a row saying "loading".
 */
export type ContactDetails = {
  whatsappNumber: string | null;
  supportEmail: string | null;
};

const NOTHING: ContactDetails = { whatsappNumber: null, supportEmail: null };

export function useContactDetails(): ContactDetails {
  const [details, setDetails] = useState<ContactDetails>(NOTHING);

  useEffect(() => {
    const controller = new AbortController();

    getSite(controller.signal).then(
      (site) => {
        setDetails({
          whatsappNumber: blankToNull(site.settings.whatsappNumber),
          supportEmail: blankToNull(site.settings.supportEmail),
        });
      },
      () => {
        // Nothing to show, which is what the block is already set up for.
      },
    );

    return () => {
      controller.abort();
    };
  }, []);

  return details;
}

/**
 * A setting the owner has cleared comes back as "" rather than null, and an
 * empty string would draw a row with a label and a blank beside it.
 */
function blankToNull(value: string | null): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}
