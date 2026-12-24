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
import {
  filmProgress,
  serveMediaToOwner,
  servePosterToOwner,
} from "../../site/services/public-media.js";
import type { MediaSlotParams } from "../../site/schemas/site-media.schema.js";
import {
  describeMedia,
  takeFilm,
  takePicture,
} from "../../site/services/site-media-upload.js";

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


/**
 * One file for the home page.
 *
 * The body is the file and nothing else. No parser runs on this route —
 * `express.json()` claims only `application/json` — so the bytes arrive
 * unread and go straight to disk rather than through memory.
 *
 * The name travels in `X-File-Name`, percent-encoded, because a header is
 * bytes and the owner's files are very often named in Arabic.
 */
export const uploadMedia: RequestHandler = async (req, res) => {
  const { slot } = req.params as unknown as MediaSlotParams;
  const actor = getAdmin(req);

  const file = describeMedia(slot, {
    name: req.get("x-file-name"),
    contentLength: lengthOf(req.get("content-length")),
  });

  const media = file.isFilm
    ? await takeFilm(req, file, slot, actor.userId)
    : await takePicture(req, file, actor.userId);

  await writeAuditLog({
    action: "site.media_uploaded",
    targetType: "home",
    actorId: actor.userId,
    targetId: "home",
    origin: requestOrigin(req),
    // Which slot and which asset. Never the file's own name: the owner's
    // filenames are his, and an audit row outlives the reason for reading it.
    meta: { slot, assetId: media.assetId, isFilm: file.isFilm },
  });

  res.status(201).json(media);
};

/**
 * One of the home page's files, for the editor's preview.
 *
 * The public route answers only for a file the saved page points at; the
 * editor needs to show one that was uploaded a second ago and has no row
 * yet. Same narrow rule either way — it must be one of the home page's own
 * files — and this one is behind `requireAdmin` as well.
 */
export const previewMedia: RequestHandler = async (req, res) => {
  const { assetId } = req.params as { assetId: string };
  await serveMediaToOwner(assetId, res, req.headers.range);
};

/** A film's still, on the same terms. */
export const previewPoster: RequestHandler = async (req, res) => {
  await servePosterToOwner((req.params as { assetId: string }).assetId, res);
};

/** How far along a film the owner has just sent is. */
export const mediaProgress: RequestHandler = async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(await filmProgress((req.params as { assetId: string }).assetId));
};

/** `Content-Length`, when it is a number. */
function lengthOf(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}
