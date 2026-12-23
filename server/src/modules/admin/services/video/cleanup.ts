/**
 * Uploads nobody came back for.
 */

import { prisma } from "../../../../config/prisma.js";
import { videoStorage } from "../../../../lib/video/video-storage.js";
import { dropJobsFor } from "../../../video/queue.js";

/* -- housekeeping ---------------------------------------------------------- */

/**
 * Clears uploads nobody came back for.
 *
 * Seven days, and deliberately not storage's one-day `tmp` sweep: an owner
 * who starts a 9 GB upload on a Friday and finishes it on a Monday is doing
 * nothing wrong, and a sweep that deleted their partial file overnight would
 * be indistinguishable from a bug.
 */
export async function sweepExpiredUploads(): Promise<number> {
  const expired = await prisma.videoUpload.findMany({
    where: { expiresAt: { lt: new Date() } },
    select: { id: true, assetId: true, asset: { select: { storageKey: true } } },
  });
  if (expired.length === 0) return 0;

  const keys = expired.map((upload) => upload.asset.storageKey);

  await prisma.videoUpload.deleteMany({ where: { id: { in: expired.map((u) => u.id) } } });
  await dropJobsFor(expired.map((u) => u.assetId));
  await prisma.asset.deleteMany({ where: { id: { in: expired.map((u) => u.assetId) } } });

  for (const key of keys) {
    await videoStorage.removePartial(key).catch(() => undefined);
  }

  console.log(`Video: removed ${String(expired.length)} upload(s) nobody came back for.`);
  return expired.length;
}
