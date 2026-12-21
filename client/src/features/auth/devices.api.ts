import { ApiError, apiRequest } from "../../lib/api";
import type { DeviceEntry, DeviceSummary } from "./devices.types";
import type { User } from "./auth.types";

export function getDevices(): Promise<DeviceEntry[]> {
  return apiRequest<DeviceEntry[]>("/auth/devices");
}

export function deleteDevice(id: string): Promise<void> {
  return apiRequest<void>(`/auth/devices/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/**
 * Trades the chosen device for this one. Answers like any other sign-in, so
 * the caller treats it as one.
 */
export function postResolveDevice(sessionId: string): Promise<User> {
  return apiRequest<User>("/auth/devices/resolve", { method: "POST", body: { sessionId } });
}

/* -- reading what a refusal carried --------------------------------------- */

function isDevice(value: unknown): value is DeviceSummary {
  if (typeof value !== "object" || value === null) return false;
  const { id, label, lastSeenAt } = value as Record<string, unknown>;
  return typeof id === "string" && typeof label === "string" && typeof lastSeenAt === "string";
}

/**
 * The devices a 409 named, or an empty list.
 *
 * Checked field by field rather than trusted: this is the one place a server
 * response is rendered as data rather than reacted to as a code, and a shape
 * that drifted would otherwise show up as blank cards.
 */
export function devicesFrom(error: unknown): DeviceSummary[] {
  if (!(error instanceof ApiError)) return [];
  const devices = error.details["devices"];
  return Array.isArray(devices) ? devices.filter(isDevice) : [];
}

/** When a cooldown lifts, or null if the server did not say. */
export function retryAtFrom(error: unknown): Date | null {
  if (!(error instanceof ApiError)) return null;
  const retryAt = error.details["retryAt"];
  if (typeof retryAt !== "string") return null;
  const date = new Date(retryAt);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isDeviceLimit(error: unknown): boolean {
  return error instanceof ApiError && error.code === "DEVICE_LIMIT";
}
