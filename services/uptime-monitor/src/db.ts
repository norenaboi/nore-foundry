import { Pool } from "pg";
import { env } from "./env";
import { Monitor, Check } from "./types";

// --- DB Connection -----------------------------------------------------------

export const db = new Pool({
  connectionString: env.DATABASE_URL,
});

// --- DB Init -----------------------------------------------------------------

export async function initDb(): Promise<void> {
  await db.query(`
    -- monitors: one row per URL you want to watch
    CREATE TABLE IF NOT EXISTS monitors (
      id          SERIAL      PRIMARY KEY,
      name        TEXT        NOT NULL,
      url         TEXT        NOT NULL UNIQUE,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- checks: one row per completed ping attempt
    CREATE TABLE IF NOT EXISTS checks (
      id               SERIAL      PRIMARY KEY,
      monitor_id       INTEGER     NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
      status           TEXT        NOT NULL CHECK(status IN ('up', 'down')),
      status_code      INTEGER,
      response_time_ms INTEGER,
      checked_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- Index so fetching the history for a single monitor is fast.
    CREATE INDEX IF NOT EXISTS idx_checks_monitor_id ON checks(monitor_id);
  `);
}

// --- Helpers -----------------------------------------------------------------

/** Map a raw pg row to Monitor, converting timestamptz -> unix epoch (seconds). */
function rowToMonitor(row: any): Monitor {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    created_at: Math.floor(new Date(row.created_at).getTime() / 1000),
  };
}

/** Map a raw pg row to Check, converting timestamptz -> unix epoch (seconds). */
function rowToCheck(row: any): Check {
  return {
    id: row.id,
    monitor_id: row.monitor_id,
    status: row.status,
    status_code: row.status_code ?? null,
    response_time_ms: row.response_time_ms ?? null,
    checked_at: Math.floor(new Date(row.checked_at).getTime() / 1000),
  };
}

// --- Monitors ----------------------------------------------------------------

export async function createMonitor(
  name: string,
  url: string,
): Promise<Monitor> {
  try {
    const { rows } = await db.query<any>(
      `INSERT INTO monitors (name, url)
       VALUES ($1, $2)
       RETURNING *`,
      [name, url],
    );
    return rowToMonitor(rows[0]);
  } catch (err: any) {
    // PostgreSQL unique-violation error code
    if (err?.code === "23505") {
      throw Object.assign(new Error(`A monitor for "${url}" already exists.`), {
        code: "DUPLICATE_URL",
      });
    }
    throw err;
  }
}

export async function editMonitor(
  id: number,
  name?: string,
  url?: string,
): Promise<Monitor> {
  const existing = await getMonitorById(id);
  if (!existing)
    throw Object.assign(new Error("Monitor not found"), { status: 404 });

  const { rows } = await db.query<any>(
    `UPDATE monitors
     SET name = $1, url = $2
     WHERE id = $3
     RETURNING *`,
    [name ?? existing.name, url ?? existing.url, id],
  );
  return rowToMonitor(rows[0]);
}

export async function deleteMonitor(id: number): Promise<boolean> {
  const { rowCount } = await db.query(
    `DELETE FROM monitors WHERE id = $1`,
    [id],
  );
  return (rowCount ?? 0) > 0;
}

export async function getAllMonitors(): Promise<Monitor[]> {
  const { rows } = await db.query<any>(
    `SELECT * FROM monitors ORDER BY created_at DESC`,
  );
  return rows.map(rowToMonitor);
}

export async function getMonitorById(
  id: number,
): Promise<Monitor | undefined> {
  const { rows } = await db.query<any>(
    `SELECT * FROM monitors WHERE id = $1`,
    [id],
  );
  return rows[0] ? rowToMonitor(rows[0]) : undefined;
}

// --- Checks ------------------------------------------------------------------

export async function recordCheck(
  monitor_id: number,
  status: "up" | "down",
  status_code: number | null,
  response_time_ms: number | null,
): Promise<void> {
  await db.query(
    `INSERT INTO checks (monitor_id, status, status_code, response_time_ms)
     VALUES ($1, $2, $3, $4)`,
    [monitor_id, status, status_code, response_time_ms],
  );
}

export async function getAllChecks(monitor_id: number): Promise<Check[]> {
  const { rows } = await db.query<any>(
    `SELECT * FROM checks WHERE monitor_id = $1`,
    [monitor_id],
  );
  return rows.map(rowToCheck);
}
