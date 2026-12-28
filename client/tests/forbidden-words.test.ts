/**
 * Words this project does not use, anywhere.
 *
 * `home-content.test.ts` already keeps them off the home page, which is
 * where they would be seen. This keeps them out of the source as well —
 * comments, identifiers, fixtures and all — because a word that survives in
 * a comment is a word that comes back the next time somebody reaches for a
 * phrase and greps for how it was said before.
 *
 * Assembled from pieces so that this file does not match itself.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FORBIDDEN_WORDS } from "./forbidden-words";

const ROOTS = ["src", "tests"];
const SKIP = new Set(["node_modules", "dist", "coverage", ".vite"]);
const OWN = new Set(["forbidden-words.test.ts", "forbidden-words.ts"]);

async function sourceFiles(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await sourceFiles(path)));
    } else if (/\.(ts|tsx|css|html|json|md)$/u.test(entry.name) && !OWN.has(entry.name)) {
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
        for (const word of FORBIDDEN_WORDS) {
          if (text.toLowerCase().includes(word.toLowerCase())) offenders.push(`${path}: ${word}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
