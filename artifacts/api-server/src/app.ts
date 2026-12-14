import express, { type Express } from "express";
import path from "node:path";
import cors from "cors";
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
// Same-origin by default (upstream removed the open CORS above). Only mount a
// CORS layer when the frontend really lives on another origin.
const corsOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter((origin) => origin.length > 0);
if (corsOrigins.length > 0) {
  app.use(cors({ credentials: true, origin: corsOrigins }));
}
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

/**
 * Local demo mode (LOCAL_ADMIN_DEMO=1, non-production only): staff auth is
 * bypassed for loopback requests, so Clerk must NOT be mounted — otherwise
 * every request 500s on a missing secret key before it reaches a route.
 */
const localDemoMode =
  process.env.LOCAL_ADMIN_DEMO === "1" && process.env.NODE_ENV !== "production";

if (!localDemoMode) {
  app.use(
    clerkMiddleware((req) => ({
      publishableKey: publishableKeyFromHost(
        getClerkProxyHost(req) ?? "",
        process.env.CLERK_PUBLISHABLE_KEY,
      ),
    })),
  );
}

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

/** Never leak HTML stack traces; log server-side and answer in JSON. */
app.use(
  (
    error: unknown,
    req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ): void => {
    req.log?.error({ err: error }, "Unhandled request error");
    if (res.headersSent) return;
    res.status(500).json({ error: "Something went wrong. Please try again." });
  },
);

export default app;
