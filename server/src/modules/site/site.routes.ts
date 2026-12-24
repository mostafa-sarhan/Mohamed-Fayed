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

/**
 * The still that belongs to a film, which is a different file.
 *
 * Its own route rather than a query string, so the two cannot be confused
 * by a cache or a proxy, and so the still gets its own immutable URL.
 */
siteRoutes.get("/media/:assetId/poster", site.publicPoster);
