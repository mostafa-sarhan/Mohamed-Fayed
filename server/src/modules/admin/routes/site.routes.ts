/** The owner's home page and settings. Behind `requireAdmin`. */

import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import { saveSettingsSchema, saveSiteSchema } from "../../site/schemas/site.schema.js";
import { mediaSlotParams } from "../../site/schemas/site-media.schema.js";
import * as site from "../controllers/site.controller.js";

export const adminSiteRoutes = Router();

adminSiteRoutes.get("/", site.readForEditing);
adminSiteRoutes.put("/home", validate({ body: saveSiteSchema }), site.writeHome);
adminSiteRoutes.put("/settings", validate({ body: saveSettingsSchema }), site.writeSettings);

/*
 * A file for the home page, as a raw body.
 *
 * The slot is in the path so it is known before a byte is read: an upload
 * that was never going to be allowed — a PDF for the logo, a 3 GB film —
 * costs one round trip rather than the whole transfer.
 */
adminSiteRoutes.post("/media/:slot", validate({ params: mediaSlotParams }), site.uploadMedia);

/*
 * The same file back, for the editor's preview, before the page is saved.
 *
 * Below the POST, and a different shape, so the two cannot collide: that
 * one takes a slot ("logo"), this one takes an asset id.
 */
adminSiteRoutes.get("/media/:assetId", site.previewMedia);
adminSiteRoutes.get("/media/:assetId/poster", site.previewPoster);
adminSiteRoutes.get("/media/:assetId/progress", site.mediaProgress);
