/**
 * Files the owner uploads for the home page, and the one rule about them.
 *
 * **The rule: a home page row may point only at an asset that was uploaded
 * for the home page.** Nothing else, and in particular never a lesson's
 * video.
 *
 * That matters because `public-media.ts` serves, to anybody at all, any
 * asset a home page row points at. It is right to do so — the home page is
 * public and its pictures have to be. But it makes the home page's rows the
 * boundary of the paywall: a row pointing at a lesson video would publish
 * that video to the open internet, and the owner would do it by picking the
 * wrong file from a list, not by meaning any harm.
 *
 * The marker is the storage key's prefix. It is minted by the server when
 * the bytes are written (`storage.write({ prefix })`) and never travels
 * through a request, so a browser cannot claim it. A positive test — "is
 * this one of ours?" — rather than "is this not a lesson video?", for the
 * reason `public-media.ts` gives at length: a deny-list has to be right
 * about every kind of private file that will ever exist, and this has to be
 * right about one prefix.
 */

import { AssetStatus, VideoJobKind } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { AppError } from "../../../utils/app-error.js";

/** Where the home page's own files live, and nothing else. */
export const SITE_MEDIA_PREFIX = "site-media";

/** What the home page can be given, and what each is allowed to be. */
export const MEDIA_SLOTS = ["film", "trailer", "poster", "photo", "logo"] as const;
export type MediaSlot = (typeof MEDIA_SLOTS)[number];

/** True only for a key this server minted for the home page. */
export function isSiteMediaKey(storageKey: string): boolean {
  return storageKey.startsWith(`${SITE_MEDIA_PREFIX}/`);
}

/**
 * Every asset id in a save that this server did not upload for the home page.
 *
 * One query for the lot rather than one per id: a save carries up to sixty
 * films and sixty logos, and the check must not cost sixty round trips.
 * An id that matches no row at all comes back as refused too — it is a
 * reference to nothing, which is as wrong as a reference to the wrong thing.
 */
export async function assetsNotOurs(
  ids: string[],
  tx: Prisma.TransactionClient = prisma,
): Promise<string[]> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return [];

  const found = await tx.asset.findMany({
    where: { id: { in: wanted } },
    select: { id: true, storageKey: true, videoJob: { select: { kind: true } } },
  });

  /*
   * A film the owner has just sent is still an original waiting to be
   * prepared, so it has no `site-media` key yet. What it has is a job of one
   * of the two home kinds, which only the home page's own upload route
   * writes and a lesson's film can never have. Without this, saving the page
   * would be refused until every film on it had finished.
   */
  const ours = new Set(
    found
      .filter(
        (row) =>
          isSiteMediaKey(row.storageKey) ||
          row.videoJob?.kind === VideoJobKind.HOME_FILM ||
          row.videoJob?.kind === VideoJobKind.HOME_TRAILER,
      )
      .map((row) => row.id),
  );
  return wanted.filter((id) => !ours.has(id));
}

/**
 * Refuse the save if any asset in it is not the home page's to use.
 *
 * 422 rather than 403: from the editor's point of view this is a body that
 * does not make sense, and the owner — the only person who can reach this
 * route — is not being told off for an attack. The ids are named so a bug
 * in the editor can be found; they are opaque cuids and say nothing about
 * what the file is.
 */
export async function refuseForeignAssets(
  ids: (string | null)[],
  tx: Prisma.TransactionClient = prisma,
): Promise<void> {
  const present = ids.filter((id): id is string => id !== null);
  const foreign = await assetsNotOurs(present, tx);

  if (foreign.length > 0) {
    throw new AppError(
      422,
      "NOT_A_HOME_PAGE_FILE",
      "One of those files was not uploaded for the home page. Upload it here first.",
      { assetIds: foreign },
    );
  }
}

/** A film the owner uploaded, once it is encoded and has a still. */
export function filmIsReady(asset: { status: AssetStatus; posterKey: string | null }): boolean {
  return asset.status === AssetStatus.READY && asset.posterKey !== null;
}
