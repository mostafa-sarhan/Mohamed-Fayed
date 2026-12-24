/** The shapes the site routes parse into. */
import type { z } from "zod";
import type { saveSettingsSchema, saveSiteSchema } from "./site.schema.js";

export type SaveSiteInput = z.infer<typeof saveSiteSchema>;
export type SaveSettingsInput = z.infer<typeof saveSettingsSchema>;
