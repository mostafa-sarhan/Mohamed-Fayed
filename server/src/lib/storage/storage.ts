/**
 * Where uploaded bytes live, behind an interface.
 *
 * One implementation today — a directory on disk — and the video stage will
 * want another, because a 4 GB lesson video on the application server is a
 * disk that fills up and a deploy that cannot move. Everything above this
 * file deals in **storage keys**, never in paths, so swapping the
 * implementation is a matter of writing a second object with these four
 * methods.
 *
 * Two rules the interface exists to keep:
 *
 * - **A key is minted here, never taken from a caller.** It is random, so
 *   nothing about the original file — its name, who uploaded it, what it
 *   contains — can be read off a key or guessed from one. The original name
 *   lives in the database and never becomes part of a path.
 * - **A write is finished or it never happened.** Bytes land under a
 *   temporary name and are renamed into place only once the last one has
 *   arrived, so a cancelled upload, a dropped connection or a crash leaves
 *   nothing that looks like a complete file.
 */
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { env } from "../../config/env.js";

/** Where a half-written upload waits for its last byte. */
const TEMP_DIR = "tmp";

/** How old an abandoned temporary file must be before startup removes it. */
export const TEMP_FILE_TTL_MS = 24 * 60 * 60 * 1000;

export type StoredFile = {
  /** The name the caller gives back to read, delete or serve these bytes. */
  key: string;
  /** What actually arrived, counted as it was written. */
  sizeBytes: number;
};

/** Thrown by `write` when the stream goes past `maxBytes`. */
export class FileTooLarge extends Error {
  constructor(readonly maxBytes: number) {
    super(`The file is larger than ${String(maxBytes)} bytes.`);
    this.name = "FileTooLarge";
  }
}

export type Storage = {
  /**
   * Writes a stream and returns its key and true size.
   *
   * `maxBytes` is enforced against the bytes that arrive, not against any
   * header: `Content-Length` is a claim by the sender and a sender willing
   * to upload a 4 GB file is equally willing to say it is 10 KB.
   */
  write(source: Readable, options: { prefix: string; maxBytes: number }): Promise<StoredFile>;
  /** A readable stream of a stored file, for the download endpoint. */
  read(key: string): Readable;
  /**
   * Part of a stored file, both ends included, for a `Range` request.
   *
   * Here rather than in the caller so nothing outside this module needs a
   * path on disk. A route that could turn a key into a path could be talked
   * into turning something else into a path, and the whole point of this
   * interface is that only one file knows where the bytes live.
   */
  readRange(key: string, start: number, end: number): Readable;
  /** Removes stored bytes. Resolves quietly when the key is already gone. */
  remove(key: string): Promise<void>;
  /** The size on disk, or null when the key is unknown. */
  size(key: string): Promise<number | null>;
  /**
   * Every key directly under a prefix, with its size and age.
   *
   * One level, not a tree: `write` puts a file at `prefix/<random>` and
   * nothing nests below that. It is here rather than in the caller for the
   * reason the whole interface exists — a sweep that had to list a directory
   * itself would need a path, and then two files would know where the bytes
   * live instead of one. An unknown prefix is an empty list, not an error:
   * a server that has never been uploaded to has no such directory.
   */
  list(prefix: string): Promise<StoredEntry[]>;
};

/** One key a sweep may consider, with what it needs to decide. */
export type StoredEntry = {
  key: string;
  sizeBytes: number;
  /** When the bytes last changed, as epoch milliseconds. */
  modifiedAtMs: number;
};

/**
 * A key: a prefix for human-readable layout, then 32 random hex characters.
 *
 * The randomness is the access control. A key is never guessable, so a leaked
 * one leaks exactly one file — but nothing is served on the strength of a key
 * alone either, because the download endpoint is behind the guard.
 */
function newKey(prefix: string): string {
  return `${prefix}/${randomBytes(16).toString("hex")}`;
}

/**
 * Turns a key into a path under the root, and refuses anything that climbs
 * out of it.
 *
 * Keys are minted here, so in ordinary running this can never fail. It is
 * checked anyway: the day a key reaches this function from a request body or
 * a migrated database row, the difference between a check and no check is the
 * difference between a 404 and handing out `/etc/passwd`.
 */
function pathFor(root: string, key: string): string {
  const full = resolve(root, key);
  if (full !== root && !full.startsWith(root + sep)) {
    throw new Error("That storage key points outside the storage directory.");
  }
  return full;
}

export function localStorage(root: string): Storage {
  const base = resolve(root);

  return {
    async write(source, { prefix, maxBytes }) {
      const key = newKey(prefix);
      const target = pathFor(base, key);
      // A name nothing else can collide with, in a directory of its own, so
      // the sweep at startup can tell half-written files from finished ones
      // by where they are rather than by guessing at names.
      const temp = join(base, TEMP_DIR, `${createHash("sha256").update(key).digest("hex")}.part`);

      await mkdir(dirname(target), { recursive: true });
      await mkdir(dirname(temp), { recursive: true });

      let sizeBytes = 0;
      const count = async function* (chunks: AsyncIterable<Buffer>) {
        for await (const chunk of chunks) {
          sizeBytes += chunk.length;
          // Thrown mid-stream, which tears the pipeline down and closes the
          // write: the rest of a huge upload is never read, let alone kept.
          if (sizeBytes > maxBytes) throw new FileTooLarge(maxBytes);
          yield chunk;
        }
      };

      try {
        await pipeline(source, count, createWriteStream(temp));
      } catch (failure) {
        // Whatever went wrong — too large, the browser went away, the disk
        // filled — the half-written file goes with it.
        await rm(temp, { force: true }).catch(() => undefined);
        throw failure;
      }

      // The last byte has arrived; only now does the file exist under its
      // real key. Rename is atomic within a filesystem, so nothing ever sees
      // a partial file at a real key.
      await rename(temp, target);
      return { key, sizeBytes };
    },

    read(key) {
      return createReadStream(pathFor(base, key));
    },

    readRange(key, start, end) {
      return createReadStream(pathFor(base, key), { start, end });
    },

    async remove(key) {
      await rm(pathFor(base, key), { force: true });
    },

    async size(key) {
      try {
        return (await stat(pathFor(base, key))).size;
      } catch {
        return null;
      }
    },

    async list(prefix) {
      const dir = pathFor(base, prefix);

      let names: string[];
      try {
        names = await readdir(dir);
      } catch {
        return [];
      }

      const entries: StoredEntry[] = [];
      for (const name of names) {
        try {
          const info = await stat(join(dir, name));
          // Directories are skipped rather than descended into: a key is one
          // level deep by construction, so anything else here is not ours.
          if (info.isFile()) {
            entries.push({
              key: `${prefix}/${name}`,
              sizeBytes: info.size,
              modifiedAtMs: info.mtimeMs,
            });
          }
        } catch {
          // Gone between the listing and the check.
        }
      }
      return entries;
    },
  };
}

/** The one the application uses. */
export const storage = localStorage(env.STORAGE_DIR);

/**
 * Removes temporary files left behind by uploads that never finished.
 *
 * Only files older than a day. A shorter window would race a legitimate
 * upload that is still arriving — a 200 MB file on a slow connection is
 * minutes, not seconds — and deleting the temporary file of an upload in
 * flight would turn somebody's slow day into a failure with no cause anyone
 * could find.
 *
 * Never throws. A storage directory that cannot be read is worth a line in
 * the log, not a server that refuses to start.
 */
export async function sweepTempFiles(root = env.STORAGE_DIR): Promise<number> {
  const dir = join(resolve(root), TEMP_DIR);
  const cutoff = Date.now() - TEMP_FILE_TTL_MS;
  let removed = 0;

  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    // No temporary directory yet is the ordinary case on a fresh install.
    return 0;
  }

  for (const name of names) {
    const file = join(dir, name);
    try {
      const info = await stat(file);
      if (info.isFile() && info.mtimeMs < cutoff) {
        await rm(file, { force: true });
        removed += 1;
      }
    } catch {
      // Gone between the listing and the check, or not ours to delete.
    }
  }

  if (removed > 0) {
    console.log(`Storage: removed ${String(removed)} abandoned upload(s) older than a day.`);
  }
  return removed;
}

/** Makes sure the storage directory exists, at startup. */
export async function prepareStorage(root = env.STORAGE_DIR): Promise<void> {
  await mkdir(join(resolve(root), TEMP_DIR), { recursive: true });
}
