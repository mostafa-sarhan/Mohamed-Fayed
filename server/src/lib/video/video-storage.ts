/**
 * The storage interface, extended for video.
 *
 * A lesson file is one stream in and one stream out, which is all `Storage`
 * needed. A video is four things that `Storage` has no word for:
 *
 * - bytes that arrive **in pieces, over days**, each landing at an offset
 *   the server chose;
 * - a **directory** of output — a playlist, a few hundred segments, a
 *   poster — that is one unit and must appear all at once or not at all;
 * - a **local path**, because ffmpeg is a separate process that reads and
 *   writes files and cannot be handed a Node stream;
 * - a **prefix** to delete, rather than a key.
 *
 * Everything above this file still deals in keys and prefixes, never paths.
 * The one exception is the worker, which is handed a working directory and
 * told to fill it — and that exception is the reason this is a separate
 * interface rather than four more methods on the old one: when video moves
 * to object storage, this file is what gets a second implementation, and the
 * worker's contract ("here is a local directory, fill it") stays true
 * because the implementation would download and upload around it.
 */
import { randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, open, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { env } from "../../config/env.js";

/** Where a video's parts live while it is being uploaded and encoded. */
const PARTIAL_DIR = "video-partials";

/** Where finished videos live, one prefix each. */
const VIDEO_DIR = "videos";

/**
 * Where an encode assembles its output before it is published.
 *
 * Under the storage root rather than in the system temporary folder, which is
 * where it used to be, for two reasons that both end in a failed encode:
 *
 * - **The disk that was measured is the disk that is used.** An upload is
 *   accepted only after checking there is room for it and its renditions, and
 *   that check measures STORAGE_DIR. With the output going somewhere else, it
 *   was measuring the wrong filesystem — on a great many servers `/tmp` is a
 *   small partition or a RAM disk, so a 9 GB encode could pass the check and
 *   then fill a tmpfs at 90%.
 * - **Publishing is a rename.** Same filesystem, so the finished directory
 *   moves into place atomically instead of being copied across a boundary —
 *   which for a few gigabytes of segments is minutes of I/O, done twice.
 */
const WORK_DIR = "video-work";

/**
 * Where a plain encryption key sits for the length of one encode.
 *
 * Its own directory, mode 0700, outside both of the above — so a bug that
 * published a working directory could not publish a key with it, and so the
 * startup sweep has one unambiguous place to clear.
 */
const KEY_DIR = "video-keys";

export type VideoStorage = {
  /** A fresh prefix for one video's output. Random, like every other key. */
  newPrefix(): string;

  /* -- the upload, in pieces -- */

  /** A key for the original, and the directory that will hold it. */
  newPartialKey(): string;
  /** Appends a chunk at an offset. Returns the file's size afterwards. */
  writeChunkAt(key: string, offset: number, source: Readable): Promise<number>;
  /** What is on disk for this key right now, or null. */
  partialSize(key: string): Promise<number | null>;
  /** Throws away whatever was received. */
  removePartial(key: string): Promise<void>;
  /** Where the original is, for ffmpeg. */
  partialPath(key: string): string;

  /* -- the output -- */

  /** An empty local directory for a worker to fill. */
  workingDirectory(): Promise<string>;
  /** Publishes a filled working directory under a prefix, all at once. */
  publish(from: string, prefix: string): Promise<void>;
  /** Reads one file from under a published prefix. */
  readUnder(prefix: string, name: string): Readable;
  /** The size of one file under a prefix, or null. */
  sizeUnder(prefix: string, name: string): Promise<number | null>;
  /** Every byte under a prefix, for the total a video costs. */
  prefixSize(prefix: string): Promise<number>;
  /** Removes a whole video. */
  removePrefix(prefix: string): Promise<void>;

  /* -- the key file -- */

  /** Writes a plain key where only this process can read it. */
  writeKeyFile(name: string, key: Buffer): Promise<string>;
  /** Removes it. Never throws. */
  removeKeyFile(name: string): Promise<void>;
};

/**
 * Keys and prefixes are minted here and may still arrive from the database,
 * so the same check as the file storage: nothing escapes the root.
 */
function under(root: string, ...parts: string[]): string {
  const full = resolve(root, ...parts);
  if (full !== root && !full.startsWith(root + sep)) {
    throw new Error("That storage key points outside the storage directory.");
  }
  return full;
}

/**
 * A relative name inside a published video — "master.m3u8", "720p/003.ts".
 *
 * These come from a request, so they are the one input here that is genuinely
 * hostile. Checked rather than trusted: no absolute paths, no "..", no
 * backslashes, nothing but the characters a segment name actually uses.
 */
export function isSafeMemberName(name: string): boolean {
  if (name.length === 0 || name.length > 120) return false;
  if (name.startsWith("/") || name.includes("\\")) return false;
  if (name.split("/").some((part) => part === "" || part === "." || part === "..")) return false;
  return /^[A-Za-z0-9._/-]+$/.test(name);
}

export function localVideoStorage(root: string): VideoStorage {
  const base = resolve(root);

  return {
    newPrefix() {
      return `${VIDEO_DIR}/${randomBytes(16).toString("hex")}`;
    },

    newPartialKey() {
      return `${PARTIAL_DIR}/${randomBytes(16).toString("hex")}`;
    },

    /**
     * Writes a chunk at an offset, and truncates anything past its end.
     *
     * The truncate is the part that makes a resume correct. A connection cut
     * halfway through a chunk leaves some of it on disk — the file is longer
     * than the offset the database committed, and the next chunk, written at
     * the committed offset, would otherwise leave the tail of the dead one
     * sitting after it. Opening at the offset and truncating there first
     * rolls the file back to exactly what was acknowledged.
     */
    async writeChunkAt(key, offset, source) {
      const path = under(base, key);
      await mkdir(dirname(path), { recursive: true });

      /*
       * Truncate first, with its own handle, then write with another.
       *
       * Two handles rather than one shared file descriptor, and that is not
       * fussiness: handing `fd` to `createWriteStream` makes the stream and
       * the handle both owners of it, and whichever closes second closes a
       * descriptor that is already gone — EBADF, raised from inside a
       * stream teardown where nothing is expecting it. Opening twice costs
       * a syscall and owns each descriptor exactly once.
       */
      const trimmer = await open(path, offset === 0 ? "w" : "r+");
      try {
        await trimmer.truncate(offset);
      } finally {
        await trimmer.close();
      }

      const sink = createWriteStream(path, { flags: "r+", start: offset });
      await pipeline(source, sink);

      /*
       * Durable before the database is told about it.
       *
       * The row saying "400 MB received" must never outlive the bytes it is
       * counting: a crash between the write and the flush would leave the
       * server certain of bytes that are not there, and the resume would
       * carry on from a hole.
       */
      const settled = await open(path, "r+");
      try {
        await settled.sync();
        return (await settled.stat()).size;
      } finally {
        await settled.close();
      }
    },

    async partialSize(key) {
      try {
        return (await stat(under(base, key))).size;
      } catch {
        return null;
      }
    },

    async removePartial(key) {
      await rm(under(base, key), { force: true });
    },

    partialPath(key) {
      return under(base, key);
    },

    /**
     * A working directory on the same disk as the published videos.
     *
     * Its own folder under the root, so the one thing that is not finished
     * storage is in one place that a sweep can clear and a backup can skip,
     * rather than mixed in with the videos. See `WORK_DIR` for why it is
     * under the root at all.
     */
    async workingDirectory() {
      const dir = under(base, WORK_DIR);
      await mkdir(dir, { recursive: true });
      return await mkdtemp(join(dir, "job-"));
    },

    /**
     * Moves a finished directory into place in one step.
     *
     * A rename, so the prefix goes from not existing to complete with no
     * moment in between where a playlist is readable and half its segments
     * are missing. Working directories live under the same root, so this is
     * the ordinary case. The copy is kept for the day a working directory is
     * somewhere else — a mount inside the root, an implementation that hands
     * back a path of its own; it still assembles out of sight and renames at
     * the end.
     */
    async publish(from, prefix) {
      const target = under(base, prefix);
      await mkdir(dirname(target), { recursive: true });

      try {
        await rename(from, target);
        return;
      } catch (failure) {
        const code = (failure as NodeJS.ErrnoException).code;
        if (code !== "EXDEV") throw failure;
      }

      // Different filesystems. Copy beside the target, then rename.
      const staging = `${target}.incoming`;
      await rm(staging, { recursive: true, force: true });
      await copyTree(from, staging);
      await rename(staging, target);
      await rm(from, { recursive: true, force: true });
    },

    readUnder(prefix, name) {
      if (!isSafeMemberName(name)) throw new Error("Unsafe member name.");
      return createReadStream(under(base, prefix, name));
    },

    async sizeUnder(prefix, name) {
      if (!isSafeMemberName(name)) return null;
      try {
        const info = await stat(under(base, prefix, name));
        return info.isFile() ? info.size : null;
      } catch {
        return null;
      }
    },

    async prefixSize(prefix) {
      return await treeSize(under(base, prefix));
    },

    async removePrefix(prefix) {
      await rm(under(base, prefix), { recursive: true, force: true });
    },

    async writeKeyFile(name, key) {
      if (!isSafeMemberName(name)) throw new Error("Unsafe key name.");
      const dir = under(base, KEY_DIR);
      // 0700 on the directory and 0600 on the file: readable by this process
      // and nothing else on the machine.
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const path = join(dir, name);
      await writeFile(path, key, { mode: 0o600 });
      return path;
    },

    async removeKeyFile(name) {
      if (!isSafeMemberName(name)) return;
      await rm(under(base, KEY_DIR, name), { force: true }).catch(() => undefined);
    },
  };
}

async function copyTree(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) {
      await copyTree(source, target);
    } else if (entry.isFile()) {
      await pipeline(createReadStream(source), createWriteStream(target));
    }
  }
}

async function treeSize(path: string): Promise<number> {
  let total = 0;
  let entries;
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) {
      total += await treeSize(child);
    } else if (entry.isFile()) {
      try {
        total += (await stat(child)).size;
      } catch {
        /* gone between the listing and the stat */
      }
    }
  }
  return total;
}

/** The one the application uses. */
export const videoStorage = localVideoStorage(env.STORAGE_DIR);

/**
 * Clears plain encryption keys at startup.
 *
 * Unlike the upload sweep this has no grace period, and must not have one. A
 * key file exists only while one ffmpeg process is running; if the server is
 * starting, no ffmpeg process of its is running, so every key file in there
 * belongs to a run that died. Leaving even one for a day would mean a crash
 * during an encode left a video's key readable on disk until tomorrow.
 */
export async function sweepVideoKeys(root = env.STORAGE_DIR): Promise<number> {
  const dir = resolve(root, KEY_DIR);
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return 0;
  }

  let removed = 0;
  for (const name of names) {
    try {
      await rm(join(dir, name), { force: true });
      removed += 1;
    } catch {
      /* not ours to delete */
    }
  }

  if (removed > 0) {
    console.log(`Video: cleared ${String(removed)} encryption key file(s) left by an earlier run.`);
  }
  return removed;
}

/**
 * Clears working directories left by an earlier run.
 *
 * No grace period, for the same reason as the keys: a working directory
 * exists only while one ffmpeg process is writing into it, so if this is
 * running, none of ours is, and every directory in there belongs to a run
 * that died. Its job is queued again by the worker and re-encoded from the
 * beginning — the only correct resumption point for an encode — so what is
 * left here is never anything but half a video taking up the disk the next
 * one needs. Which was the other half of the old behaviour's cost: in the
 * system temporary folder these were somebody else's problem to clean up,
 * and on a server that does not reboot, nobody's.
 *
 * Must finish before the worker starts, or it will delete the directory of
 * the job it has just claimed.
 */
export async function sweepVideoWork(root = env.STORAGE_DIR): Promise<number> {
  const dir = resolve(root, WORK_DIR);
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return 0;
  }

  let removed = 0;
  for (const name of names) {
    try {
      await rm(join(dir, name), { recursive: true, force: true });
      removed += 1;
    } catch {
      /* not ours to delete */
    }
  }

  if (removed > 0) {
    console.log(
      `Video: cleared ${String(removed)} working ${removed === 1 ? "directory" : "directories"} ` +
        "left by an earlier run.",
    );
  }
  return removed;
}

/**
 * Removes the partial of an upload that will never finish.
 *
 * Called with keys the database has already given up on, so it is deliberate
 * rather than a guess at age — which is why these do not live in storage's
 * `tmp/`, whose sweep deletes anything over a day old and would happily
 * throw away a 9 GB upload that the owner is three days into.
 */
export async function removePartials(keys: string[]): Promise<void> {
  for (const key of keys) {
    await videoStorage.removePartial(key).catch(() => undefined);
  }
}

export { PARTIAL_DIR, VIDEO_DIR, WORK_DIR, KEY_DIR };
