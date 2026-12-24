/**
 * The owner editing the home page and the settings.
 *
 * Both are audited. A home page is what the business says about itself and
 * the settings are where its money and its messages go; "who changed this,
 * and when" has to outlive anybody's memory of the afternoon.
 */

import type { RequestHandler } from "express";
import { requestOrigin, writeAuditLog } from "../../../lib/audit.js";
import { getAdmin } from "../../../types/request-admin.js";
import type { SaveSettingsInput, SaveSiteInput } from "../../site/schemas/site.input.js";
import { readSite, saveSettings, saveSite } from "../../site/services/site.service.js";

/** The page as it stands, for the editor to open. */
export const readForEditing: RequestHandler = async (_req, res) => {
  res.json(await readSite());
};

export const writeHome: RequestHandler = async (req, res) => {
  const body = req.body as SaveSiteInput;
  const actor = getAdmin(req);

  const view = await saveSite(body, actor.userId);

  await writeAuditLog({
    action: "site.home_saved",
    targetType: "home",
    actorId: actor.userId,
    targetId: "home",
    origin: requestOrigin(req),
    // What changed, not what it now says: the copy belongs on the page, and
    // an audit row carrying a marketing paragraph is a row nobody reads.
    meta: {
      films: body.home.films.length,
      logos: body.home.logos.length,
      questions: body.home.questions.length,
      filmsInScene: body.home.films.filter((film) => film.isInScene).length,
    },
  });

  res.json(view);
};

export const writeSettings: RequestHandler = async (req, res) => {
  const body = req.body as SaveSettingsInput;
  const actor = getAdmin(req);

  const settings = await saveSettings(body);

  await writeAuditLog({
    action: "site.settings_saved",
    targetType: "site",
    actorId: actor.userId,
    targetId: "site",
    origin: requestOrigin(req),
    /*
     * What was set, never the values.
     *
     * A support address and a WhatsApp number are the owner's own contact
     * details. Knowing that the number changed on Tuesday is the useful
     * fact; writing the number itself into a log that outlives the setting
     * is how contact details end up somewhere nobody meant them to be.
     */
    meta: {
      whatsapp: body.whatsappNumber !== null,
      supportEmail: body.supportEmail !== null,
      instapay: body.instapayHandle !== null,
      replyTime: body.replyTime,
      isRegistrationOpen: body.isRegistrationOpen,
      isCardPaymentOn: body.isCardPaymentOn,
      isInstapayOn: body.isInstapayOn,
      socials: body.socials.length,
    },
  });

  res.json(settings);
};
