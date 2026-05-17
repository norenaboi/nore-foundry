import { Pool } from "pg";
import bcrypt from "bcrypt";
import { env } from "./env";
import { User, Login, Audit, App } from "./types";

// --- DB Connection -----------------------------------------------------------

export const db = new Pool({
  connectionString: env.DATABASE_URL,
});

// --- DB Init -----------------------------------------------------------------

export async function initDb(): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id         SERIAL PRIMARY KEY,
      username   TEXT    NOT NULL UNIQUE,
      password   TEXT    NOT NULL,
      role       TEXT    NOT NULL DEFAULT 'user',
      created_at BIGINT  NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
    );

    -- Add role column to existing tables that predate this migration
    ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';

    CREATE TABLE IF NOT EXISTS logins (
      id               SERIAL PRIMARY KEY,
      user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      username         TEXT    NOT NULL,
      login_at         BIGINT  NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
    );

    CREATE TABLE IF NOT EXISTS audits (
      id               SERIAL PRIMARY KEY,
      user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      username         TEXT    NOT NULL,
      action           TEXT    NOT NULL,
      timestamp        BIGINT  NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
    );

    CREATE TABLE IF NOT EXISTS apps (
      id                        SERIAL PRIMARY KEY,
      name                      TEXT    NOT NULL UNIQUE,
      description               TEXT    NOT NULL,
      path                      TEXT    NOT NULL,
      github_url                TEXT,
      branch                    TEXT,
      custom_health_check_point TEXT,
      deploy_mode               TEXT    NOT NULL,
      deploy_config             JSONB   NOT NULL,
      created_at                BIGINT  NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
    );

    CREATE INDEX IF NOT EXISTS idx_logins_user_id ON logins(user_id);
    CREATE INDEX IF NOT EXISTS idx_audits_user_id ON audits(user_id);
    CREATE INDEX IF NOT EXISTS idx_audits_timestamp ON audits(timestamp);
    CREATE INDEX IF NOT EXISTS idx_apps_name ON apps(name);
  `);

  await seedAdminUser();
}

async function seedAdminUser(): Promise<void> {
  const password = env.PASSWORD;
  if (!password) {
    console.warn("[DB] WARNING: PASSWORD env var is not set — skipping admin seed.");
    return;
  }

  const existing = await getUserByUsername("admin");
  if (existing) {
    return; // Admin already exists, nothing to do.
  }

  const hash = await bcrypt.hash(password, 12);
  await db.query(
    `INSERT INTO users (username, password, role) VALUES ($1, $2, $3)`,
    ["admin", hash, "admin"],
  );
  console.log("[DB] Admin user seeded.");
}

// --- User Helpers ------------------------------------------------------------

export async function createUser(
  username: string,
  password: string,
  role: string = "user",
): Promise<User> {
  try {
    const result = await db.query<User>(
      `INSERT INTO users (username, password, role) VALUES ($1, $2, $3) RETURNING *`,
      [username, password, role],
    );
    return result.rows[0];
  } catch (err: any) {
    if (err?.code === "23505") {
      throw Object.assign(new Error(`A user with "${username}" already exists.`), {
        code: "DUPLICATE_USERNAME",
      });
    }
    throw err;
  }
}

export async function editUser(
  id: number,
  username?: string,
  password?: string,
): Promise<User> {
  const existing = await getUserById(id);
  if (!existing)
    throw Object.assign(new Error("User not found"), { status: 404 });

  const result = await db.query<User>(
    `UPDATE users SET username = $1, password = $2 WHERE id = $3 RETURNING *`,
    [username ?? existing.username, password ?? existing.password, id],
  );
  return result.rows[0];
}

export async function deleteUser(id: number): Promise<boolean> {
  const result = await db.query(`DELETE FROM users WHERE id = $1`, [id]);
  return (result.rowCount ?? 0) > 0;
}

export async function getAllUsers(): Promise<User[]> {
  const result = await db.query<User>(
    `SELECT * FROM users ORDER BY created_at DESC`,
  );
  return result.rows;
}

export async function getUserById(
  id: number,
): Promise<User | undefined> {
  const result = await db.query<User>(
    `SELECT * FROM users WHERE id = $1`,
    [id],
  );
  return result.rows[0];
}

export async function getUserByUsername(
  username: string,
): Promise<User | undefined> {
  const result = await db.query<User>(
    `SELECT * FROM users WHERE username = $1`,
    [username],
  );
  return result.rows[0];
}

// --- Login Helpers -----------------------------------------------------------

export async function recordLogin(
  user_id: number,
  username: string,
): Promise<void> {
  await db.query(
    `INSERT INTO logins (user_id, username)
     VALUES ($1, $2)`,
    [user_id, username],
  );
}

export async function getAllLogins(user_id: number): Promise<Login[]> {
  const result = await db.query<Login>(
    `SELECT * FROM logins WHERE user_id = $1`,
    [user_id],
  );
  return result.rows;
}

// --- Audit Helpers -----------------------------------------------------------

export async function recordAudit(
  user_id: number,
  username: string,
  action: string,
): Promise<void> {
  await db.query(
    `INSERT INTO audits (user_id, username, action)
     VALUES ($1, $2, $3)`,
    [user_id, username, action],
  );
}

export async function getAllAudits(): Promise<Audit[]> {
  const result = await db.query<Audit>(
    `SELECT * FROM audits ORDER BY timestamp DESC`,
  );
  return result.rows;
}

export async function getAuditsByUserId(user_id: number): Promise<Audit[]> {
  const result = await db.query<Audit>(
    `SELECT * FROM audits WHERE user_id = $1 ORDER BY timestamp DESC`,
    [user_id],
  );
  return result.rows;
}

export async function getAuditsByTimeRange(
  start: number,
  end: number,
): Promise<Audit[]> {
  const result = await db.query<Audit>(
    `SELECT * FROM audits WHERE timestamp BETWEEN $1 AND $2 ORDER BY timestamp DESC`,
    [start, end],
  );
  return result.rows;
}

// --- App Helpers -------------------------------------------------------------

export async function createApp(app: Omit<App, "id">): Promise<App> {
  try {
    const result = await db.query<any>(
      `INSERT INTO apps (name, description, path, github_url, branch, custom_health_check_point, deploy_mode, deploy_config)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        app.name,
        app.description,
        app.path,
        app.github_url || null,
        app.branch || null,
        app.customHealthCheckPoint || null,
        app.deployMode,
        JSON.stringify(app.deployConfig),
      ],
    );
    return mapAppFromDb(result.rows[0]);
  } catch (err: any) {
    if (err?.code === "23505") {
      throw Object.assign(new Error(`An app with name "${app.name}" already exists.`), {
        code: "DUPLICATE_APP_NAME",
      });
    }
    throw err;
  }
}

export async function updateApp(id: number, app: Partial<Omit<App, "id">>): Promise<App> {
  const existing = await getAppById(id);
  if (!existing) {
    throw Object.assign(new Error("App not found"), { status: 404 });
  }

  const result = await db.query<any>(
    `UPDATE apps SET
      name = $1,
      description = $2,
      path = $3,
      github_url = $4,
      branch = $5,
      custom_health_check_point = $6,
      deploy_mode = $7,
      deploy_config = $8
     WHERE id = $9 RETURNING *`,
    [
      app.name ?? existing.name,
      app.description ?? existing.description,
      app.path ?? existing.path,
      app.github_url ?? existing.github_url ?? null,
      app.branch ?? existing.branch ?? null,
      app.customHealthCheckPoint ?? existing.customHealthCheckPoint ?? null,
      app.deployMode ?? existing.deployMode,
      app.deployConfig ? JSON.stringify(app.deployConfig) : JSON.stringify(existing.deployConfig),
      id,
    ],
  );
  return mapAppFromDb(result.rows[0]);
}

export async function deleteApp(id: number): Promise<boolean> {
  const result = await db.query(`DELETE FROM apps WHERE id = $1`, [id]);
  return (result.rowCount ?? 0) > 0;
}

export async function getAllApps(): Promise<App[]> {
  const result = await db.query<any>(
    `SELECT * FROM apps ORDER BY created_at DESC`,
  );
  return result.rows.map(mapAppFromDb);
}

export async function getAppById(id: number): Promise<App | undefined> {
  const result = await db.query<any>(
    `SELECT * FROM apps WHERE id = $1`,
    [id],
  );
  return result.rows[0] ? mapAppFromDb(result.rows[0]) : undefined;
}

export async function getAppByName(name: string): Promise<App | undefined> {
  const result = await db.query<any>(
    `SELECT * FROM apps WHERE name = $1`,
    [name],
  );
  return result.rows[0] ? mapAppFromDb(result.rows[0]) : undefined;
}

// Helper to map database row to App type (handles snake_case to camelCase)
function mapAppFromDb(row: any): App {
  return {
    id: row.id.toString(),
    name: row.name,
    description: row.description,
    path: row.path,
    github_url: row.github_url,
    branch: row.branch,
    customHealthCheckPoint: row.custom_health_check_point,
    deployMode: row.deploy_mode,
    deployConfig: typeof row.deploy_config === "string"
      ? JSON.parse(row.deploy_config)
      : row.deploy_config,
  };
}
