/**
 * Lesson files: what may be uploaded, how the bytes travel, and what is left
 * behind when something goes wrong.
 *
 * The uploads here are real: real bytes over a real socket, written to a real
 * directory. A fake storage layer would test the fake. The directory is a
 * throwaway one under the OS temporary folder — see tests/setup/test-env.ts,
 * which points STORAGE_DIR there before anything reads it.
 */
import { randomBytes } from "node:crypto";
import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { request as httpRequest, type Server } from "node:http";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { MAX_FILE_BYTES, MAX_FILES_PER_LESSON } from "../src/lib/storage/file-types.js";
import { prepareStorage, sweepTempFiles, TEMP_FILE_TTL_MS } from "../src/lib/storage/storage.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  adminCookies,
  clearFakeMailer,
  createCourse,
  createLesson,
  createModule,
  createUser,
  errorOf,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
  waitFor,
} from "./setup/helpers.js";

let owner: OwnerAccount;
let cookies: string;
let lessonId: string;

/**
 * A real listening server, for the one test that needs a request supertest
 * cannot make: a chunked body with no Content-Length.
 */
let server: Server;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  // The database is truncated between tests; the directory has to be too, or
  // "nothing was written" is measured against whatever the last test left.
  await rm(env.STORAGE_DIR, { recursive: true, force: true });
  await prepareStorage();
  owner = await setUpOwner();
  cookies = await adminCookies(owner);

  const course = await createCourse();
  const module = await createModule(course.id, "Foundations", 0);
  lessonId = (await createLesson(module.id, "Your first prompt", 0)).id;
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

/* -- the bytes of real files ---------------------------------------------- */

const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(64)]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  randomBytes(64),
]);
const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), randomBytes(64)]);
const TEXT = Buffer.from("name,amount\nSara,250\n");

type UploadOptions = {
  name: string;
  body: Buffer;
  lesson?: string;
  contentLength?: string;
};

function upload({ name, body, lesson, contentLength }: UploadOptions) {
  const call = request(app)
    .post(`/api/admin/course/lessons/${lesson ?? lessonId}/files`)
    .set("Cookie", cookies)
    .set("Content-Type", "application/octet-stream")
    // Percent-encoded, because a header is bytes and lesson files have names
    // like "ملخص الدرس.pdf".
    .set("X-File-Name", encodeURIComponent(name));

  if (contentLength !== undefined) call.set("Content-Length", contentLength);
  return call.send(body);
}

type LessonBody = {
  files: { id: string; title: string; originalName: string; sizeBytes: number }[];
};

async function storedFiles(): Promise<string[]> {
  const dir = join(env.STORAGE_DIR, "lesson-files");
  try {
    return await readdir(dir);
  } catch {
    return [];
  }
}

async function tempFiles(): Promise<string[]> {
  try {
    return await readdir(join(env.STORAGE_DIR, "tmp"));
  } catch {
    return [];
  }
}

/* -- what is allowed ------------------------------------------------------- */

describe("uploading a lesson file", () => {
  it("takes a pdf and lists it on the lesson", async () => {
    const res = await upload({ name: "Prompt template.pdf", body: PDF });

    expect(res.status).toBe(201);
    const body = res.body as LessonBody;
    expect(body.files).toHaveLength(1);
    expect(body.files[0]).toMatchObject({
      title: "Prompt template.pdf",
      originalName: "Prompt template.pdf",
      sizeBytes: PDF.length,
    });

    // The bytes are on disk under a key, and the key says nothing about the
    // file: the original name lives in the database only.
    const [key] = await storedFiles();
    expect(key).toBeDefined();
    expect(key).not.toContain("Prompt");
    expect(key).toMatch(/^[0-9a-f]{32}$/);
  });

  it("takes every kind the list allows", async () => {
    const kinds: [string, Buffer][] = [
      ["notes.pdf", PDF],
      ["pack.zip", ZIP],
      ["sheet.xlsx", ZIP],
      ["doc.docx", ZIP],
      ["deck.pptx", ZIP],
      ["notes.txt", TEXT],
      ["rows.csv", TEXT],
      ["shot.png", PNG],
      ["photo.jpg", Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), randomBytes(32)])],
      [
        "image.webp",
        Buffer.concat([
          Buffer.from("RIFF"),
          Buffer.from([0, 0, 0, 0]),
          Buffer.from("WEBP"),
          randomBytes(32),
        ]),
      ],
    ];

    for (const [name, body] of kinds) {
      // A lesson of its own each time, so the twenty-file limit is not what
      // this test ends up measuring.
      const course = await prisma.course.findFirstOrThrow();
      const module = await createModule(course.id, `M ${name}`, 90);
      const lesson = await createLesson(module.id, name, 0);

      const res = await upload({ name, body, lesson: lesson.id });
      expect(`${name}: ${String(res.status)}`).toBe(`${name}: 201`);
    }
  });

  /**
   * SVG is a document that can carry script, and a browser shown one from
   * this origin runs it as this origin. HTML is the same thing without the
   * disguise.
   */
  it("refuses svg, html and the executable kinds", async () => {
    const refused = ["drawing.svg", "page.html", "page.htm", "run.exe", "run.sh", "x.js", "a.php"];

    for (const name of refused) {
      const res = await upload({ name, body: TEXT });
      expect(`${name}: ${String(res.status)}`).toBe(`${name}: 415`);
      expect(errorOf(res).code).toBe("FILE_TYPE_REFUSED");
    }

    expect(await storedFiles()).toEqual([]);
    expect(await prisma.asset.count()).toBe(0);
  });

  it("refuses a file with no extension at all", async () => {
    expect((await upload({ name: "README", body: TEXT })).status).toBe(415);
  });

  it("refuses an upload that does not say what the file is called", async () => {
    const res = await request(app)
      .post(`/api/admin/course/lessons/${lessonId}/files`)
      .set("Cookie", cookies)
      .set("Content-Type", "application/octet-stream")
      .send(PDF);

    expect(res.status).toBe(422);
    expect(errorOf(res).code).toBe("FILE_NAME_MISSING");
  });

  /** The extension is a claim. The first bytes are the fact. */
  it("refuses a file whose content does not match its extension", async () => {
    const res = await upload({ name: "notes.pdf", body: Buffer.from("<html>not a pdf</html>") });

    expect(res.status).toBe(415);
    expect(errorOf(res).code).toBe("FILE_CONTENT_MISMATCH");
    expect(await storedFiles()).toEqual([]);
    expect(await prisma.asset.count()).toBe(0);
    expect(await tempFiles()).toEqual([]);
  });

  /**
   * The same refusal over a real socket, chunked, with the body still
   * arriving — which is how a browser sends it, and which is not how
   * supertest sends it.
   *
   * This is here because the test above passed while the server crashed.
   * Supertest's request is finished by the time the handler reads it, so the
   * consumer was already attached when the mismatch was found. A browser
   * sends while the server reads: the mismatch landed before anything was
   * listening for an error, and an unhandled 'error' event takes the process
   * down. A 415 became a dead server, and only a real socket showed it.
   */
  it("answers a mismatch over a real socket, while the body is still arriving", async () => {
    const body = Buffer.concat([Buffer.from("<html>not a pdf at all</html>"), randomBytes(200_000)]);

    const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const call = httpRequest(
        {
          host: "127.0.0.1",
          port: (server.address() as { port: number }).port,
          method: "POST",
          path: `/api/admin/course/lessons/${lessonId}/files`,
          headers: {
            Cookie: cookies,
            "Content-Type": "application/octet-stream",
            "X-File-Name": "notes.pdf",
            "Transfer-Encoding": "chunked",
            Origin: env.CLIENT_ORIGIN,
          },
        },
        (answer) => {
          const chunks: Buffer[] = [];
          answer.on("data", (chunk: Buffer) => chunks.push(chunk));
          answer.on("end", () =>
            resolve({ status: answer.statusCode ?? 0, body: Buffer.concat(chunks).toString() }),
          );
        },
      );
      call.on("error", reject);

      // The first chunk decides it. The rest keeps arriving afterwards, which
      // is the part that used to kill the process.
      call.write(body.subarray(0, 64));
      setTimeout(() => call.end(body.subarray(64)), 20);
    });

    expect(res.status).toBe(415);
    expect((JSON.parse(res.body) as { error: { code: string } }).error.code).toBe(
      "FILE_CONTENT_MISMATCH",
    );
    expect(await storedFiles()).toEqual([]);
    expect(await tempFiles()).toEqual([]);
    expect(await prisma.asset.count()).toBe(0);

    // And the next upload still works. The process surviving cannot be
    // asserted from inside it — the runner intercepts an unhandled 'error'
    // and reports it beside the results rather than letting it end the run —
    // so this stands in for it: a request stream left in a bad state by the
    // refusal would take the one after it down too.
    const next = await upload({ name: "notes.pdf", body: PDF });
    expect(next.status).toBe(201);
  });

  it("refuses a png that is really a zip", async () => {
    const res = await upload({ name: "shot.png", body: ZIP });
    expect(res.status).toBe(415);
  });

  it("accepts text and csv whatever their bytes are, having no signature", async () => {
    const res = await upload({ name: "rows.csv", body: ZIP });
    expect(res.status).toBe(201);
  });

  it("judges a file shorter than a signature on what it has", async () => {
    expect((await upload({ name: "tiny.pdf", body: Buffer.from("%PD") })).status).toBe(415);
    expect((await upload({ name: "empty.png", body: Buffer.alloc(0) })).status).toBe(415);
  });
});

/* -- size and count -------------------------------------------------------- */

describe("the limits", () => {
  it("refuses a file over 200 MB by what arrives, not by what is claimed", async () => {
    // A truthful oversized upload is turned away on its headers, which is the
    // cheap path: nothing is read.
    const res = await request(app)
      .post(`/api/admin/course/lessons/${lessonId}/files`)
      .set("Cookie", cookies)
      .set("Content-Type", "application/octet-stream")
      .set("X-File-Name", "huge.pdf")
      .set("Content-Length", String(MAX_FILE_BYTES + 1))
      .send(PDF);

    expect(res.status).toBe(413);
    expect(errorOf(res).code).toBe("FILE_TOO_LARGE");
  });

  /**
   * The check that actually holds: the bytes are counted as they arrive.
   *
   * `Content-Length` cannot be used to smuggle a large file past the header
   * check — Node refuses a body longer than the length it was promised — but
   * it can simply be left out. A chunked upload has no declared size at all,
   * so the header check has nothing to look at and the counter is the only
   * thing standing between the limit and a full disk.
   *
   * Proved here against the storage layer with a small ceiling, rather than
   * by pushing 200 MB through a socket: the counter is the same code either
   * way, and a test that moves a fifth of a gigabyte is a test people stop
   * running.
   */
  it("stops a stream that goes past the limit, and keeps nothing", async () => {
    const { localStorage, FileTooLarge } = await import("../src/lib/storage/storage.js");
    const { Readable } = await import("node:stream");

    const store = localStorage(env.STORAGE_DIR);
    const tooMuch = Readable.from([randomBytes(4096), randomBytes(4096), randomBytes(4096)]);

    await expect(store.write(tooMuch, { prefix: "lesson-files", maxBytes: 5000 })).rejects.toBeInstanceOf(
      FileTooLarge,
    );

    // Neither a finished file nor the half-written one it came from.
    expect(await storedFiles()).toEqual([]);
    expect(await tempFiles()).toEqual([]);
  });

  /** And a chunked upload, with no declared size, is accepted and measured. */
  it("accepts an upload that declares no size, and records what arrived", async () => {
    const body = Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(3000)]);

    const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const parts = cookies.split(";").map((part) => part.trim());
      const call = httpRequest(
        {
          host: "127.0.0.1",
          port: (server.address() as { port: number }).port,
          method: "POST",
          path: `/api/admin/course/lessons/${lessonId}/files`,
          headers: {
            Cookie: parts.join("; "),
            "Content-Type": "application/octet-stream",
            "X-File-Name": "chunked.pdf",
            // No Content-Length: Node frames this as chunked.
            "Transfer-Encoding": "chunked",
            Origin: env.CLIENT_ORIGIN,
          },
        },
        (answer) => {
          const chunks: Buffer[] = [];
          answer.on("data", (chunk: Buffer) => chunks.push(chunk));
          answer.on("end", () =>
            resolve({ status: answer.statusCode ?? 0, body: Buffer.concat(chunks).toString() }),
          );
        },
      );
      call.on("error", reject);
      // In two writes, so it really is chunked rather than one buffer.
      call.write(body.subarray(0, 1500));
      call.end(body.subarray(1500));
    });

    expect(res.status).toBe(201);
    expect((JSON.parse(res.body) as LessonBody).files[0]!.sizeBytes).toBe(body.length);
  });

  it("counts the bytes that arrive, and stores the true size", async () => {
    const body = Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(5000)]);
    const res = await upload({ name: "notes.pdf", body });

    const file = (res.body as LessonBody).files[0]!;
    expect(file.sizeBytes).toBe(body.length);

    const [key] = await storedFiles();
    const onDisk = await stat(join(env.STORAGE_DIR, "lesson-files", key!));
    expect(onDisk.size).toBe(body.length);
  });

  it("stops at twenty files for one lesson", async () => {
    for (let n = 0; n < MAX_FILES_PER_LESSON; n += 1) {
      const res = await upload({ name: `file-${String(n)}.pdf`, body: PDF });
      expect(`file ${String(n)}: ${String(res.status)}`).toBe(`file ${String(n)}: 201`);
    }

    const res = await upload({ name: "one-too-many.pdf", body: PDF });
    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("TOO_MANY_FILES");

    // And the twenty-first left nothing behind.
    expect(await prisma.lessonAttachment.count()).toBe(MAX_FILES_PER_LESSON);
  });
});

/* -- names ----------------------------------------------------------------- */

describe("file names", () => {
  it("keeps an Arabic name, and serves it in a header a browser can read", async () => {
    const name = "ملخص الدرس.pdf";
    const created = await upload({ name, body: PDF });
    expect(created.status).toBe(201);

    const file = (created.body as LessonBody).files[0]!;
    expect(file.originalName).toBe(name);

    const download = await request(app)
      .get(`/api/admin/course/lessons/${lessonId}/files/${file.id}`)
      .set("Cookie", cookies);

    expect(download.status).toBe(200);
    const disposition = download.headers["content-disposition"] ?? "";
    expect(disposition).toContain("attachment");
    // The UTF-8 form carries the real name; the plain one is a fallback that
    // is still a usable filename.
    expect(disposition).toContain(`filename*=UTF-8''${encodeURIComponent(name)}`);
    expect(disposition).toMatch(/filename="[^"]+"/);
  });

  /**
   * The name never becomes part of a path — keys are random — but a name
   * shaped like a path is still cleaned, so nothing downstream can be talked
   * into treating it as one.
   */
  it("flattens a name that is shaped like a path", async () => {
    const created = await upload({ name: "../../x.pdf", body: PDF });

    expect(created.status).toBe(201);
    const file = (created.body as LessonBody).files[0]!;
    expect(file.originalName).not.toContain("..");
    expect(file.originalName).not.toContain("/");
    expect(file.originalName).toBe("x.pdf");

    // And nothing was written outside the storage directory.
    const keys = await storedFiles();
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^[0-9a-f]{32}$/);
  });

  it("refuses a name that is nothing but dots and separators", async () => {
    const res = await upload({ name: "../../", body: PDF });
    expect(res.status).toBe(422);
  });

  it("strips control characters out of a name", async () => {
    const created = await upload({ name: "notes\r\n.pdf", body: PDF });
    const file = (created.body as LessonBody).files[0]!;
    expect(file.originalName).not.toMatch(/[\r\n]/);
  });
});

/* -- downloading ----------------------------------------------------------- */

describe("downloading", () => {
  async function aFile() {
    const created = await upload({ name: "Prompt template.pdf", body: PDF });
    return (created.body as LessonBody).files[0]!;
  }

  it("sends the bytes back, as an attachment, with nosniff", async () => {
    const file = await aFile();

    const res = await request(app)
      .get(`/api/admin/course/lessons/${lessonId}/files/${file.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.headers["content-disposition"]).toContain("attachment");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(Buffer.from(res.body as Buffer).equals(PDF)).toBe(true);
  });

  it("is the only way to the bytes: signed out gets nothing", async () => {
    const file = await aFile();

    const res = await request(app).get(
      `/api/admin/course/lessons/${lessonId}/files/${file.id}`,
    );

    expect(res.status).toBe(401);
  });

  it("answers 404 for a file that belongs to another lesson", async () => {
    const file = await aFile();
    const course = await prisma.course.findFirstOrThrow();
    const module = await createModule(course.id, "Elsewhere", 50);
    const other = await createLesson(module.id, "Other", 0);

    const res = await request(app)
      .get(`/api/admin/course/lessons/${other.id}/files/${file.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(404);
  });
});

/* -- renaming and removing ------------------------------------------------- */

describe("renaming and removing", () => {
  async function aFile() {
    const created = await upload({ name: "Prompt template.pdf", body: PDF });
    return (created.body as LessonBody).files[0]!;
  }

  it("renames the file without touching what was uploaded", async () => {
    const file = await aFile();

    const res = await request(app)
      .patch(`/api/admin/course/lessons/${lessonId}/files/${file.id}`)
      .set("Cookie", cookies)
      .send({ title: "The prompt template" });

    expect(res.status).toBe(200);
    const renamed = (res.body as LessonBody).files[0]!;
    expect(renamed.title).toBe("The prompt template");
    // The name it was uploaded under is what the download is called, and it
    // does not change.
    expect(renamed.originalName).toBe("Prompt template.pdf");
  });

  it("removes the row and then the bytes", async () => {
    const file = await aFile();
    expect(await storedFiles()).toHaveLength(1);

    const res = await request(app)
      .delete(`/api/admin/course/lessons/${lessonId}/files/${file.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect((res.body as LessonBody).files).toEqual([]);
    expect(await prisma.lessonAttachment.count()).toBe(0);
    expect(await prisma.asset.count()).toBe(0);
    expect(await storedFiles()).toEqual([]);
  });

  it("takes a lesson's files with it when the lesson goes", async () => {
    await upload({ name: "one.pdf", body: PDF });
    await upload({ name: "two.pdf", body: PDF });
    expect(await storedFiles()).toHaveLength(2);

    const res = await request(app)
      .delete(`/api/admin/course/lessons/${lessonId}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(await prisma.lessonAttachment.count()).toBe(0);
    expect(await prisma.asset.count()).toBe(0);

    /*
     * The bytes go after the answer, so this has to wait for them.
     *
     * The controller sends the course and *then* unlinks the files, on
     * purpose: the owner's screen does not wait on two unlinks, and a file
     * that will not delete is a line in the log rather than a failed delete.
     * Supertest resolves on the response, which by design is the thing that
     * happened first, so reading the directory straight after it was reading
     * it before the work had finished — green on a quiet machine, red on a
     * busy one, and never because anything was wrong.
     */
    await waitFor("the lesson's files to be deleted", async () => (await storedFiles()).length === 0);
    expect(await storedFiles()).toEqual([]);
  });

  it("says how many students have progress, so the dialog can warn", async () => {
    const student = await createUser({ email: "watcher@example.com" });
    await prisma.lessonProgress.create({
      data: { userId: student.id, lessonId, lastPositionSec: 90 },
    });

    const res = await request(app)
      .get(`/api/admin/course/lessons/${lessonId}`)
      .set("Cookie", cookies);

    expect((res.body as { studentsWithProgress: number }).studentsWithProgress).toBe(1);
  });

  it("removes that progress when the lesson is deleted", async () => {
    const student = await createUser({ email: "watcher@example.com" });
    await prisma.lessonProgress.create({ data: { userId: student.id, lessonId } });

    await request(app).delete(`/api/admin/course/lessons/${lessonId}`).set("Cookie", cookies);

    expect(await prisma.lessonProgress.count()).toBe(0);
    // The student is still a student.
    expect(await prisma.user.findUnique({ where: { id: student.id } })).not.toBeNull();
  });
});

/* -- what is left behind --------------------------------------------------- */

describe("when the bytes are not where the row says", () => {
  /**
   * A row without its file answers 404, with no download headers.
   *
   * The two facts come apart in real life: a database restored without the
   * storage folder, a half-finished move between disks, a deletion that
   * took the bytes and left the row. Setting the headers first and
   * discovering it afterwards is the worst of both — the answer is already
   * a 200 with a Content-Length and an attachment disposition, so the
   * browser saves an empty file under the right name and nobody finds out
   * until a student opens it.
   */
  it("answers 404 FILE_MISSING, with no attachment headers", async () => {
    const uploaded = await upload({ name: "notes.pdf", body: PDF });
    expect(uploaded.status).toBe(201);

    const attachment = await prisma.lessonAttachment.findFirstOrThrow({
      select: { id: true, asset: { select: { storageKey: true } } },
    });

    // The bytes go; the row stays.
    await rm(join(env.STORAGE_DIR, attachment.asset.storageKey), { force: true });

    const res = await request(app)
      .get(`/api/admin/course/lessons/${lessonId}/files/${attachment.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("FILE_MISSING");
    expect(res.headers["content-disposition"]).toBeUndefined();
    // No Content-Length claiming a size for a body that is an error.
    expect(res.headers["content-type"]).toContain("application/json");
  });

  /**
   * And the length that is sent is the file's, not the row's.
   *
   * They agree in every ordinary case. When they do not, the bytes are the
   * truth: a Content-Length longer than the body leaves the browser waiting
   * for data that never comes.
   */
  it("sends the length that is really on disk", async () => {
    const uploaded = await upload({ name: "notes.pdf", body: PDF });
    expect(uploaded.status).toBe(201);

    const attachment = await prisma.lessonAttachment.findFirstOrThrow({
      select: { id: true, assetId: true },
    });
    // A row that remembers the wrong size.
    await prisma.asset.update({
      where: { id: attachment.assetId },
      data: { sizeBytes: 999_999n },
    });

    const res = await request(app)
      .get(`/api/admin/course/lessons/${lessonId}/files/${attachment.id}`)
      .set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(res.headers["content-length"]).toBe(String(PDF.length));
  });
});

describe("when an upload does not finish", () => {
  /**
   * The browser goes away mid-file. The pipeline tears down, and the
   * half-written file goes with it: no bytes under a real key, no rows, and
   * nothing in the temporary directory either.
   */
  it("leaves no file and no row when the upload is cancelled", async () => {
    const body = randomBytes(4 * 1024 * 1024);

    const call = request(app)
      .post(`/api/admin/course/lessons/${lessonId}/files`)
      .set("Cookie", cookies)
      .set("Content-Type", "application/octet-stream")
      .set("X-File-Name", "cancelled.pdf")
      .set("Content-Length", String(body.length + 9));

    // Start sending, then abort before the body is finished.
    const sending = call.send(Buffer.concat([Buffer.from("%PDF-1.7\n"), body.subarray(0, 1024)]));
    call.abort();

    await sending.catch(() => undefined);
    // Give the server a moment to notice the socket closed.
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(await prisma.asset.count()).toBe(0);
    expect(await prisma.lessonAttachment.count()).toBe(0);
    expect(await storedFiles()).toEqual([]);
    // Including the temporary directory. A `.part` file left here is not
    // harmless: nothing touches it again until a startup sweep a day later,
    // so every cancelled upload would quietly keep its bytes until then.
    expect(await tempFiles()).toEqual([]);
  });

  /**
   * The same cancel over a real socket, which is the one that caught it.
   *
   * Over a real connection the request is destroyed rather than ended, and
   * `pipe` does not pass that on: the stream the bytes were being checked
   * through stayed open, the write it fed never closed, and the half-written
   * file was never torn down. The upload simply stopped existing, with its
   * `.part` file still on disk.
   */
  it("leaves no temporary file when a real connection is cut mid-upload", async () => {
    const body = randomBytes(8 * 1024 * 1024);

    await new Promise<void>((resolve) => {
      const call = httpRequest({
        host: "127.0.0.1",
        port: (server.address() as { port: number }).port,
        method: "POST",
        path: `/api/admin/course/lessons/${lessonId}/files`,
        headers: {
          Cookie: cookies,
          "Content-Type": "application/octet-stream",
          "X-File-Name": "cut-off.pdf",
          "Transfer-Encoding": "chunked",
          Origin: env.CLIENT_ORIGIN,
        },
      });
      call.on("error", () => undefined);

      call.write(Buffer.concat([Buffer.from("%PDF-1.7\n"), body.subarray(0, 64 * 1024)]), () => {
        // Cut it, without ending the body.
        call.destroy();
        resolve();
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(await prisma.asset.count()).toBe(0);
    expect(await prisma.lessonAttachment.count()).toBe(0);
    expect(await storedFiles()).toEqual([]);
    expect(await tempFiles()).toEqual([]);
  });

  it("leaves nothing behind when the lesson goes while the file is arriving", async () => {
    // The rows cannot be written because the lesson has gone; the bytes that
    // did arrive are deleted rather than left orphaned.
    const course = await prisma.course.findFirstOrThrow();
    const module = await createModule(course.id, "Doomed", 60);
    const doomed = await createLesson(module.id, "Doomed", 0);

    await prisma.lesson.delete({ where: { id: doomed.id } });

    const res = await upload({ name: "notes.pdf", body: PDF, lesson: doomed.id });

    expect(res.status).toBe(404);
    expect(await storedFiles()).toEqual([]);
    expect(await prisma.asset.count()).toBe(0);
  });
});

describe("the sweep at startup", () => {
  /**
   * Only files over a day old. A shorter window would race an upload still
   * arriving — 200 MB on a slow connection is minutes — and deleting the
   * temporary file of an upload in flight is a failure with no cause anyone
   * could find.
   */
  it("removes abandoned temporary files, and leaves fresh ones alone", async () => {
    const { writeFile, utimes } = await import("node:fs/promises");
    const dir = join(env.STORAGE_DIR, "tmp");

    const old = join(dir, "abandoned.part");
    const fresh = join(dir, "still-arriving.part");
    await writeFile(old, "half a file");
    await writeFile(fresh, "half a file");

    const longAgo = new Date(Date.now() - TEMP_FILE_TTL_MS - 60_000);
    await utimes(old, longAgo, longAgo);

    const removed = await sweepTempFiles();

    expect(removed).toBe(1);
    const left = await tempFiles();
    expect(left).toContain("still-arriving.part");
    expect(left).not.toContain("abandoned.part");
  });

  it("says nothing and does nothing when there is no storage directory yet", async () => {
    await expect(sweepTempFiles(join(env.STORAGE_DIR, "not-there"))).resolves.toBe(0);
  });
});
