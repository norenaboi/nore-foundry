import express, { Router, Request, Response } from "express";
import {
  MonitorData,
  CheckStatus,
  HistorySlot,
} from "./types";
import * as db from "./db";
import path from "path";
import { initChecks } from "./backend";
export const uptimeRouter = Router();
export const uptimeStatic = express.static(path.join(__dirname, "..", "public"));

export async function initUptimeDb() {
  await db.initDb();
  initChecks();
}

// ── Status cache ──────────────────────────────────────────────────────────────

interface StatusCache {
  data: MonitorData[];
  cachedAt: number;
}

let statusCache: StatusCache | null = null;
const CACHE_TTL = 60_000; // 60 seconds

function invalidateStatusCache(): void {
  statusCache = null;
}

// ── generateHistory ───────────────────────────────────────────────────────────

function generateHistory(
  totalChecks: number,
  checks: CheckStatus[],
): HistorySlot[] {
  const SLOTS = 168;
  const slots: HistorySlot[] = [];

  for (let i = 0; i < SLOTS; i++) {
    const timesAgo = SLOTS - 1 - i;

    let check: CheckStatus;
    let status: "up" | "down" | "unknown";
    let time: Date | null;
    if (timesAgo >= totalChecks) {
      status = "unknown";
      time = null;
    } else {
      check = checks[checks.length - 1 - timesAgo];
      status = check.status;
      time = check.time != null ? new Date(check.time * 1000) : null;
    }

    slots.push({ time, status });
  }

  return slots;
}

uptimeRouter.get("/", (req: Request, res: Response) => {
  return res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

uptimeRouter.get("/api/status", async (req: Request, res: Response) => {
  const now = Date.now();
  if (statusCache && now - statusCache.cachedAt < CACHE_TTL) {
    return res.json(statusCache.data);
  }

  const monitors = await db.getAllMonitors();
  const data: MonitorData[] = await Promise.all(
    monitors.map(async (monitor) => {
      const checks = await db.getAllChecks(monitor.id);
    const total = checks.length;
    const statuses: CheckStatus[] = checks.map((c) => ({
      status: c.status,
      time: c.checked_at,
    }));

      return {
        id: monitor.id,
        name: monitor.name,
        url: monitor.url,
        createdAt: monitor.created_at,
        lastCheck: statuses[total - 1],
        totalChecks: total,
        history: generateHistory(total, statuses),
      };
    }),
  );

  statusCache = { data, cachedAt: now };
  return res.json(data);
});

uptimeRouter.get("/api/monitors", async (req: Request, res: Response) => {
  return res.json(await db.getAllMonitors());
});

uptimeRouter.get(
  "/api/monitor/:id",
  async (req: Request, res: Response) => {
    const monitor = await db.getMonitorById(Number(req.params.id));
    return monitor ? res.json(monitor) : res.sendStatus(404);
  },
);

uptimeRouter.put(
  "/api/monitor/:id",
  async (req: Request, res: Response) => {
    const monitor = await db.editMonitor(
      Number(req.params.id),
      req.body.name,
      req.body.url,
    );
    invalidateStatusCache();
    return monitor ? res.json(monitor) : res.sendStatus(404);
  },
);

uptimeRouter.post("/api/monitor", async (req: Request, res: Response) => {
  try {
    const monitor = await db.createMonitor(req.body.name, req.body.url);
    invalidateStatusCache();
    return monitor ? res.json(monitor) : res.sendStatus(400);
  } catch (err: any) {
    if (err?.code === "DUPLICATE_URL") {
      return res.status(409).json({ error: err.message });
    }
    throw err;
  }
});

uptimeRouter.delete(
  "/api/monitor/:id",
  async (req: Request, res: Response) => {
    const deleted = await db.deleteMonitor(Number(req.params.id));
    invalidateStatusCache();
    return deleted ? res.sendStatus(204) : res.sendStatus(404);
  },
);

uptimeRouter.get(
  "/api/checks/:id",
  async (req: Request, res: Response) => {
    return res.json(await db.getAllChecks(Number(req.params.id)));
  },
);
