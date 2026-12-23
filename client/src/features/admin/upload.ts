import { ApiError } from "../../lib/http";
import { adminRequest } from "./admin.api";
import type { LessonDetail } from "./course.api";

/**
 * Uploading one lesson file.
 *
 * `XMLHttpRequest`, not `fetch`, and that is not nostalgia: fetch still has no
 * way to report how much of a request body has been sent. A 200 MB file over
 * a phone connection with no progress bar is indistinguishable from a page
 * that has frozen, so the owner cancels and tries again — which is the one
 * thing that makes it worse.
 *
 * The body is the file itself, raw, with the name in a header. No
 * `multipart/form-data`: the server writes the request stream straight to
 * disk, and a multipart body would mean a parser in front of it holding the
 * boundaries — and, in the usual implementations, the file.
 */

export const MAX_FILE_BYTES = 200 * 1024 * 1024;
export const MAX_FILES_PER_LESSON = 20;

/** What the server will take. Also what the file picker offers. */
export const ALLOWED_EXTENSIONS = [
  "pdf",
  "zip",
  "docx",
  "xlsx",
  "pptx",
  "txt",
  "csv",
  "png",
  "jpg",
  "jpeg",
  "webp",
] as const;

export const ACCEPT_ATTRIBUTE = ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(",");

export type UploadHandle = {
  /** Resolves with the lesson as it now is, files included. */
  done: Promise<LessonDetail>;
  /** Stops it. `done` rejects with an ApiError whose code is CANCELLED. */
  cancel: () => void;
};

export const UPLOAD_CANCELLED = "CANCELLED";

export function uploadLessonFile(
  lessonId: string,
  file: File,
  onProgress: (fraction: number) => void,
): UploadHandle {
  let cancelled = false;
  let request: XMLHttpRequest | null = null;

  const send = (): Promise<LessonDetail> =>
    new Promise<LessonDetail>((resolve, reject) => {
      if (cancelled) {
        reject(new ApiError(0, UPLOAD_CANCELLED, "The upload was cancelled."));
        return;
      }

      const xhr = new XMLHttpRequest();
      request = xhr;

      xhr.open("POST", `/api/admin/course/lessons/${encodeURIComponent(lessonId)}/files`);
      xhr.withCredentials = true;
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      /*
       * Percent-encoded, because a header is bytes and a lesson file is
       * routinely called "ملخص الدرس.pdf". The server decodes it; anything
       * outside Latin-1 put in a header raw is either mangled or refused
       * outright by the browser.
       */
      xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));

      xhr.upload.addEventListener("progress", (event) => {
        if (event.lengthComputable) onProgress(event.loaded / event.total);
      });

      xhr.addEventListener("load", () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText) as LessonDetail);
          return;
        }
        reject(errorFromXhr(xhr));
      });

      xhr.addEventListener("error", () => {
        reject(new ApiError(0, "NETWORK", "The upload could not be sent."));
      });

      xhr.addEventListener("abort", () => {
        reject(new ApiError(0, UPLOAD_CANCELLED, "The upload was cancelled."));
      });

      xhr.send(file);
    });

  /*
   * One retry, after a refresh, and only for an expired session.
   *
   * The owner's access token lasts fifteen minutes. A big file can easily be
   * started on a token with two minutes left, and the alternative to this is
   * the owner watching a bar reach 100% and then being told to sign in. The
   * token is only checked when the request arrives, so a fresh one means the
   * retry will not hit the same wall however long the upload itself takes.
   */
  const withRetry = async (): Promise<LessonDetail> => {
    try {
      return await send();
    } catch (failure) {
      const lapsed =
        failure instanceof ApiError &&
        failure.status === 401 &&
        failure.code === "UNAUTHENTICATED";

      if (!lapsed || cancelled) throw failure;

      await adminRequest<{ ok: true }>("/auth/refresh", { method: "POST" });
      return await send();
    }
  };

  return {
    done: withRetry(),
    cancel: () => {
      cancelled = true;
      request?.abort();
    },
  };
}

function errorFromXhr(xhr: XMLHttpRequest): ApiError {
  type ErrorBody = { error?: { code?: unknown; message?: unknown } };

  let body: ErrorBody | null = null;
  try {
    body = JSON.parse(xhr.responseText) as ErrorBody;
  } catch {
    /* a proxy's error page, or nothing at all */
  }

  const code = typeof body?.error?.code === "string" ? body.error.code : "UNKNOWN";
  const message = typeof body?.error?.message === "string" ? body.error.message : xhr.statusText;

  return new ApiError(xhr.status, code, message);
}

/**
 * Why an upload was refused, in words for the owner.
 *
 * The server's own sentences are for logs. These name the rule that was
 * broken, because "that didn't work" leaves the owner to guess between a file
 * that is too big, a kind that is not allowed, and a lesson that is full.
 */
export function describeUploadFailure(failure: unknown, fileName: string): string {
  if (!(failure instanceof ApiError)) return `${fileName} could not be uploaded.`;

  switch (failure.code) {
    case "FILE_TOO_LARGE":
      return `${fileName} is over 200 MB, which is the largest a file can be.`;
    case "FILE_TYPE_REFUSED":
      return `${fileName} isn’t a kind of file students can be given. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}.`;
    case "FILE_CONTENT_MISMATCH":
      return `${fileName} isn’t really the kind of file its name says it is.`;
    case "TOO_MANY_FILES":
      return `This lesson already has ${String(MAX_FILES_PER_LESSON)} files, which is the most it can have.`;
    case "FILE_NAME_MISSING":
      return "That file has no name the server could read.";
    case "LESSON_NOT_FOUND":
      return "This lesson is no longer there, so the file wasn’t saved.";
    case UPLOAD_CANCELLED:
      return `${fileName} was cancelled.`;
    default:
      return failure.isUnreachable
        ? `${fileName} couldn’t be uploaded — the server didn’t answer.`
        : `${fileName} could not be uploaded.`;
  }
}

/** "2.4 MB", for a file list. */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
