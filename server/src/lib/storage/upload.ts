/**
 * Taking a file off a request without ever holding it in memory.
 *
 * The browser sends one file as a raw body, with its name and type in
 * headers rather than in a multipart envelope. That is a deliberate choice
 * over `multipart/form-data`: multipart means a parser, a parser means a
 * dependency, and the only thing the envelope would buy is the ability to
 * send several files and some fields at once — which this screen does not do.
 * One file per request, its name in a header, its bytes in the body.
 *
 * Three rules hold the whole thing up:
 *
 * - **Nothing is buffered.** The request stream goes to disk through a
 *   pipeline. A 200 MB file costs 200 MB of disk and a few kilobytes of
 *   memory, and twenty at once do not take the server down.
 * - **Bytes are counted as they arrive.** `Content-Length` is a claim, and a
 *   sender willing to upload something too large is equally willing to
 *   understate it. The limit is enforced against what actually arrives; the
 *   header is used only to refuse early, as a courtesy.
 * - **The first bytes are read before the rest is kept.** A `.pdf` that does
 *   not begin like a PDF is refused, and the refusal happens while the file
 *   is still arriving rather than after it has all been written.
 */
import type { Readable } from "node:stream";
import { Transform } from "node:stream";
import {
  allowedFor,
  type AllowedType,
  ALLOWED_EXTENSIONS,
  contentMatches,
  MAX_FILE_BYTES,
  SIGNATURE_BYTES,
} from "./file-types.js";
import { AppError } from "../../utils/app-error.js";

export function fileTooLarge(): AppError {
  return new AppError(413, "FILE_TOO_LARGE", "That file is larger than 200 MB.");
}

export function fileTypeRefused(): AppError {
  return new AppError(
    415,
    "FILE_TYPE_REFUSED",
    `That kind of file cannot be attached. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}.`,
  );
}

export function fileContentMismatch(): AppError {
  return new AppError(
    415,
    "FILE_CONTENT_MISMATCH",
    "That file is not really the kind of file its name says it is.",
  );
}

/**
 * The browser went away mid-upload.
 *
 * Nobody is left to read the status — the socket is gone — but it still has
 * to be an error rather than a quiet end, so the storage layer tears the
 * half-written file down instead of renaming it into place. 499 is nginx's
 * number for exactly this, and `AppError` keeps it out of the error log: a
 * person pressing Cancel is not a bug.
 */
export function uploadStopped(): AppError {
  return new AppError(499, "UPLOAD_STOPPED", "The upload stopped before it finished.");
}

export function fileNameMissing(): AppError {
  return new AppError(422, "FILE_NAME_MISSING", "The upload did not say what the file is called.");
}

/**
 * The name the owner's computer gave the file, from the header.
 *
 * Percent-encoded by the client, because a header is bytes and a file called
 * "ملخص الدرس.pdf" is not. Decoded here, then stripped of everything that
 * could make it mean something to a filesystem.
 *
 * **The result never becomes part of a path.** Storage keys are random and
 * minted in `storage.ts`; this string is stored in a column and used in a
 * download header. The cleaning below is therefore not what stops
 * `../../etc/passwd` — the key scheme is — but a second line, and the place
 * where a name that would confuse a browser's Save dialog is made dull.
 */
export function cleanFileName(raw: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Not valid percent-encoding: take it as it came rather than refusing a
    // file over its name.
    decoded = raw;
  }

  // The last segment, in both spellings of a separator. A name that arrives
  // as a path has a path's meaning stripped from it rather than mangled:
  // "../../x.pdf" is a file called x.pdf, which is also what a browser's own
  // Save dialog would make of it.
  const basename = decoded.split(/[/\\]/).pop() ?? "";

  const name = basename
    .normalize("NFC")
    // Control characters, which have no business in a filename and which a
    // terminal or a header would act on. The rule is disabled rather than
    // worked around: matching control characters is exactly the intent here.
    // eslint-disable-next-line no-control-regex
    .replaceAll(/[\u0000-\u001f\u007f]/g, "")
    // Leading dots, so a name cannot become ".." or a hidden file.
    .replace(/^\.+/, "")
    .trim();

  return name.slice(0, 200);
}

export type IncomingFile = {
  name: string;
  type: AllowedType;
};

/**
 * Decides, from the headers alone, whether to read the body at all.
 *
 * Called before a single byte is accepted, so an upload that was never going
 * to be allowed costs one round trip rather than 200 MB of transfer.
 */
export function describeIncoming(headers: {
  name: string | undefined;
  contentLength: number | undefined;
}): IncomingFile {
  const name = cleanFileName(headers.name ?? "");
  if (name.length === 0) throw fileNameMissing();

  const type = allowedFor(name);
  if (!type) throw fileTypeRefused();

  // An honest sender saying it is too big is refused here. A dishonest one is
  // refused by the counter in storage, which is the check that matters.
  if (headers.contentLength !== undefined && headers.contentLength > MAX_FILE_BYTES) {
    throw fileTooLarge();
  }

  return { name, type };
}

/**
 * Wraps the request body in a stream that checks the first bytes.
 *
 * The signature cannot be checked before the body is read — it *is* the start
 * of the body — so it is checked on the way past: the first chunks are held
 * just long enough to see `SIGNATURE_BYTES`, compared, and then released. A
 * mismatch throws into the pipeline, which tears down the write and leaves
 * nothing behind.
 */
export function checkingSignature(source: Readable, type: AllowedType): Readable {
  if (type.signature === null) return source;

  const head: Buffer[] = [];
  let seen = 0;
  let decided = false;

  /*
   * A Transform, and not a PassThrough fed by a `data` listener.
   *
   * That distinction cost an afternoon, so it is written down. Attaching
   * `data` puts the request into flowing mode *immediately* — which is before
   * the storage layer, an async function, has reached its `pipeline` call. So
   * the first chunk arrived, the signature was found to be wrong, and the
   * stream was destroyed with an error nothing was listening for yet: an
   * unhandled 'error' event, which in Node means the process exits. A 415
   * became a dead server.
   *
   * A Transform is pulled rather than pushed. Nothing moves until something
   * downstream reads, backpressure is the stream machinery's business rather
   * than ours, and an error handed to `callback` travels to whoever is
   * consuming it, whenever they arrive.
   */
  const check = new Transform({
    transform(chunk: Buffer, _encoding: BufferEncoding, done: (error?: Error | null, data?: Buffer) => void) {
      if (decided) {
        done(null, chunk);
        return;
      }

      head.push(chunk);
      seen += chunk.length;
      if (seen < SIGNATURE_BYTES) {
        done();
        return;
      }

      decided = true;
      if (!contentMatches(type, Buffer.concat(head))) {
        done(fileContentMismatch());
        return;
      }

      for (const held of head) this.push(held);
      head.length = 0;
      done();
    },

    flush(done: (error?: Error | null) => void) {
      // A file shorter than a signature: judge it on what there is. Three
      // bytes of "PDF" are not a PDF, and an empty file is not anything.
      if (!decided) {
        decided = true;
        if (!contentMatches(type, Buffer.concat(head))) {
          done(fileContentMismatch());
          return;
        }
        for (const held of head) this.push(held);
      }
      done();
    },
  });

  /*
   * Read the rest of the body and throw it away.
   *
   * Deliberately not `source.destroy()`. Destroying the request kills the
   * socket under the response, and the browser sees a connection that hung up
   * rather than the 415 explaining what was wrong with its file. Draining
   * costs at most the 200 MB the upload was capped at anyway, and buys an
   * answer the owner can act on.
   */
  return followed(source, check);
}

/**
 * Pipes a request into a transform and makes the two live and die together.
 *
 * `pipe` alone does neither half of this, and both halves were bugs:
 *
 * **Downstream to upstream.** When the transform refuses — a wrong
 * signature, a chunk over the limit — the request is still arriving. Left
 * alone it fills a socket nobody is reading and the answer never gets out.
 * It is drained rather than destroyed: destroying the request kills the
 * socket under the response, so the browser sees a connection that hung up
 * instead of the 415 explaining what was wrong with its file.
 *
 * **Upstream to downstream.** When the browser goes away the request is
 * destroyed, and `pipe` only unpipes — the transform is left open waiting
 * for bytes that will never come, and whatever it feeds never closes. The
 * upload neither fails nor finishes, and its half-written file sits there
 * until a sweep is willing to touch it. So the end of the request is
 * forwarded by hand.
 */
export function followed(source: Readable, sink: Transform): Readable {
  sink.on("error", () => {
    source.unpipe(sink);
    source.resume();
  });

  const stop = (failure?: Error) => {
    if (!sink.destroyed) sink.destroy(failure ?? uploadStopped());
  };

  source.on("error", stop);
  source.on("aborted", () => {
    stop();
  });
  source.on("close", () => {
    // `close` fires on a healthy request too, after the last byte. Only an
    // early one means the browser left.
    if (!source.readableEnded) stop();
  });

  source.pipe(sink);
  return sink;
}

/**
 * Reads at most `maxBytes` and refuses the rest.
 *
 * Against the bytes that arrive, never against `Content-Length`: a caller
 * willing to send too much is equally willing to understate it.
 */
export function cappedAt(source: Readable, maxBytes: number, failure: () => Error): Readable {
  let seen = 0;

  const limit = new Transform({
    transform(
      piece: Buffer,
      _encoding: BufferEncoding,
      done: (error?: Error | null, data?: Buffer) => void,
    ) {
      seen += piece.length;
      if (seen > maxBytes) {
        done(failure());
        return;
      }
      done(null, piece);
    },
  });

  return followed(source, limit);
}

/**
 * `Content-Disposition` for a download, with a name Arabic survives.
 *
 * Two spellings of the same name, which is what RFC 6266 asks for. `filename`
 * is ASCII and is what an old client will use, so non-ASCII is replaced
 * rather than dropped — a name that becomes empty is worse than one that
 * becomes underscores. `filename*` is UTF-8 percent-encoded and is what every
 * current browser reads, so "ملخص الدرس.pdf" arrives intact.
 *
 * Quotes and backslashes are removed from the ASCII form: a quote in there
 * ends the quoted string early and lets the rest of the name become header
 * syntax.
 */
export function contentDisposition(name: string): string {
  const ascii = name
    .replaceAll(/[^\x20-\x7e]/g, "_")
    .replaceAll(/["\\]/g, "")
    .trim();

  const fallback = ascii.length > 0 ? ascii : "download";
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
