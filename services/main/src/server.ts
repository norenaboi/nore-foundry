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
app.use(express.static(PUBLIC_DIR));

app.use(
  "/webhook",
  webhookRouter,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
);
// Declaring json after webhook for raw body parsing
app.use(express.json());

app.use(
  loginRouter,
  rateLimiter({ maxAttempts: 10, windowSeconds: 60 }),
);
app.use(
  verifyJWT,
  mainRouter,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
);
app.use(
  "/auto-deploy",
  verifyJWT,
  autoDeployStatic,
  autoDeployRouter,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
);
app.use(
  "/uptime",
  verifyJWT,
  uptimeStatic,
  uptimeRouter,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
);
app.use(
  "/logs",
  verifyJWT,
  logManagerStatic,
  logManagerRouter,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
);
app.use(
  "/secrets",
  verifyJWT,
  secretManagerStatic,
  secretManagerRouter,
  rateLimiter({ maxAttempts: 100, windowSeconds: 60 }),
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
    await initDb();
    await initUptimeDb();
    await initAutoDeployDb();
    app.listen(PORT, () => {
      console.log(`[Server] Running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("[Fatal] Failed to start server:", err);
    process.exit(1);
  }
}

start();
