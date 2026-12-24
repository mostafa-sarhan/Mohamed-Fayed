/** The owner's home page and settings. Behind `requireAdmin`. */

import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import { saveSettingsSchema, saveSiteSchema } from "../../site/schemas/site.schema.js";
import * as site from "../controllers/site.controller.js";

export const adminSiteRoutes = Router();

adminSiteRoutes.get("/", site.readForEditing);
adminSiteRoutes.put("/home", validate({ body: saveSiteSchema }), site.writeHome);
adminSiteRoutes.put("/settings", validate({ body: saveSettingsSchema }), site.writeSettings);
