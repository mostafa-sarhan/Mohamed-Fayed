/**
 * The public face of the site's own content.
 *
 * Two routes, both open to anybody: the page's words, and the page's
 * pictures. The owner's side — saving either — is under /api/admin.
 */

import { Router } from "express";
import * as site from "./controllers/site.controller.js";

export const siteRoutes = Router();

siteRoutes.get("/", site.publicSite);
siteRoutes.get("/media/:assetId", site.publicMedia);
