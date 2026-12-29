/**
 * Sending one file to the home page, with a bar that moves.
 *
 * `XMLHttpRequest` rather than `fetch`, and for exactly one reason: fetch
 * cannot report how much of a request body has gone. For a 40 kB logo that
 * would not matter; for a film it is the difference between a page that is
 * working and a page that has frozen. The streaming-request half of fetch
 * would do it, and is not in Safari.
 *
 * The body is the file's bytes and nothing else — no multipart envelope —
 * because the server reads the request as a stream straight to disk. The
 * name travels in a header, percent-encoded, since a header is bytes and
 * the owner's files are very often named in Arabic.
 */

import { getSiteForEditing } from "./site.api";

export type UploadSlot = "film" | "trailer" | "poster" | "photo" | "logo";

export type UploadResult = {
  assetId: string;
  /**
   * READY for a picture, which is finished the moment it is on the disk;
   * PROCESSING for a film the server is still turning into a loop.
   */
  status: "READY" | "PROCESSING";
  /** Null while a film is being prepared: there is nothing to show yet. */
  src: string | null;
};

export type UploadHandle = {
  /** Resolves with the asset, or rejects with an `UploadFailed`. */
  done: Promise<UploadResult>;
  /** Stops it. The promise rejects with `cancelled: true`. */
  cancel: () => void;
};

export class UploadFailed extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** True when the owner stopped it, which is not a failure to report. */
    readonly cancelled = false,
  ) {
    super(message);
    this.name = "UploadFailed";
  }
}

/** What the server says when it refuses. */
type Refusal = { error?: { message?: string } };

export function uploadMedia(
  slot: UploadSlot,
  file: File,
  onProgress: (fraction: number) => void,
): UploadHandle {
  const request = new XMLHttpRequest();
  let stopped = false;

  const done = new Promise<UploadResult>((resolve, reject) => {
    request.open("POST", `/api/admin/site/media/${slot}`);
    // The owner's cookies, as every other admin call sends them.
    request.withCredentials = true;
    request.setRequestHeader("Accept", "application/json");
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.setRequestHeader("X-File-Name", encodeURIComponent(file.name));

    request.upload.addEventListener("progress", (event) => {
      // `lengthComputable` is false for a stream of unknown size; there is
      // nothing honest to show then, so the bar is left where it was.
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    });

    request.addEventListener("load", () => {
      if (request.status >= 200 && request.status < 300) {
        try {
          resolve(JSON.parse(request.responseText) as UploadResult);
        } catch {
          reject(new UploadFailed("The server's answer could not be read.", request.status));
        }
        return;
      }

      /*
       * The server's own sentence, when it gave one.
       *
       * These are written for the owner — "Choose a picture: PNG, JPEG or
       * WebP" — and are far more use than anything this file could invent,
       * because only the server knows which of several rules was broken.
       */
      let message = "";
      try {
        message = (JSON.parse(request.responseText) as Refusal).error?.message ?? "";
      } catch {
        message = "";
      }
      reject(new UploadFailed(message, request.status));
    });

    request.addEventListener("error", () => {
      // A network failure gives no status and no body at all.
      reject(new UploadFailed("", 0));
    });

    request.addEventListener("abort", () => {
      reject(new UploadFailed("", 0, true));
    });

    /*
     * A small request first, through the client that renews a sign-in that
     * has run out. This one cannot do that itself, and an owner who left the
     * page open over lunch would otherwise have his film refused.
     */
    void getSiteForEditing()
      .catch(() => undefined)
      .then(() => {
        if (stopped) reject(new UploadFailed("", 0, true));
        else request.send(file);
      });
  });

  return {
    done,
    cancel: () => {
      stopped = true;
      request.abort();
    },
  };
}
