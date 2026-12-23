import type { VideoStatus } from "./course.api";

/**
 * How a lesson's video is described, in one place.
 *
 * Both pages show it, and 8b will add a third screen that does. One function
 * is also what keeps "No video" from drifting into "None" on the page the
 * owner looks at second.
 */
export function describeVideo(status: VideoStatus | null): {
  tone: "ok" | "warn" | "danger" | "muted";
  label: string;
} {
  switch (status) {
    case "READY":
      return { tone: "ok", label: "Ready" };
    case "PROCESSING":
      return { tone: "warn", label: "Processing" };
    case "UPLOADING":
      return { tone: "warn", label: "Uploading" };
    case "FAILED":
      return { tone: "danger", label: "Video failed" };
    default:
      return { tone: "muted", label: "No video" };
  }
}

/** "12:04", or nothing when no video has said how long it is. */
export function duration(seconds: number | null): string {
  if (seconds === null) return "";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes)}:${rest.toString().padStart(2, "0")}`;
}

