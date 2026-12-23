/**
 * What may be uploaded as a lesson file, and how that is decided.
 *
 * Two checks, and both are needed.
 *
 * **The extension** decides what the file claims to be. It is also what a
 * browser and an operating system will go by when the student saves it, so a
 * list of allowed extensions is a list of what can be downloaded later.
 *
 * **The first bytes** decide what it actually is, for the formats that have a
 * signature worth reading. Without this, `payload.pdf` is whatever anybody
 * wants it to be. With it, the two have to agree.
 *
 * What is deliberately absent is as important as what is here. **No SVG**: it
 * is a document that can carry script, and a browser shown one from this site
 * runs that script as this site. **No HTML** for the same reason. **Nothing
 * executable**, in any of the forms an operating system will run. The
 * download endpoint sets `Content-Disposition: attachment` and `nosniff` as
 * well, so these three defences have to fail together before anything runs.
 */

export type AllowedType = {
  /** Lower-case, no dot. */
  extension: string;
  /** What the download is served as. */
  mimeType: string;
  /**
   * How the real bytes are recognised, when the format has a signature.
   *
   * `null` means the format has none worth checking — a .txt or .csv file is
   * any bytes at all, and inventing a rule for them would refuse honest
   * files while stopping nothing.
   */
  signature: ((head: Buffer) => boolean) | null;
};

/** `PK\x03\x04`, and the two forms a zip takes when it is empty or spanned. */
function isZip(head: Buffer): boolean {
  if (head.length < 4) return false;
  if (head[0] !== 0x50 || head[1] !== 0x4b) return false;
  const third = head[2];
  const fourth = head[3];
  return (
    (third === 0x03 && fourth === 0x04) ||
    (third === 0x05 && fourth === 0x06) ||
    (third === 0x07 && fourth === 0x08)
  );
}

function startsWith(head: Buffer, bytes: number[]): boolean {
  if (head.length < bytes.length) return false;
  return bytes.every((byte, index) => head[index] === byte);
}

/** The modern Office formats are zip containers; so is .zip itself. */
const OFFICE: AllowedType["signature"] = isZip;

export const ALLOWED_TYPES: readonly AllowedType[] = [
  { extension: "pdf", mimeType: "application/pdf", signature: (h) => startsWith(h, [0x25, 0x50, 0x44, 0x46]) },
  { extension: "zip", mimeType: "application/zip", signature: isZip },
  {
    extension: "docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    signature: OFFICE,
  },
  {
    extension: "xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    signature: OFFICE,
  },
  {
    extension: "pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    signature: OFFICE,
  },
  // Text and CSV are any bytes. A signature rule here would refuse honest
  // files — a CSV that happens to start with "PK" is still a CSV — while
  // stopping nothing, because the danger in a .txt is not its first four
  // bytes.
  { extension: "txt", mimeType: "text/plain; charset=utf-8", signature: null },
  { extension: "csv", mimeType: "text/csv; charset=utf-8", signature: null },
  { extension: "png", mimeType: "image/png", signature: (h) => startsWith(h, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { extension: "jpg", mimeType: "image/jpeg", signature: (h) => startsWith(h, [0xff, 0xd8, 0xff]) },
  {
    extension: "webp",
    // RIFF....WEBP
    mimeType: "image/webp",
    signature: (h) =>
      h.length >= 12 && h.subarray(0, 4).toString("ascii") === "RIFF" && h.subarray(8, 12).toString("ascii") === "WEBP",
  },
] as const;

/** Enough bytes for every signature above; the longest needs twelve. */
export const SIGNATURE_BYTES = 16;

export const MAX_FILE_BYTES = 200 * 1024 * 1024;
export const MAX_FILES_PER_LESSON = 20;

/** The extension of a name, lower-cased and without its dot. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return "";
  return name.slice(dot + 1).toLowerCase();
}

export function allowedFor(name: string): AllowedType | null {
  const extension = extensionOf(name);
  // .jpeg is the same format under a second spelling, and refusing it would
  // be a rule about typing rather than about safety.
  const wanted = extension === "jpeg" ? "jpg" : extension;
  return ALLOWED_TYPES.find((type) => type.extension === wanted) ?? null;
}

/** Do the first bytes agree with what the name claims? */
export function contentMatches(type: AllowedType, head: Buffer): boolean {
  return type.signature === null || type.signature(head);
}

/** The list a message can show, in the order the design lists them. */
export const ALLOWED_EXTENSIONS = ALLOWED_TYPES.map((type) => type.extension);
