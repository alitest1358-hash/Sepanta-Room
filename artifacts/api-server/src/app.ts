import express, { type Express } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import router from "./routes";
import { logger } from "./lib/logger";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";

const app: Express = express();
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url
            ?.split("?")[0]
            .replace(/(\/guest\/orders\/)[^/]+/, "$1[redacted]"),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

// Simple in-memory limit for guest submissions, per room token.
const hits = new Map<string, { n: number; until: number }>();
app.post(["/api/orders", "/api/service-requests", "/api/feedback"], (req, res, next) => {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const key = String(req.body?.roomToken ?? req.ip);
  const hit = hits.get(key);
  if (!hit || hit.until < now) hits.set(key, { n: 1, until: now + 60_000 });
  else if (++hit.n > 15) {
    res.status(429).json({ error: "Too many requests. Please wait a minute." });
    return;
  }
  next();
});

app.use("/api", router);

/**
 * Menu photos live in artifacts/sepanta-hotel/public/menu and are stored in
 * the DB as root-relative paths (e.g. /menu/sepanta-breakfast.jpg). On Replit
 * the platform router served those files next to the web app; when running
 * elsewhere (docker, local dev, any single-origin deploy) Express has to serve
 * them itself so the absolute URLs the API hands out actually resolve.
 * Override the lookup location with MENU_IMAGES_DIR if needed.
 */
const artifactsRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const menuImagesDir =
  process.env.MENU_IMAGES_DIR?.trim() ||
  path.join(artifactsRoot, "sepanta-hotel/public/menu");
app.use("/menu", express.static(menuImagesDir, { maxAge: "7d" }));

export default app;
