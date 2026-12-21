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
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

// After the body parser, so a rejected request has still been read, and before
// the routes, so no handler runs for a cross-site write.
app.use(originCheck);

app.use("/api", apiRoutes);

app.use(notFound);
app.use(errorHandler);
