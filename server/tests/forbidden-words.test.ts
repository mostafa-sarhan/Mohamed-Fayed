/**
 * Words this project does not use, anywhere.
 *
 * The client has the same guard over its own tree. This one covers the
 * server's source and its documents, because a word that survives in a
 * comment is a word that comes back: the next person reaches for a phrase,
 * greps for how it was said before, and finds it.
 *
 * Assembled from pieces so that this file does not match itself.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FORBIDDEN = [["master", "class"].join(""), ["ماستر", " ", "كلاس"].join("")];

const ROOTS = ["src", "tests", "docs", "prisma"];
const SKIP = new Set(["node_modules", "dist", "coverage", "migrations"]);
const OWN = "forbidden-words.test.ts";

async function sourceFiles(dir: string): Promise<string[]> {
  const found: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await sourceFiles(path)));
    } else if (/\.(ts|md|json|prisma|sql)$/u.test(entry.name) && entry.name !== OWN) {
      found.push(path);
    }
  }
  return found;
}

describe("words the project does not use", () => {
  it("says none of them, in any file", async () => {
    const offenders: string[] = [];

    for (const root of ROOTS) {
      for (const path of await sourceFiles(root)) {
        const text = await readFile(path, "utf8");
        for (const word of FORBIDDEN) {
          if (text.toLowerCase().includes(word.toLowerCase())) offenders.push(`${path}: ${word}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
