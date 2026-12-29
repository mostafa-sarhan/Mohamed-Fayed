/** What the home page's upload route accepts. */

import { z } from "zod";
import { MEDIA_SLOTS } from "../services/site-media.js";

/**
 * Which part of the page the file is for.
 *
 * In the path rather than the body, because the body *is* the file: there
 * is nowhere else to put it, and the slot has to be known before the first
 * byte is read so an upload that was never going to be allowed costs one
 * round trip rather than the whole file.
 */
export const mediaSlotParams = z.object({ slot: z.enum(MEDIA_SLOTS) });
export type MediaSlotParams = z.infer<typeof mediaSlotParams>;
