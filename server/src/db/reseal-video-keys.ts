/**
 * `npm run video:reseal` — moves old video keys onto VIDEO_ENC_KEY.
 *
 * Every lesson video's own AES key is sealed before it is stored. Until
 * recently it was sealed with TOTP_ENC_KEY — the key meant for the owner's
 * authenticator app — because the sealing helper had only ever had one key
 * in it, and VIDEO_ENC_KEY, which exists for exactly this, was required at
 * startup and then never used. New videos are sealed correctly; the rows
 * written before that are what this moves across.
 *
 * Nothing is re-encrypted on disk. The segments keep the same AES key they
 * always had, so no video is re-encoded and nothing is re-uploaded — only
 * the envelope around that key in the database changes, from `v1` to `vk1`.
 *
 *   npm run video:reseal -- --dry-run    count them and change nothing
 *   npm run video:reseal                 do it
 *
 * **Safe to run twice.** A row already marked `vk1` is skipped by the query
 * itself, so a second run finds nothing to do and says so. Each row is read,
 * resealed and written in its own transaction, and a row that cannot be
 * opened is counted and left exactly as it was rather than being written
 * with a key that could not be read — so an interrupted run leaves a
 * database that is half moved and entirely playable, and running it again
 * finishes the job.
 *
 * Both keys have to be the ones the rows were written with. This neither
 * changes a key nor invents one: with the wrong TOTP_ENC_KEY every row
 * simply fails to open, is reported, and is left alone.
 */
import { prisma } from "../config/prisma.js";
import { LEGACY_SEAL_VERSION, openVideoKey, sealVideoKey } from "../lib/video-key.js";

const DRY_RUN_FLAG = "--dry-run";

function line(text = ""): void {
  console.log(text);
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes(DRY_RUN_FLAG);

  /*
   * The old rows, and only the old rows.
   *
   * `startsWith` on the marker rather than "not vk1", so a format added
   * later is left alone by a script written before it existed.
   */
  const old = await prisma.asset.findMany({
    where: { videoKeySealed: { startsWith: `${LEGACY_SEAL_VERSION}.` } },
    select: { id: true, storageKey: true, videoKeySealed: true },
    orderBy: { createdAt: "asc" },
  });

  if (old.length === 0) {
    line("Nothing to do: every sealed video key is already on VIDEO_ENC_KEY.");
    return;
  }

  line(`${String(old.length)} video key${old.length === 1 ? "" : "s"} still sealed with TOTP_ENC_KEY.`);

  if (dryRun) {
    line();
    line("Dry run: nothing was changed. Run it again without --dry-run to move them.");
    return;
  }

  let moved = 0;
  let failed = 0;

  for (const asset of old) {
    const sealed = asset.videoKeySealed;
    if (sealed === null) continue;

    let resealed: string;
    try {
      resealed = sealVideoKey(openVideoKey(sealed));
    } catch {
      /* The row is left as it is. Either TOTP_ENC_KEY is not the key this
         row was written with, or the row has been edited — and overwriting
         it with anything at all would make a recoverable problem final. The
         storage key says which video to go and look at; the sealed value
         itself is never printed. */
      failed += 1;
      line(`  could not open: ${asset.storageKey}`);
      continue;
    }

    /*
     * One row at a time, and only if it is still the row that was read.
     *
     * `videoKeySealed` is in the `where`, so a video re-uploaded while this
     * was running — which writes a `vk1` key of its own — is not overwritten
     * with the resealed old one.
     */
    const { count } = await prisma.asset.updateMany({
      where: { id: asset.id, videoKeySealed: sealed },
      data: { videoKeySealed: resealed },
    });

    if (count === 1) moved += 1;
  }

  line();
  line(`Moved ${String(moved)} of ${String(old.length)} onto VIDEO_ENC_KEY.`);
  if (failed > 0) {
    line(`${String(failed)} could not be opened and were left alone. Nothing was lost by this run,`);
    line("but those videos cannot be played until the right TOTP_ENC_KEY is in .env.");
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (error) {
  console.error("video:reseal failed:", error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
