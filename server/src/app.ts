import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { warnAboutProxyTrust } from "./config/proxy.js";
import { errorHandler } from "./middlewares/error-handler.js";
import { notFound } from "./middlewares/not-found.js";
import { originCheck } from "./middlewares/origin-check.js";
import { apiRoutes } from "./routes.js";
import { webhookRoutes } from "./modules/webhooks/webhooks.routes.js";

export const app = express();

// Decides what req.ip is, and so what the rate limiters count. Left false
// unless a proxy really is in front: trusting X-Forwarded-For blindly lets a
// caller claim any address it likes and walk around every limit. Getting it
// wrong in either direction is quiet, so production says so out loud.
app.set("trust proxy", env.TRUST_PROXY);
warnAboutProxyTrust();

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
/*
 * ═══════════════════════════════════════════════════════════════════════════
 *   THE WEBHOOK IS MOUNTED HERE, BEFORE THE JSON PARSER, ON PURPOSE.
 *
 *   XPay signs the raw bytes of the body. Once `express.json()` below has
 *   parsed them they are gone — and re-serialising the object produces
 *   different bytes, so the signature could never match again. There is no
 *   way to recover them afterwards, which is why this line is above that one
 *   and must stay there.
 *
 *   It is also above `originCheck`, deliberately. That guard stops a
 *   cross-site write from somebody's browser; this caller is a server in
 *   another country with no Origin header and no cookie, and its signature is
 *   a far stronger proof than an origin header ever was. Leaving it inside
 *   the check would refuse every genuine delivery.
 *
 *   The route brings its own raw-body parser, its own 64 kB limit and its own
 *   rate limit. See modules/webhooks/webhooks.routes.ts.
 * ═══════════════════════════════════════════════════════════════════════════
 */
app.use("/api/webhooks", webhookRoutes);

app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

// After the body parser, so a rejected request has still been read, and before
// the routes, so no handler runs for a cross-site write.
app.use(originCheck);

app.use("/api", apiRoutes);

app.use(notFound);
app.use(errorHandler);
