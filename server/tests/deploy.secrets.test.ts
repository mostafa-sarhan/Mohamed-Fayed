/**
 * Two things about a deploy that are easy to undo by accident.
 *
 * These read the scripts rather than run them: what they are about only
 * happens as root on a server with systemd, Postgres and a `fayed` account,
 * and none of that is here. A shell script is not usually worth asserting
 * about — but each line below is one somebody already got wrong once, where
 * getting it wrong again is silent, and where the cost is the site down or
 * the owner's password where the site can read it.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const deploy = join(import.meta.dirname, "..", "..", "deploy");

const read = (name: string) => readFile(join(deploy, name), "utf8");

/** Every shell script under deploy/, by name. */
async function allScripts(): Promise<{ name: string; text: string }[]> {
  const { readdir } = await import("node:fs/promises");
  const names: string[] = [];
  for (const entry of await readdir(deploy, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && entry.name.endsWith(".sh")) {
      names.push(join(entry.parentPath, entry.name).slice(deploy.length + 1));
    }
  }
  expect(names.length).toBeGreaterThan(5);
  return Promise.all(names.map(async (name) => ({ name, text: await read(name) })));
}

describe("the rights script is all or nothing", () => {
  /*
   * Reproduced on a scratch copy of the live database: break one statement
   * in the middle of db-roles.sql and, applied statement by statement, the
   * site afterwards could not read its own lessons. The file takes the
   * rights away near the top and gives them back near the bottom, so a
   * failure in between is the site down with nothing anywhere saying why.
   */
  it("applies db-roles.sql in one transaction", async () => {
    const text = await read("server/db-roles.sh");
    // The line that applies it, not the comment that mentions it.
    const line = /^[^#\n]*-f[^\n]*db-roles\.sql[^\n]*$/mu.exec(text)?.[0] ?? "";
    expect(line, "db-roles.sql is applied somewhere").toContain("db-roles.sql");
    expect(line, "with psql -1, so a failure halfway rolls back").toMatch(/\s-1\s/u);
  });
});

describe("the owner's password", () => {
  it("is root's alone, and not the site's to read", async () => {
    const text = await read("server/db-roles.sh");
    expect(text).toContain("chown root:root /etc/fayed/db-owner-password");
    expect(text).toContain("chmod 600 /etc/fayed/db-owner-password");
    expect(text, "640 would let the site read it").not.toContain(
      "chmod 640 /etc/fayed/db-owner-password",
    );
    expect(text, "and so would the fayed group").not.toContain(
      "chown root:fayed /etc/fayed/db-owner-password",
    );
  });

  it("is checked to be unreadable by the site, and stops the script if it is not", async () => {
    const text = await read("server/db-roles.sh");
    expect(text).toMatch(/runuser -u fayed .*db-owner-password/u);
    expect(text).toContain("STOPPED: the site's own account can read /etc/fayed/db-owner-password.");
  });

  /*
   * It used to live in /etc/fayed/env, which the site reads at every start:
   * the password of the role that owns the tables, in a file the site had
   * open. Nothing writes it now, and db-roles.sh takes out any line an
   * older version left behind.
   */
  it("is in no settings file: nothing writes MIGRATE_DATABASE_URL", async () => {
    for (const { name, text } of await allScripts()) {
      const writes = [...text.matchAll(/^[^#\n]*MIGRATE_DATABASE_URL=/gmu)]
        .map((m) => m[0].trim())
        // db-roles.sh matches this line while deleting it, which is the point.
        .filter((line) => !line.startsWith("grep -v") && !line.includes("grep -q"));
      expect(writes, `${name} writes MIGRATE_DATABASE_URL`).toEqual([]);
    }
  });

  it("is taken out of /etc/fayed/env where an older version left it", async () => {
    const text = await read("server/db-roles.sh");
    expect(text).toMatch(/grep -v '\^MIGRATE_DATABASE_URL='/u);
  });

  /*
   * `env DATABASE_URL=... npm` would work, and would show the password in
   * `ps` to every account on the machine for as long as the migration runs.
   */
  it("never reaches the migration on a command line", async () => {
    const text = await read("server/release.sh");
    const owner = [...text.matchAll(/^[^#\n]*db-owner-password[^\n]*$/gmu)].map((m) => m[0]);
    expect(owner.length, "release.sh builds the owner address").toBeGreaterThan(0);

    for (const line of owner) {
      // Lines that only name the file — the "is it there" test and the
      // sentence it prints — carry nothing.
      if (line.includes("[ ! -s ") || /\b(echo|say)\b/u.test(line)) continue;
      expect(line, "built into a pipe, not into arguments").toMatch(/<<</u);
      expect(line, "not handed to env on a command line").not.toMatch(/\benv\s+DATABASE_URL=/u);
    }
    expect(text, "and read from standard input").toMatch(/read -r DATABASE_URL/u);
  });

  /*
   * A password may be built into something and handed on — `printf ... |
   * psql` is fine, because printf is a shell builtin, so the text never
   * becomes another process's arguments and never leaves the pipe. What is
   * not fine is the same line with nothing catching it, which is a password
   * on somebody's terminal and in the deploy log above it.
   */
  it("is never left on the terminal", async () => {
    for (const { name, text } of await allScripts()) {
      for (const line of text.split("\n")) {
        if (line.trimStart().startsWith("#")) continue;
        if (!/db-owner-password|db-password/u.test(line)) continue;
        if (!/\b(echo|printf|say|cat)\b/u.test(line)) continue;
        // Caught by a pipe, a redirect, or a `$( )` the caller consumes.
        const caught = /\||>|<<|\$\(/u.test(line);
        expect(caught, `${name} puts a password on the terminal: ${line.trim()}`).toBe(true);
      }
    }
  });
});
