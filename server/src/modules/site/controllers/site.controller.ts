/**
 * The public site route, and the one that serves its pictures.
 */

import type { RequestHandler } from "express";
import { servePublicAsset, servePublicPoster } from "../services/public-media.js";
import { etagFor, readSite } from "../services/site.service.js";

/**
 * Everything the home page needs, in both languages, in one answer.
 *
 * Public and cacheable. The ETag is the whole point: this is read on every
 * first visit to the site, and the body is a few kilobytes of copy that
 * changes perhaps once a month, so a 304 is the usual answer and the usual
 * answer should be cheap.
 */
export const publicSite: RequestHandler = async (req, res) => {
  const view = await readSite();
  const tag = etagFor(view);

  res.setHeader("ETag", tag);
  // Short, with revalidation: the owner saves and expects the site to follow
  // within a minute, not within a day.
  res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");

  if (req.headers["if-none-match"] === tag) {
    res.status(304).end();
    return;
  }

  res.json(view);
};

/** One of the home page's own pictures or films. Nothing else. */
export const publicMedia: RequestHandler = async (req, res) => {
  const { assetId } = req.params as { assetId: string };
  await servePublicAsset(assetId, res, req.headers.range);
};

/** The still that belongs to a film. Its own file, so its own address. */
export const publicPoster: RequestHandler = async (req, res) => {
  const { assetId } = req.params as { assetId: string };
  await servePublicPoster(assetId, res);
};
