import { z } from "zod";

/** The device whose session is being given up, by session id. */
export const resolveDeviceSchema = z.strictObject({
  sessionId: z.string().min(1, "Choose a device to sign out.").max(64),
});

export type ResolveDeviceInput = z.infer<typeof resolveDeviceSchema>;

export const deviceIdParamSchema = z.object({
  id: z.string().min(1).max(64),
});

export type DeviceIdParams = z.infer<typeof deviceIdParamSchema>;
