import express, { Request, Response, NextFunction } from "express";
import path from "path";
import cors from "cors";
import { env } from "./env";
import {
  rateLimiter,
  requireRole,
  verifyJWT,
} from "./jwt";
import { autoDeployRouter, webhookRouter, autoDeployStatic, initAutoDeployDb } from "@nore-foundry/auto-deploy";
import { uptimeRouter, uptimeStatic, initUptimeDb } from "@nore-foundry/uptime-monitor";
import { logManagerRouter, logManagerStatic } from "@nore-foundry/log-manager";
import { secretManagerRouter, secretManagerStatic } from "@nore-foundry/secret-manager";
import { loginRouter } from "./auth";
import { mainRouter } from "./router";
import { initDb } from "./user_db";

const app = express();
const PORT: number = parseInt(env.PORT || "3000", 10);

app.use(cors());

const SERVICE_ROOT = path.resolve(__dirname, "..").endsWith("dist")
  ? path.resolve(__dirname, "../..")
  : path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(SERVICE_ROOT, "dist", "public");
const mainStatic = express.static(PUBLIC_DIR);

app.use(
  "/webhook",
  webhookRouter,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
);
app.use(express.json());

app.use(
  loginRouter,
);

app.use(
  verifyJWT,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
  mainStatic,
  mainRouter,
);
app.use(
  "/auto-deploy",
  verifyJWT,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
  autoDeployStatic,
  autoDeployRouter,
);
app.use(
  "/uptime",
  verifyJWT,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
  uptimeStatic,
  uptimeRouter,
);
app.use(
  "/logs",
  verifyJWT,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
  logManagerStatic,
  logManagerRouter,
);
app.use(
  "/secrets",
  verifyJWT,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
  secretManagerStatic,
  secretManagerRouter,
);

app.get("*path", (_req: Request, res: Response) => {
  res.sendFile(path.join(__dirname, "..", "public", "404.html"));
});

app.use(
  (
    err: Error & { status?: number },
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    console.error("[Error]", err);
    res.status(err.status || 500).json({
      error: err.message || "Internal server error",
    });
  },
);

export { app };

async function start(): Promise<void> {
  try {
    console.log("[Server] Initializing user database...");
    await initDb();
    console.log("[Server] Initializing uptime database...");
    await initUptimeDb();
    console.log("[Server] Initializing auto-deploy database...");
    await initAutoDeployDb();
    console.log("[Server] Starting Express server...");
    app.listen(PORT, () => {
      console.log(`[Server] Running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("[Fatal] Failed to start server:", err);
    process.exit(1);
  }
}

start();
