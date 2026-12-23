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

/**
 * "12:04", and "1:15:04" rather than "75:04".
 *
 * The hours matter here: a masterclass lesson is routinely over an hour, and
 * "75:04" is a number the reader has to do arithmetic on before it means
 * anything. Minutes are padded only when there is an hour in front of them,
 * which is how every video player writes it.
 */
export function duration(seconds: number | null): string {
  if (seconds === null) return "";

  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;

  const paddedSeconds = rest.toString().padStart(2, "0");
  if (hours === 0) return `${String(minutes)}:${paddedSeconds}`;

  return `${String(hours)}:${minutes.toString().padStart(2, "0")}:${paddedSeconds}`;
}

