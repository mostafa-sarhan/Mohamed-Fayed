import { adminRequest } from "./admin.api";

/**
 * The lesson video endpoints.
 *
 * Mirrors the server's shapes rather than inventing its own: when the two
 * disagree the page shows something subtly wrong rather than failing, which
 * is the hardest kind of bug to find in a card that is mostly status text.
 */

export type VideoStatus = "UPLOADING" | "PROCESSING" | "READY" | "FAILED";

export type UploadInProgress = {
  originalName: string;
  totalBytes: number;
  receivedBytes: number;
  lastModifiedMs: number | null;
  expiresAt: string;
};

export type VideoState = {
  status: VideoStatus | null;
  percent: number | null;
  /**
   * How long the encode now running has been going, in seconds, or null.
   *
   * With `percent`, this is what "about twenty minutes left" is made of. A
   * duration rather than the moment it started: a start time would have to
   * be subtracted from *this* machine's clock, and a laptop a few minutes
   * out would report progress that had not happened. The server measures its
   * own elapsed time and this end only divides.
   */
  preparingSeconds: number | null;
  originalName: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  sizeBytes: number | null;
  variants: string[];
  hasPoster: boolean;
  /**
   * There is a finished video that can be watched right now.
   *
   * Not the same question as `status`: during a replacement the status
   * describes what is being prepared and this describes what is still being
   * served, and both answers are true at once.
   */
  playable: boolean;
  reason: string | null;
  upload: UploadInProgress | null;
};

export type StartedUpload = {
  uploadId: string;
  receivedBytes: number;
  chunkBytes: number;
  expiresAt: string;
};

export type ChunkResult = {
  receivedBytes: number;
  totalBytes: number;
  complete: boolean;
};

const base = (lessonId: string) =>
  `/course/lessons/${encodeURIComponent(lessonId)}/video`;

export function getVideo(lessonId: string, signal?: AbortSignal): Promise<VideoState> {
  return adminRequest<VideoState>(base(lessonId), signal === undefined ? {} : { signal });
}

export function startVideoUpload(
  lessonId: string,
  file: { name: string; size: number; lastModified: number },
): Promise<StartedUpload> {
  return adminRequest<StartedUpload>(`${base(lessonId)}/start`, {
    method: "POST",
    body: { fileName: file.name, sizeBytes: file.size, lastModifiedMs: file.lastModified },
  });
}

export function getUploadStatus(lessonId: string): Promise<{
  upload: UploadInProgress | null;
  chunkBytes: number;
  status: VideoStatus | null;
  percent: number | null;
}> {
  return adminRequest(`${base(lessonId)}/status`);
}

export function cancelVideo(lessonId: string): Promise<{ cancelled: boolean }> {
  return adminRequest(base(lessonId), { method: "DELETE" });
}

export function removeVideo(lessonId: string): Promise<{ removed: boolean }> {
  return adminRequest(`${base(lessonId)}/ready`, { method: "DELETE" });
}

/** The master playlist, for the player. */
export function playlistHref(lessonId: string): string {
  return `/api/admin${base(lessonId)}/media/master.m3u8`;
}

export function posterHref(lessonId: string): string {
  return `/api/admin${base(lessonId)}/poster`;
}

/** What the file picker offers, and what the server will take. */
export const VIDEO_EXTENSIONS = ["mp4", "mov", "m4v", "webm", "mkv"] as const;

export const VIDEO_ACCEPT = VIDEO_EXTENSIONS.map((extension) => `.${extension}`).join(",");
